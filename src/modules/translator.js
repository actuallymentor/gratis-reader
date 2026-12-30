import { log } from 'mentie'
import { is_stopping_error, request_translations } from './api.js'
import { get_paragraph_translations, get_translation_records, save_translation } from './cache.js'
import { versioned_cache_key } from './prompts.js'
import { use_service_store } from '../stores/service_store.js'

// Parallel requests for one reader, and sentences of one paragraph per request
const MAX_REQUESTS = 5
const MAX_GROUP = 8
// A sentence that keeps failing waits longer each time, then rests until the reader tries again
const RETRY_DELAYS_MS = [ 3_000, 10_000, 30_000, 60_000 ]

const cache_key = ( sentence_id, language, level ) => versioned_cache_key( `${ sentence_id }:${ language }:${ level }` )
const paragraph_of = sentence_id => sentence_id.slice( 0, sentence_id.lastIndexOf( `:` ) )
const belongs_to = ( record, sentence ) => !record.original || record.original === sentence.text

/** Text without a letter or digit ("* * *") has nothing to translate */
export const is_translatable = text => /[\p{L}\p{N}]/u.test( text || `` )

/**
 * Translates one book into one language at one level. It works through the sentences the reader is
 * looking at first, then through anything asked for in the background, and saves every answer on this device.
 * A change of language or level means a new translator.
 * @param {Object} options
 * @param {string} options.source_language
 * @param {string} options.target_language
 * @param {string} options.level
 * @param {Function} options.on_change - Receives { translations, eased, failing } after every step
 * @returns {{ update: Function, try_again: Function, translate_again: Function, stop: Function }}
 */
