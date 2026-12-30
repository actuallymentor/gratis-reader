import { log } from 'mentie'
import { use_service_store } from '../stores/service_store.js'

const TIMEOUT_MS = 70_000

// Reasons that will not go away by asking again: stop asking, and tell the reader once
const STOPPING = [ `limit_reached`, `switched_off`, `not_invited`, `out_of_credit` ]

/**
 * Calls the app's own server
 * @param {string} route - Method and path, e.g. `POST /translate`
 * @param {Object} [options]
 * @param {Object} [options.body]
 * @param {AbortSignal} [options.signal]
 * @returns {Promise<Object>} The answer
 * @throws {Error} With `code` and `status` from the server, and `retry_after_ms` where given. Network trouble throws a TypeError.
 */
export const call_api = async ( route, { body, signal } = {} ) => {

    const [ method, path ] = route.split( ` ` )
    // By hand: AbortSignal.any would lock out iPhones that stop at iOS 16
    const controller = new AbortController()
    const abort = () => controller.abort()
    const timer = setTimeout( abort, TIMEOUT_MS )
    if( signal?.aborted ) abort()
    signal?.addEventListener( `abort`, abort )

    const response = await fetch( `/api${ path }`, {
        method,
        ...method === `GET` ? {} : { headers: { 'Content-Type': `application/json` }, body: JSON.stringify( body || {} ) },
        // Phones close the page right after the last save
        keepalive: path === `/places` && method === `PUT`,
        signal: controller.signal
    } ).catch( error => {
        clearTimeout( timer )
        throw error
    } )

    // A missing server answers with the app's own page instead of JSON
    const answer = await response.json().catch( () => ( { error: `translator_down` } ) )
    clearTimeout( timer )
    signal?.removeEventListener( `abort`, abort )
    if( response.ok && !answer.error ) return answer

    log.warn( `${ route } failed:`, response.status, answer.error )
    throw Object.assign( new Error( answer.error || `server_error` ), {
        code: answer.error,
        status: response.ok ? 502 : response.status,
        retry_after_ms: Number( response.headers.get( `retry-after` ) ) * 1000 || undefined
    } )

}

// Reading requests also report whether translating is still possible at all
const call_reading = async ( route, options ) => {
    const { set_stopped } = use_service_store.getState()
    try {
        const { stopped = null, ...answer } = await call_api( route, options )
        if( stopped ) set_stopped( stopped )
        return { ...answer, stopped }
    } catch ( error ) {
        if( STOPPING.includes( error.code ) ) set_stopped( error.code )
        throw error
    }
}

/** True when asking again is pointless until the reader or the owner does something */
export const is_stopping_error = error => STOPPING.includes( error?.code )

/** @returns {Promise<{ translations: Array<string|null>, stopped: string|null }>} One entry per sentence, in order */
export const request_translations = ( { signal, ...body } ) => call_reading( `POST /translate`, { body, signal } )

/** @returns {Promise<{ glosses: Array<string|null>, stopped: string|null }>} One entry per word, in order */
export const request_glosses = ( { signal, ...body } ) => call_reading( `POST /words`, { body, signal } )

/** @returns {Promise<{ explanation: string|null, stopped: string|null }>} */
export const request_explanation = ( { signal, ...body } ) => call_reading( `POST /explain`, { body, signal } )

// --- Invitations ---

/** Exchanges an invitation code for a signed-in session. @returns {Promise<Object>} { name, is_owner, start, left } */
/** Answers `{ signed_in_as }` and changes nothing when this browser already belongs to someone else, unless `replace` */
export const join = ( code, { replace = false } = {} ) => call_api( `POST /join`, { body: { code, replace } } )
export const fetch_me = () => call_api( `GET /me` )
export const leave = () => call_api( `POST /leave` )

/** The link a person opens. The code sits behind #, which browsers never send to a server. */
export const invite_link = code => `${ window.location.origin }/#invite=${ code }`

// --- Reading places ---

export const fetch_places = () => call_api( `GET /places` ).then( ( { places } ) => places )
export const push_place = place => call_api( `PUT /places`, { body: place } )

// --- Owner ---

/** @returns {Promise<{ people: Array, model: string, models: string[] }>} */
export const fetch_people = () => call_api( `GET /people` )
/** @param {Object} [start] - { gutenberg_id, title, language, level } @returns {Promise<string>} The invitation code, shown only this once */
export const invite_person = ( name, start ) => call_api( `POST /people`, { body: { name, start } } ).then( ( { code } ) => code )
/** @param {'new_link'|'switch_off'|'switch_on'|'give_extra'} action */
export const change_person = ( id, action ) => call_api( `POST /people/change`, { body: { id, action } } )
export const choose_model = model => call_api( `PUT /model`, { body: { model } } )
