import { log } from 'mentie'
import { request_glosses } from './api.js'
import { get_translations, save_translation } from './cache.js'
import { versioned_cache_key } from './prompts.js'
import { segment_translation_text } from './translation_alignment.js'
import { use_service_store } from '../stores/service_store.js'

const MAX_WORDS = 400
// Background lookups leave room for a tap
const MAX_BACKGROUND = 2
const EDGE_PUNCTUATION_RE = /(^[\p{P}\p{S}]+)|([\p{P}\p{S}]+$)/gu

/**
 * The bare word without quotes, commas or other punctuation around it
 * @param {string} word
 * @returns {string} Empty when there is no letter in it
 */
export const clean_word = word => {
    const bare = String( word || `` ).trim().replace( EDGE_PUNCTUATION_RE, `` )
    return /\p{L}/u.test( bare ) ? bare : ``
}

/** Every distinct word of a sentence, in reading order */
export const words_of = text => [ ...new Set( segment_translation_text( text ).filter( segment => segment.is_word ).map( segment => segment.text ) ) ]

/**
 * Word meanings for one pair of languages. A meaning belongs to a word in one sentence:
 * "bank" next to a river is another word than "bank" with money.
 * @param {Object} options
 * @param {string} options.source_language
 * @param {string} options.target_language
 * @param {Function} options.on_change - Called when a meaning, or its loading state, changes
 * @returns {{ lookup: Function, warm: Function, state_of: Function, set_online: Function, stop: Function }}
 */
export const create_glossary = ( { source_language, target_language, on_change } ) => {

    const controller = new AbortController()
    const { signal } = controller
    const meanings = new Map()
    const loading = new Set()
    const failed = new Set()
    let is_online = true
    let background = []
    let active_background = 0

    const key_for = ( word, translated ) => versioned_cache_key( `word:${ word.toLowerCase() }:${ source_language }:${ target_language }:${ encodeURIComponent( translated ) }` )
    const notify = () => signal.aborted || on_change()
    const may_ask = () => !signal.aborted && is_online && !use_service_store.getState().stopped

    const save = ( key, word, meaning ) => save_translation( {
        key, original: word, translated: meaning, language: target_language, level: `word`, created_at: new Date().toISOString()
    } ).catch( error => log.debug( `Could not save a meaning:`, error.message ) )

    /**
     * Finds the meaning of words in one translated sentence: from this device, else from the server
     * @param {string[]} words
     * @param {Object} sentence
     * @param {string} sentence.translated
     * @param {string} [sentence.original] - The author's sentence, which settles ambiguous words
     * @param {boolean} [retry] - Also ask for words that failed before
     */
    const lookup = async ( words, { translated, original }, retry = false ) => {

        const wanted = new Map( words.map( clean_word ).filter( Boolean ).map( word => [ key_for( word, translated ), word ] ) )
        wanted.forEach( ( _, key ) => {
            if( meanings.has( key ) || loading.has( key ) || failed.has( key ) && !retry ) wanted.delete( key )
        } )
        if( !wanted.size ) return

        const keys = [ ...wanted.keys() ]
        keys.forEach( key => {
            loading.add( key )
            failed.delete( key )
        } )
        notify()

        try {
            const saved = await get_translations( keys ).catch( () => ( {} ) )
            Object.entries( saved ).forEach( ( [ key, meaning ] ) => meanings.set( key, meaning ) )

            const missing = keys.filter( key => !meanings.has( key ) ).slice( 0, MAX_WORDS )
            if( !missing.length || !may_ask() ) return

            const { glosses, stopped } = await request_glosses( {
                words: missing.map( key => wanted.get( key ) ),
                sentence: translated, original, source_language, target_language, signal
            } )
            missing.forEach( ( key, index ) => {
                if( glosses[index] ) {
                    meanings.set( key, glosses[index] )
                    save( key, wanted.get( key ), glosses[index] )
                } else if( !stopped ) failed.add( key )
            } )
        } catch ( error ) {
            // Reading goes on without a meaning; the next tap asks again
            log.debug( `Word lookup failed:`, error.message )
            keys.filter( key => !meanings.has( key ) ).forEach( key => failed.add( key ) )
        } finally {
            keys.forEach( key => loading.delete( key ) )
            notify()
        }

    }

    const pump = async () => {
        if( !may_ask() || active_background >= MAX_BACKGROUND || !background.length ) return
        const sentence = background.shift()
        active_background += 1
        pump()
        await lookup( sentence.words, sentence )
        active_background -= 1
        pump()
    }

    return {

        lookup,

        /** Looks up words before anyone taps them. A new list replaces what was still waiting. */
        warm: sentences => {
            background = [ ...sentences ]
            pump()
        },

        /** @returns {{ meaning?: string, loading: boolean }} What is known about a word in a sentence right now */
        state_of: ( word, translated ) => {
            const key = key_for( clean_word( word ), translated )
            return { meaning: meanings.get( key ), loading: loading.has( key ) }
        },

        set_online: online => {
            is_online = online
        },

        stop: () => controller.abort()

    }

}
