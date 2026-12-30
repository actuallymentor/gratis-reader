import { useEffect, useMemo, useRef, useState } from 'react'
import styled from 'styled-components'
import { use_service_store } from '../../stores/service_store.js'
import { RotateCw } from 'lucide-react'
import { log } from 'mentie'
import { IconButton } from '../atoms/Button.jsx'
import Modal from '../atoms/Modal.jsx'
import { SkeletonParagraph } from '../atoms/Skeleton.jsx'
import { use_confirm } from './ConfirmModal.jsx'
import LoadError from './LoadError.jsx'
import WordBubble from './WordBubble.jsx'
import { request_explanation } from '../../modules/api.js'
import { get_translation_records, save_translation } from '../../modules/cache.js'
import { clean_word } from '../../modules/glossary.js'
import { render_safe_markdown } from '../../modules/safe_markdown.js'
import { segment_translation_text } from '../../modules/translation_alignment.js'

const Block = styled.div`
    padding: var(--space-m);
    border-radius: var(--radius-m);
    margin-bottom: var(--space-m);
    background: var(--bg-hover);
    line-height: 1.6;

    small {
        display: block;
        margin-bottom: var(--space-xs);
        color: var(--text-muted);
        font-size: 0.8rem;
        font-weight: 500;
    }

    [data-word] { cursor: pointer; border-radius: 2px; }
    [data-word]:hover { color: var(--link); }
`

const Explanation = styled.div`
    line-height: 1.8;

    h1, h2, h3, h4 {
        margin: 0.8em 0 0.4em;
        font-size: 1.05em;
        font-weight: 600;
    }

    p { margin: 0.4em 0; }
    ul, ol { padding-left: 1.4em; margin: 0.4em 0; }
    li { margin: 0.2em 0; }
    strong { font-weight: 600; }

    [data-word] { cursor: pointer; border-radius: 2px; }
    [data-word]:hover { color: var(--link); }
`

/**
 * Marks the words of the translation inside the explanation, so they can be tapped too.
 * Works on the cleaned HTML and only ever adds spans around existing text.
 */
const mark_words = ( html, words ) => {

    const { body } = new DOMParser().parseFromString( html, `text/html` )
    const walker = body.ownerDocument.createTreeWalker( body, NodeFilter.SHOW_TEXT )
    const text_nodes = []
    while( walker.nextNode() ) text_nodes.push( walker.currentNode )

    text_nodes.forEach( node => {
        const parts = node.nodeValue.split( /(\s+)/ ).map( part => {
            const word = clean_word( part )
            if( !words.has( word.toLowerCase() ) ) return part
            const span = body.ownerDocument.createElement( `span` )
            Object.assign( span, { textContent: part, tabIndex: 0 } )
            span.setAttribute( `role`, `button` )
            span.dataset.word = word
            return span
        } )
        node.replaceWith( ...parts )
    } )

    return body.innerHTML

}

const asking = new Map()

/**
 * Explains one sentence: the original, its translation with tappable words, and what changed and why.
 * An explanation is saved on this device, so opening it again is instant and free.
 * @param {Object} props
 * @param {Object} props.sentence - { id, text }
 * @param {string} [props.translated] - Missing for a moment when saved translations are cleared
 * @param {string} props.source_language
 * @param {string} props.target_language
 * @param {string} props.level
 * @param {Object} props.glossary
 * @param {Function} props.on_translate_again - Resolves to the new translation, or null
 * @param {Function} props.on_close
 */
