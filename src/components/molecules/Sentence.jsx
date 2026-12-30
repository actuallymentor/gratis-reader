import { memo } from 'react'
import styled from 'styled-components'
import { segment_translation_text } from '../../modules/translation_alignment.js'

// Words are plain spans styled from the sentence: a styled-component instance per
// word costs a hook call and class resolution for thousands of words per chapter.
const Text = styled.span`

    transition: opacity 200ms ease;

    /* Not ready yet: the original shows through until its translation arrives */
    &[data-pale] { color: var(--text-muted); opacity: 0.55; }

    &[data-showing-original] {
        border-radius: 3px;
        background: var(--accent-light);
        box-shadow: 0 0 0 3px var(--accent-light);
        box-decoration-break: clone;
        -webkit-box-decoration-break: clone;
        cursor: pointer;
    }

    & [data-translation-word-index] {
        border-radius: 2px;
        cursor: pointer;
        text-decoration-thickness: 2px;
        text-underline-offset: 0.15em;
        touch-action: manipulation;
    }

    & [data-translation-word-index][aria-expanded="true"] { text-decoration-line: underline; }

    /* Holding a finger on the text belongs to the app, not to the phone's own text selection */
    @media (hover: none) {
        user-select: none;
        -webkit-user-select: none;
        -webkit-touch-callout: none;
    }

    @media (prefers-reduced-motion: reduce) { transition: none; }
`

/**
 * One sentence of the book: its translation as tappable words, or the original.
 * Taps are handled once for the whole page, see use_sentence_gestures.
 * @param {Object} props
 * @param {string} props.sentence_id
 * @param {string} props.original
 * @param {string} [props.translated] - Missing while it is being translated
 * @param {boolean} [props.showing_original] - The reader asked to see the original of this sentence
 * @param {boolean} [props.waiting] - A translation is on its way
 * @param {number|null} [props.selected_word_index]
 * @returns {JSX.Element}
 */
function Sentence( { sentence_id, original, translated, showing_original = false, waiting = false, selected_word_index = null } ) {

    const is_original = showing_original || !translated

    // Words keep their number in either language: it is how the page knows what is on screen
    const words = segment_translation_text( is_original ? original : translated ).map( ( { is_word, text, word_index }, index ) => {
        if( !is_word ) return text
        const position = { 'data-reading-word': text, 'data-reading-word-index': word_index }
        if( is_original ) return <span key={ index } { ...position }>{ text }</span>
        return <span
            key={ index }
            role="button"
            tabIndex={ 0 }
            aria-expanded={ word_index === selected_word_index }
            aria-label={ `${ text }, show meaning` }
            data-translation-word={ text }
            data-translation-word-index={ word_index }
            { ...position }
        >{ text }</span>
    } )

    if( translated && showing_original ) return <Text
        data-sentence-id={ sentence_id }
        data-showing-original
        role="button"
        tabIndex={ 0 }
        aria-label={ `Original: ${ original }. Show the translation.` }
    >{ words }</Text>

    return <Text data-sentence-id={ sentence_id } data-pale={ !translated && waiting ? `` : undefined }>{ words }</Text>

}

// A chapter holds hundreds of sentences; only the ones that change may render again
export default memo( Sentence )