export const create_translator = ( { source_language, target_language, level, on_change } ) => {

    const controller = new AbortController()
    const { signal } = controller
    const translations = {}
    const eased = {}
    // What an easier sentence replaced, so "My level" brings back exactly that
    const normal = {}
    const checked = new Set()
    const in_flight = new Set()
    const failures = new Map()

    let queue = []
    let is_online = true
    let active = 0
    let failing = false
    let retry_timer

    const publish = () => signal.aborted || on_change( { translations: { ...translations }, eased: { ...eased }, failing } )
    const may_ask = () => !signal.aborted && is_online && !use_service_store.getState().stopped

    const keep = ( sentence, translated, eased_to = null ) => {
        translations[sentence.id] = translated
        eased[sentence.id] = eased_to
        if( !eased_to ) delete normal[sentence.id]
        failures.delete( sentence.id )
        return save_translation( {
            key: cache_key( sentence.id, target_language, level ),
            original: sentence.text,
            translated,
            eased_to,
            normal: normal[sentence.id],
            language: target_language,
            level,
            created_at: new Date().toISOString()
        } ).catch( error => log.debug( `Could not save a translation:`, error.message ) )
    }

    // --- Saved translations ---

    // Sentence numbers shift when the app learns to split a paragraph better. A saved translation
    // only counts for the sentence it was made from, wherever in the paragraph that now is.
    const find_moved = async ( sentences ) => {
        const paragraphs = [ ...new Set( sentences.map( ( { id } ) => paragraph_of( id ) ) ) ]
        const records = ( await Promise.all( paragraphs.map( get_paragraph_translations ) ) ).flat()
            .filter( record => record.language === target_language && record.level === level )
        return sentences.flatMap( sentence => {
            const record = records.find( ( { key, original } ) => original === sentence.text && paragraph_of( sentence.id ) === key.split( `:` ).slice( 0, 3 ).join( `:` ) )
            return record ? [ { sentence, record } ] : []
        } )
    }

    const read_saved = async sentences => {

        const unread = sentences.filter( ( { id } ) => !checked.has( id ) )
        if( !unread.length ) return

        const records = await get_translation_records( unread.map( ( { id } ) => cache_key( id, target_language, level ) ) ).catch( () => ( {} ) )
        const record_of = ( { id } ) => records[cache_key( id, target_language, level )]
        const moved_paragraphs = new Set( unread.filter( sentence => record_of( sentence ) && !belongs_to( record_of( sentence ), sentence ) ).map( ( { id } ) => paragraph_of( id ) ) )
        const moved = moved_paragraphs.size
            ? await find_moved( unread.filter( ( { id } ) => moved_paragraphs.has( paragraph_of( id ) ) ) ).catch( () => [] )
            : []
        if( signal.aborted ) return

        unread.forEach( sentence => {
            const { id, text } = sentence
            checked.add( id )
            if( id in translations ) return
            if( !is_translatable( text ) ) translations[id] = text
            const record = record_of( sentence )
            if( !record || moved_paragraphs.has( paragraph_of( id ) ) || !belongs_to( record, sentence ) ) return
            translations[id] = record.translated
            eased[id] = record.eased_to
            if( record.normal ) normal[id] = record.normal
        } )
        moved.forEach( ( { sentence, record } ) => {
            if( !( sentence.id in translations ) ) keep( sentence, record.translated, record.eased_to )
        } )
        publish()

    }

    // --- New translations ---

    const next_group = () => {
        const now = Date.now()
        const is_ready = ( { id } ) => checked.has( id ) && !( id in translations ) && !in_flight.has( id ) && ( failures.get( id )?.retry_at || 0 ) <= now
        const first = queue.find( is_ready )
        if( !first ) return null
        // A sentence that failed goes alone: it may be what broke the group
        if( failures.get( first.id )?.alone ) return [ first ]
        return queue.filter( sentence => sentence.context === first.context && !failures.get( sentence.id )?.alone && is_ready( sentence ) ).slice( 0, MAX_GROUP )
    }

    const remember_failure = ( { id }, error ) => {
        const attempts = ( failures.get( id )?.attempts || 0 ) + 1
        // A lost connection comes back, and a busy moment passes. Anything else may cost money each time.
        const rest = error && ( !error.status || error.status === 429 ) ? RETRY_DELAYS_MS.at( -1 ) : Infinity
        const delay = Math.max( RETRY_DELAYS_MS[attempts - 1] ?? rest, error?.retry_after_ms || 0 )
        failures.set( id, { attempts, retry_at: Date.now() + delay, alone: !error || !!error.status && attempts > 1 } )
    }

    const schedule_retry = () => {
        clearTimeout( retry_timer )
        const next_try = Math.min( ...queue.map( ( { id } ) => in_flight.has( id ) ? Infinity : failures.get( id )?.retry_at ?? Infinity ) )
        if( Number.isFinite( next_try ) ) retry_timer = setTimeout( pump, Math.max( 100, next_try - Date.now() ) )
    }

    const translate_group = async group => {

        active += 1
        group.forEach( ( { id } ) => in_flight.add( id ) )

        try {
            const { translations: answers, stopped } = await request_translations( {
                sentences: group.map( ( { text } ) => text ),
                context: group[0].context,
                source_language, target_language, level, signal
            } )
            if( signal.aborted ) return
            group.forEach( ( sentence, index ) => {
                if( answers[index] ) keep( sentence, answers[index] )
                else if( !stopped ) remember_failure( sentence )
            } )
            // One sentence the model refuses is no reason to call the translator broken
            failing = false
        } catch ( error ) {
            if( signal.aborted ) return
            // A stop is not this sentence's fault: it stays in the queue for "Try again"
            if( is_stopping_error( error ) ) return
            group.forEach( sentence => remember_failure( sentence, error ) )
            failing = true
        } finally {
            active -= 1
            group.forEach( ( { id } ) => in_flight.delete( id ) )
            publish()
            pump()
        }

    }

    function pump() {
        if( !may_ask() ) return
        while( active < MAX_REQUESTS ) {
            const group = next_group()
            if( !group ) return schedule_retry()
            translate_group( group )
        }
    }

    return {

        /** Sets what the reader needs now, and what may follow when nothing else is waiting */
        update: async ( { sentences, background = [], online } ) => {
            is_online = online
            // One entry per sentence; the first mention decides its place in the queue
            queue = [ ...new Map( [ ...sentences, ...background ].map( sentence => [ sentence.id, sentence ] ) ).values() ]
            await read_saved( queue )
            pump()
        },

        try_again: () => {
            failures.clear()
            failing = false
            publish()
            pump()
        },

        /**
         * Replaces one translation. The old one stays until the new one is there.
         * @param {Object} sentence
         * @param {Object} [options]
         * @param {string} [options.at] - Another level, for one sentence that is too hard
         * @param {boolean} [options.fresh] - Ask the model again instead of taking a shared translation
         * @returns {Promise<string|null>} The new translation, or null when it did not work
         */
        translate_again: async ( sentence, { at = level, fresh = false } = {} ) => {
            if( at === level && !fresh && normal[sentence.id] ) {
                const before = normal[sentence.id]
                keep( sentence, before )
                publish()
                return before
            }
            const answer = await request_translations( {
                sentences: [ sentence.text ], context: sentence.context,
                source_language, target_language, level: at, fresh, signal
            } ).catch( error => log.warn( `Could not translate again:`, error.message ) )
            const [ translated ] = answer?.translations || []
            if( !translated || signal.aborted ) return null
            if( at !== level ) normal[sentence.id] ??= translations[sentence.id]
            keep( sentence, translated, at === level ? null : at )
            publish()
            return translated
        },

        stop: () => {
            clearTimeout( retry_timer )
            controller.abort()
        }

    }

}
