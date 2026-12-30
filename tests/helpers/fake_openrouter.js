// A stand-in for OpenRouter that the server under test talks to. It answers every kind of prompt,
// charges a fixed price and remembers what it was asked. Run with: node tests/helpers/fake_openrouter.js
import { createServer } from 'node:http'
import { parse_chat_request, answer_request } from './openrouter_mock.js'

const PORT = Number( process.env.FAKE_OPENROUTER_PORT || 8788 )
const state = { requests: [], cost: 0.01, status: 200, delay_ms: 0, content: null, usage: null }

const read_json = async request => {
    const chunks = []
    for await ( const chunk of request ) chunks.push( chunk )
    return JSON.parse( Buffer.concat( chunks ).toString() || `{}` )
}
const send = ( response, status, body ) => response.writeHead( status, { 'Content-Type': `application/json` } ).end( JSON.stringify( body ) )

createServer( async ( request, response ) => {

    // Tests steer and inspect the fake here
    if( request.url === `/state` ) {
        if( request.method === `PUT` ) Object.assign( state, await read_json( request ) )
        return send( response, 200, state )
    }

    const body = await read_json( request )
    const { status, delay_ms, cost } = state
    state.requests.push( { body, key: request.headers.authorization } )
    if( delay_ms ) await new Promise( resolve => setTimeout( resolve, delay_ms ) )
    if( status !== 200 ) return send( response, status, { error: { message: `refused` } } )

    const answer = state.content ?? answer_request( parse_chat_request( body ) )
    send( response, 200, {
        choices: [ { message: { content: typeof answer === `string` ? answer : JSON.stringify( answer ) } } ],
        usage: state.usage || { cost }
    } )

} ).listen( PORT )
