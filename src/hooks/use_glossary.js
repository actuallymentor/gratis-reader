import { useEffect, useState } from 'react'
import { create_glossary } from '../modules/glossary.js'
import { use_service_store } from '../stores/service_store.js'

/**
 * Word meanings for the open book; re-renders its owner when one arrives
 * @param {Object} options
 * @param {string} options.source_language
 * @param {string} options.target_language
 * @param {boolean} options.is_online
 * @returns {Object|null} A glossary, see src/modules/glossary.js
 */
export const use_glossary = ( { source_language, target_language, is_online } ) => {

    const [ glossary, set_glossary ] = useState( null )
    const [ , refresh ] = useState( 0 )
    const cleared_at = use_service_store( store => store.cleared_at )

    useEffect( () => {
        if( !target_language ) return
        const fresh_glossary = create_glossary( { source_language, target_language, on_change: () => refresh( count => count + 1 ) } )
        set_glossary( fresh_glossary )
        return () => fresh_glossary.stop()
    }, [ source_language, target_language, cleared_at ] )

    useEffect( () => {
        glossary?.set_online( is_online )
    }, [ glossary, is_online ] )

    return glossary

}
