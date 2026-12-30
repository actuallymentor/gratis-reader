// The only place that talks to OpenRouter, and the only place that sees the owner's key

const DEFAULT_URL = `https://openrouter.ai/api/v1`
// Cloudflare stops a request 30 s after its reader has left; the bill must be booked before that
const TIMEOUT_MS = 25_000
// Should an answer ever come without a price, count something rather than nothing
const UNKNOWN_COST_USD = 0.002

export const DEFAULT_MODEL = `openai/gpt-6-luna`
// Dollars per million tokens, in and out: only for guessing the bill of an answer that never came
const PRICES = {
    [DEFAULT_MODEL]: [ 0.1, 0.5 ],
    'google/gemini-3.8-flash': [ 0.825, 4.125 ],
    'anthropic/claude-sonnet-5.6': [ 2, 10 ]
}
export const MODELS = Object.keys( PRICES )

// A broken-off request may still be billed in full. Guessing a little high keeps the monthly limit honest.
const guess_cost = ( { model, system, user } ) => {
    const [ price_in, price_out ] = PRICES[model]
    const [ tokens_in, tokens_out ] = [ ( system.length + user.length ) / 3, user.length / 2 + 1_000 ]
    return ( tokens_in * price_in + tokens_out * price_out ) / 1_000_000
}

/** A failure the reader app understands: `code` is sent to the browser, never the upstream text */
export class ServiceError extends Error {
    constructor( code, status, retry_after ) {
        super( code )
        Object.assign( this, { code, status, retry_after } )
    }
}

// OpenAI's GPT-5+ models think by default and bill it. For translation, low effort scored best and costs half.
const reasoning_for = model => /^openai\/gpt-[5-9]/.test( model ) ? { reasoning: { effort: `low` } } : {}

/**
 * What an answer really cost. With an own provider key linked to the OpenRouter account ("BYOK"),
 * OpenRouter charges nothing itself: the provider's bill is in the cost details.
 */
const cost_of = usage => {
    const provider_bill = usage?.is_byok ? usage.cost_details?.upstream_inference_cost : 0
    return ( usage?.cost || 0 ) + ( provider_bill || 0 ) || UNKNOWN_COST_USD
}

const failure_for = response => {
    const { status } = response
    // Out of credit, a revoked key or a spent key limit: only the owner can fix these
    if( [ 401, 402, 403 ].includes( status ) ) return new ServiceError( `out_of_credit`, 503 )
    if( status === 429 ) return new ServiceError( `busy`, 429, response.headers.get( `retry-after` ) )
    return new ServiceError( `translator_down`, 502 )
}

/**
 * Asks the model once
 * @param {Object} env - Worker bindings; needs OPENROUTER_API_KEY
 * @param {Object} options
 * @param {string} options.model
 * @param {string} options.system
 * @param {string} options.user
 * @param {number} options.max_tokens
 * @param {number} [options.temperature=0.3]
 * @param {boolean} [options.json] - Ask for a JSON object
 * @returns {Promise<{ content: string, cost: number }>} Empty content is still billed
 * @throws {ServiceError}
 */
export const ask_model = async ( env, { model, system, user, max_tokens, temperature = 0.3, json = false } ) => {

    if( !env.OPENROUTER_API_KEY ) throw new ServiceError( `out_of_credit`, 503 )

    const response = await fetch( `${ env.OPENROUTER_URL || DEFAULT_URL }/chat/completions`, {
        method: `POST`,
        headers: {
            'Authorization': `Bearer ${ env.OPENROUTER_API_KEY }`,
            'Content-Type': `application/json`,
            'X-Title': `Gratis Reader`
        },
        body: JSON.stringify( {
            model,
            messages: [ { role: `system`, content: system }, { role: `user`, content: user } ],
            temperature,
            max_tokens,
            // Book text only goes to companies that neither store it nor train on it
            provider: { zdr: true, data_collection: `deny` },
            ...json ? { response_format: { type: `json_object` } } : {},
            ...reasoning_for( model )
        } ),
        signal: AbortSignal.timeout( TIMEOUT_MS )
    } ).catch( () => {
        throw Object.assign( new ServiceError( `translator_down`, 502 ), { cost: guess_cost( { model, system, user } ) } )
    } )

    // A moderated model refuses a violent or sexual sentence with 403 too: no answer for that one, and reading goes on
    const refused = response.status === 403 && await response.clone().json().catch( () => null )
    if( refused?.error?.metadata?.reasons ) return { content: ``, cost: 0 }
    if( !response.ok ) throw failure_for( response )

    const data = await response.json().catch( () => {
        throw Object.assign( new ServiceError( `translator_down`, 502 ), { cost: guess_cost( { model, system, user } ) } )
    } )

    return {
        content: data.choices?.[0]?.message?.content?.trim() || ``,
        cost: cost_of( data.usage )
    }

}
