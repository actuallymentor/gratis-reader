import { Ledger, fingerprint } from './ledger.js'
import { ask_model, MODELS, ServiceError } from './open_router.js'
import { explain_job, translate_job, words_job } from './translator.js'

export { Ledger }

const COOKIE = `gratis_reader`
// Browsers cap a cookie's life at 400 days; every visit renews it
const COOKIE_AGE_S = 60 * 60 * 24 * 400
const CODE_RE = /^[\w-]{20,200}$/

const read_code = request => request.headers.get( `cookie` )?.match( new RegExp( `(?:^|; )${ COOKIE }=([\\w-]+)` ) )?.[1]
const cookie = ( code, age = COOKIE_AGE_S ) => `${ COOKIE }=${ code }; Max-Age=${ age }; Path=/api; HttpOnly; Secure; SameSite=Lax`

const read_body = request => request.json().catch( () => {
    throw new ServiceError( `bad_request`, 400 )
} )

// What a reader may know about themselves: no amounts, only how much of the month is left
const public_reader = ( { id, name, is_owner, start, left } ) => ( { id, name, is_owner, start, left } )

/**
 * Answers one reading request: shared translations first, the model for the rest.
 * The work continues when the reader scrolls away, so a paid answer is always booked and shared.
 */
const run_job = async ( { code_hash, body, env, ctx, ledger }, job ) => {

    // The model is part of the key, and changing it is rare: ask for it together with the reader
    const model = await ledger.model()
    const keys = job.keys ? await job.keys( model ) : []
    // "Translate again" must not come back with the same shared sentence, nor replace it for everyone
    const use_shared = keys.length > 0 && !body.fresh
    const { reader, shared = {} } = await ledger.open( code_hash, use_shared ? keys : [] )

    if( !reader ) throw new ServiceError( `not_invited`, 401 )
    if( reader.is_off ) throw new ServiceError( `switched_off`, 403 )

    const answers = job.items.map( ( _, index ) => shared[keys[index]] ?? null )
    const missing = answers.flatMap( ( answer, index ) => answer === null ? [ index ] : [] )
    if( !missing.length ) return job.reply( answers )

    // Give what is already there; only new work needs money
    if( !reader.left ) return { ...job.reply( answers ), stopped: `limit_reached` }

    const refusal = await ledger.begin( reader.id )
    if( refusal === `busy` ) throw new ServiceError( `busy`, 429 )
    if( refusal ) return { ...job.reply( answers ), stopped: refusal }

    const asked = missing.map( index => job.items[index] )
    const answered = ask_model( env, { model, ...job.prompt( asked ) } ).catch( async error => {
        // A request that broke off may still be billed
        await ledger.settle( reader.id, error.cost || 0 )
        throw error
    } )
    const work = answered.then( async ( { content, cost } ) => {
        const fresh = job.read( content, asked )
        // A name or date that stays the same is original text, and that is never stored
        const to_share = use_shared
            ? Object.fromEntries( missing.flatMap( ( index, n ) => fresh[n] && !job.originals.includes( fresh[n] ) ? [ [ keys[index], fresh[n] ] ] : [] ) )
            : {}
        await ledger.settle( reader.id, cost, to_share )
        return fresh
    } )
    ctx.waitUntil( work.catch( () => {} ) )

    const fresh = await work.catch( error => {
        // Whatever was shared is still worth showing
        if( error instanceof ServiceError && missing.length < job.items.length && error.code === `out_of_credit` ) return null
        throw error
    } )
    if( !fresh ) return { ...job.reply( answers ), stopped: `out_of_credit` }

    missing.forEach( ( index, n ) => {
        answers[index] = fresh[n]
    } )
    return job.reply( answers )

}

// --- Routes ---

const PLACE_ID_RE = /^book_[\w-]{1,80}$/
const read_place = ( { book_id, last_read_at, chapter_index, sentence_id, sentence_part, page, percent, language, level } ) => {
    // An invited reader has a language and level before they have a chapter
    const valid = PLACE_ID_RE.test( book_id ) && !Number.isNaN( Date.parse( last_read_at ) ) && ( chapter_index === null || Number.isInteger( chapter_index ) )
    if( !valid ) throw new ServiceError( `bad_request`, 400 )
    // A device with a wrong clock must not hold on to a place forever
    const read_at = new Date( Math.min( Date.parse( last_read_at ), Date.now() ) ).toISOString()
    const place = { book_id, last_read_at: read_at, chapter_index, sentence_id, sentence_part, page, percent, language, level }
    if( JSON.stringify( place ).length > 1_000 ) throw new ServiceError( `bad_request`, 400 )
    return place
}

const read_start = start => {
    if( !start ) return null
    const { gutenberg_id, title, language, level } = start
    const valid = Number.isInteger( gutenberg_id ) && [ title, language, level ].every( value => typeof value === `string` && value && value.length <= 200 )
    if( !valid ) throw new ServiceError( `bad_request`, 400 )
    return { gutenberg_id, title, language, level }
}

