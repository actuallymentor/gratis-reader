import {
    LEVELS,
    build_translation_system_prompt, build_translation_user_prompt,
    build_translation_batch_system_prompt, build_translation_batch_user_prompt,
    build_word_batch_prompt, build_explanation_prompt
} from '../src/modules/prompts.js'
import { extract_string_array } from '../src/modules/llm_json.js'
import { fingerprint } from './ledger.js'
import { ServiceError } from './open_router.js'

// Bump when a prompt changes enough that shared translations should be made again
const SHARED_VERSION = 1

// A reader sends one paragraph, at most eight sentences at a time. Anything much larger is not reading.
const MAX_SENTENCES = 8
// The app splits anything over 500 characters
const MAX_SENTENCE_CHARS = 2_000
const MAX_CONTEXT_CHARS = 6_000
const MAX_WORDS = 400
// Runaway guard only: reasoning models bill their thinking as answer tokens
const THINKING_TOKENS = 4_000
const MAX_ANSWER_TOKENS = 12_000

const bad_request = () => new ServiceError( `bad_request`, 400 )
const text = ( value, max ) => {
    if( typeof value !== `string` || !value.trim() || value.length > max ) throw bad_request()
    return value
}
const texts = ( values, max_items, max_chars ) => {
    if( !Array.isArray( values ) || !values.length || values.length > max_items ) throw bad_request()
    return values.map( value => text( value, max_chars ) )
}
// Language names end up inside the instructions, so they may only look like a language name
const language = value => {
    if( !/^[\p{L}\p{M}\d ,.()'’/-]{2,60}$/u.test( value || `` ) ) throw bad_request()
    return value
}
const level = value => {
    if( !LEVELS.some( ( { code } ) => code === value ) ) throw bad_request()
    return value
}
const shared_key = ( ...parts ) => fingerprint( JSON.stringify( [ SHARED_VERSION, ...parts ] ) )

/**
 * Each job turns a request body into:
 *   originals          source text that must never be stored, also not as an answer
 *   keys( model )      fingerprints of what may already be shared, one per item
 *   prompt( missing )  the question for the items that are not
 *   read( content, missing )  the answers, null where the model gave none
 */

/** Sentences of one paragraph → the reader's language and level */
export const translate_job = body => {

    const sentences = texts( body.sentences, MAX_SENTENCES, MAX_SENTENCE_CHARS )
    const context = text( body.context || sentences.join( ` ` ), Infinity ).slice( 0, MAX_CONTEXT_CHARS )
    const [ from, to, at ] = [ language( body.source_language ), language( body.target_language ), level( body.level ) ]

    return {
        items: sentences,
        originals: sentences,
        keys: model => Promise.all( sentences.map( sentence => shared_key( `sentence`, model, from, to, at, sentence, context ) ) ),
        prompt: missing => ( {
            system: missing.length > 1 ? build_translation_batch_system_prompt( from, to, at ) : build_translation_system_prompt( from, to, at ),
            user: missing.length > 1 ? build_translation_batch_user_prompt( missing, context ) : build_translation_user_prompt( missing[0], context ),
            json: missing.length > 1,
            max_tokens: Math.min( MAX_ANSWER_TOKENS, missing.join( `` ).length * 2 ) + THINKING_TOKENS
        } ),
        read: ( content, missing ) => missing.length > 1
            ? extract_string_array( content, `translations`, missing.length ) || missing.map( () => null )
            : [ content || null ],
        reply: answers => ( { translations: answers } )
    }

}

/** Words of one translated sentence → their meaning in the book's language */
export const words_job = body => {

    const words = texts( body.words, MAX_WORDS, 200 )
    const sentence = text( body.sentence, MAX_SENTENCE_CHARS )
    const original = body.original ? text( body.original, MAX_SENTENCE_CHARS ) : ``
    const [ from, to ] = [ language( body.source_language ), language( body.target_language ) ]

    return {
        items: words,
        // A one-word heading is its own meaning
        originals: [ original, original.replace( /[^\p{L}\p{N}]+$/u, `` ) ],
        keys: model => Promise.all( words.map( word => shared_key( `word`, model, from, to, word.toLowerCase(), sentence ) ) ),
        prompt: missing => ( {
            ...build_word_batch_prompt( missing, from, to, sentence, original ),
            json: true,
            temperature: 0.1,
            max_tokens: missing.length * 16 + THINKING_TOKENS
        } ),
        read: ( content, missing ) => extract_string_array( content, `glosses`, missing.length ) || missing.map( () => null ),
        reply: answers => ( { glosses: answers } )
    }

}

/** One sentence and its translation → an explanation. Never shared: it quotes the original text. */
export const explain_job = body => {

    const original = text( body.original, MAX_SENTENCE_CHARS )
    const translated = text( body.translated, MAX_SENTENCE_CHARS )
    const { label } = LEVELS.find( ( { code } ) => code === level( body.level ) )
    const [ from, to ] = [ language( body.source_language ), language( body.target_language ) ]

    return {
        items: [ original ],
        prompt: () => ( {
            ...build_explanation_prompt( from, to, label, original, translated ),
            temperature: 0.7,
            max_tokens: 2_000 + THINKING_TOKENS
        } ),
        read: content => [ content || null ],
        reply: ( [ explanation ] ) => ( { explanation } )
    }

}