export default function ExplanationPopover( { sentence, translated = ``, source_language, target_language, level, glossary, on_translate_again, on_close } ) {

    const [ explanation, set_explanation ] = useState( null )
    const [ error, set_error ] = useState( null )
    const [ attempt, set_attempt ] = useState( 0 )
    const [ translating, set_translating ] = useState( false )
    const [ tapped, set_tapped ] = useState( null )
    const panel_ref = useRef( null )
    const [ confirm_element, confirm ] = use_confirm()

    const words = useMemo( () => segment_translation_text( translated ), [ translated ] )

    useEffect( () => {

        if( !translated ) return
        let closed = false
        const key = `explain:${ sentence.id }:${ target_language }:${ level }`
        set_explanation( null )
        set_error( null )

        const load = async () => {
            const { [key]: saved } = await get_translation_records( [ key ] ).catch( () => ( {} ) )
            // A sentence that was translated again needs a new explanation
            if( saved?.explains === translated ) return saved.translated

            const { explanation: answer } = await request_explanation( {
                original: sentence.text, translated, source_language, target_language, level
            } )
            // Also when the window has closed: it is paid for, and here the next time
            if( !answer ) throw new Error( `The answer was empty` )
            await save_translation( {
                key, original: sentence.text, explains: translated, translated: answer, language: target_language, level: `explanation`, created_at: new Date().toISOString()
            } ).catch( () => {} )
            return answer
        }

        // Closed and opened again before the answer came: wait for the same one
        const asking_key = `${ key }:${ translated }`
        if( !asking.has( asking_key ) ) asking.set( asking_key, load().finally( () => asking.delete( asking_key ) ) )

        asking.get( asking_key ).then( answer => closed || set_explanation( answer ) ).catch( failure => {
            if( closed ) return
            log.warn( `Explanation failed:`, failure.message )
            const { stopped } = use_service_store.getState()
            set_error( stopped ? `New explanations are paused. Close this window to see why.` : `Check your connection, or try again in a moment.` )
        } )
        return () => {
            closed = true
        }

    }, [ sentence, translated, source_language, target_language, level, attempt ] )

    useEffect( () => set_tapped( null ), [ translated, explanation ] )

    const html = useMemo( () => {
        const known = new Set( words.filter( word => word.is_word ).map( word => word.text.toLowerCase() ) )
        return { __html: mark_words( render_safe_markdown( explanation ), known ) }
    }, [ explanation, words ] )

    const tap = event => {
        if( event.type === `keydown` && ![ `Enter`, ` ` ].includes( event.key ) ) return
        const element = event.target.closest( `[data-word]` )
        if( event.type === `keydown` && element ) event.preventDefault()
        if( !element || element === tapped ) return set_tapped( null )
        set_tapped( element )
        glossary?.lookup( [ element.dataset.word ], { translated, original: sentence.text }, true )
    }

    const translate_again = async () => {
        const confirmed = await confirm( {
            title: `Translate this sentence again?`,
            body: <p>You get a new translation. The old one stays if it doesn't work.</p>,
            confirm_label: `Translate again`,
            danger: false
        } )
        if( !confirmed ) return
        set_translating( true )
        const answer = await on_translate_again()
        set_translating( false )
        if( !answer ) set_error( `The sentence could not be translated again. The old translation is still there.` )
    }

    const tapped_state = tapped && glossary?.state_of( tapped.dataset.word, translated )

    return <Modal
        title="Explanation"
        width="44rem"
        on_close={ on_close }
        header_actions={ <IconButton label="Translate again" icon={ <RotateCw strokeWidth={ 1.5 } /> } onClick={ translate_again } disabled={ translating } /> }
    >
        { /* One handler for the words in the translation and in the explanation */ }
        <div ref={ panel_ref } onClick={ tap } onKeyDown={ tap }>

            <Block>
                <small>Original</small>
                { sentence.text }
            </Block>

            <Block aria-busy={ translating }>
                <small>Translation</small>
                { words.map( ( { is_word, text }, index ) => is_word
                    ? <span key={ index } role="button" tabIndex={ 0 } data-word={ text }>{ text }</span>
                    : text ) }
            </Block>

            { error && <LoadError title="No explanation right now" error={ error } on_retry={ () => set_attempt( count => count + 1 ) } /> }
            { !error && ( !explanation || translating ) && <SkeletonParagraph lines={ 5 } /> }
            { !error && explanation && !translating && <Explanation data-explanation dangerouslySetInnerHTML={ html } /> }

        </div>

        { tapped && <WordBubble
            anchor={ tapped }
            container={ panel_ref.current.closest( `dialog` ) }
            meaning={ tapped_state?.meaning || ( tapped_state?.loading ? `…` : `No meaning found` ) }
        /> }
        { confirm_element }
    </Modal>

}