const reader_routes = {

    'GET /api/me': ( { reader } ) => public_reader( reader ),

    'GET /api/places': async ( { reader, ledger } ) => ( { places: await ledger.places( reader.id ) } ),
    'PUT /api/places': async ( { reader, ledger, body } ) => {
        // A tab that was still open while someone else signed in
        if( body.reader && body.reader !== reader.id ) throw new ServiceError( `bad_request`, 403 )
        await ledger.save_place( reader.id, read_place( body ) )
        return { ok: true }
    }

}

const owner_routes = {

    'GET /api/people': async ( { ledger } ) => ( { people: await ledger.people(), model: await ledger.model(), models: MODELS } ),

    'POST /api/people': async ( { ledger, body } ) => {
        const name = String( body.name || `` ).trim().slice( 0, 60 )
        if( !name ) throw new ServiceError( `bad_request`, 400 )
        return { code: await ledger.invite( name, read_start( body.start ) ) }
    },

    'POST /api/people/change': async ( { ledger, body: { id, action } } ) => {
        const actions = {
            new_link: async () => ( { code: await ledger.reinvite( id ) } ),
            switch_off: () => ledger.set_off( id, true ),
            switch_on: () => ledger.set_off( id, false ),
            give_extra: () => ledger.give_extra( id )
        }
        if( !Number.isInteger( id ) || !Object.hasOwn( actions, action ) ) throw new ServiceError( `bad_request`, 400 )
        return await actions[action]() || { ok: true }
    },

    'PUT /api/model': async ( { ledger, body: { model } } ) => {
        if( !MODELS.includes( model ) ) throw new ServiceError( `bad_request`, 400 )
        await ledger.set_model( model )
        return { ok: true }
    }

}

const jobs = { 'POST /api/translate': translate_job, 'POST /api/words': words_job, 'POST /api/explain': explain_job }

const join = async ( { request, body, env, ledger } ) => {
    const code = String( body.code || `` ).trim()
    if( !CODE_RE.test( code ) ) throw new ServiceError( `not_invited`, 401 )

    const code_hash = await fingerprint( code )
    if( code === env.OWNER_CODE ) await ledger.claim_owner( code_hash )

    // Someone who opens another person's link, to check it for example, must not quietly become that person
    const current_code = read_code( request )
    const current = current_code && current_code !== code && !body.replace && await ledger.reader( await fingerprint( current_code ) )
    if( current ) return Response.json( { signed_in_as: current.name } )

    const reader = await ledger.join( code_hash )
    if( !reader ) throw new ServiceError( `not_invited`, 401 )
    if( reader.is_off ) throw new ServiceError( `switched_off`, 403 )
    return Response.json( public_reader( reader ), { headers: { 'Set-Cookie': cookie( code ) } } )
}

const answer = async ( request, env, ctx ) => {

    const { pathname, origin } = new URL( request.url )
    const route = `${ request.method } ${ pathname }`
    if( route === `GET /api/health` ) return { ok: true }

    // Other sites may not act for a signed-in reader
    const changes_something = request.method !== `GET`
    if( changes_something && request.headers.get( `origin` ) !== origin ) throw new ServiceError( `bad_request`, 403 )

    const ledger = env.LEDGER.get( env.LEDGER.idFromName( `main` ) )
    const body = changes_something ? await read_body( request ) : {}
    if( route === `POST /api/join` ) return join( { request, body, env, ledger } )
    if( route === `POST /api/leave` ) return Response.json( { ok: true }, { headers: { 'Set-Cookie': cookie( ``, 0 ) } } )

    const code = read_code( request )
    if( !code ) throw new ServiceError( `not_invited`, 401 )
    const code_hash = await fingerprint( code )

    const make_job = jobs[route]
    if( make_job ) return run_job( { code_hash, body, env, ctx, ledger }, make_job( body ) )

    const handler = reader_routes[route] || owner_routes[route]
    if( !handler ) throw new ServiceError( `not_found`, 404 )

    const reader = await ledger.reader( code_hash )
    if( !reader ) throw new ServiceError( `not_invited`, 401 )
    if( reader.is_off ) throw new ServiceError( `switched_off`, 403 )
    if( owner_routes[route] && !reader.is_owner ) throw new ServiceError( `not_found`, 404 )

    const result = await handler( { reader, ledger, body } )
    return route === `GET /api/me` ? Response.json( result, { headers: { 'Set-Cookie': cookie( code ) } } ) : result

}

const respond = async ( request, env, ctx ) => {
    try {
        const result = await answer( request, env, ctx )
        return result instanceof Response ? result : Response.json( result )
    } catch ( error ) {
        const known = error instanceof ServiceError
        // Never log request text: it is someone's book
        if( !known ) console.error( `Unexpected error on ${ new URL( request.url ).pathname }: ${ error?.name }` )
        const headers = known && error.retry_after ? { 'Retry-After': error.retry_after } : {}
        return Response.json( { error: known ? error.code : `server_error` }, { status: known ? error.status : 500, headers } )
    }
}

// Files are served by Cloudflare itself; only /api/* reaches this code (see run_worker_first)
export default {

    fetch: async ( request, env, ctx ) => {
        if( !new URL( request.url ).pathname.startsWith( `/api/` ) ) return env.ASSETS.fetch( request )
        const response = await respond( request, env, ctx )
        response.headers.set( `Cache-Control`, `no-store` )
        return response
    }

}
