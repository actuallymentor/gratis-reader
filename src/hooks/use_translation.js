import { useCallback, useEffect, useMemo, useState } from 'react'
import { create_translator } from '../modules/translator.js'
import { use_service_store } from '../stores/service_store.js'

const NOTHING_YET = { translations: {}, eased: {}, failing: false }

/**
 * Keeps the translations of the sentences on screen, and a little ahead, up to date
 * @param {Object} options
 * @param {Array} options.all_sentences - { id, text, context } of the open and the following chapters
 * @param {string[]} options.eligible_sentence_ids - The sentences worth translating now
 * @param {Array} [options.background] - Sentences to translate when nothing else is waiting
 * @param {string|null} options.target_language - Null until the reader has chosen one
 * @param {string|null} options.level
 * @param {string} options.source_language
 * @param {boolean} options.is_online
 * @returns {{ translations: Object, eased: Object, failing: boolean, translate_again: Function, try_again: Function }}
 */
export const use_translation = ( { all_sentences, eligible_sentence_ids, background, target_language, level, source_language, is_online } ) => {

    const [ state, set_state ] = useState( NOTHING_YET )
    const [ translator, set_translator ] = useState( null )
    const stopped = use_service_store( store => store.stopped )
    const cleared_at = use_service_store( store => store.cleared_at )

    // Clearing saved translations starts over too, so the open page notices
    useEffect( () => {
        set_state( NOTHING_YET )
        if( !target_language || !level ) return
        const fresh_translator = create_translator( { source_language, target_language, level, on_change: set_state } )
        set_translator( fresh_translator )
        return () => fresh_translator.stop()
    }, [ source_language, target_language, level, cleared_at ] )

    const sentences = useMemo( () => {
        const eligible = new Set( eligible_sentence_ids )
        return all_sentences.filter( ( { id } ) => eligible.has( id ) )
    }, [ all_sentences, eligible_sentence_ids ] )

    useEffect( () => {
        translator?.update( { sentences, background, online: is_online } )
    }, [ translator, sentences, background, is_online, stopped ] )

    const translate_again = useCallback( ( sentence, options ) => translator?.translate_again( sentence, options ) ?? null, [ translator ] )
    const try_again = useCallback( () => {
        use_service_store.getState().try_again()
        translator?.try_again()
    }, [ translator ] )

    return { ...state, translate_again, try_again }

}
