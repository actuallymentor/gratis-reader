import { memo, Fragment, useEffect, useState } from 'react'
import styled from 'styled-components'
import Sentence from './Sentence.jsx'

const Paragraph = styled.p`
    margin-bottom: var(--space-l);
    line-height: 1.8;
`

const Heading = styled.div`
    font-family: var(--font-heading);
    font-weight: 400;
    margin: var(--space-xl) 0 var(--space-l);
    /* Never the last line of a page */
    break-after: avoid;
    break-inside: avoid;

    &[data-level="1"] { font-size: 1.8em; }
    &[data-level="2"] { font-size: 1.4em; }
    &[data-level="3"] { font-size: 1.2em; }
    &[data-level="4"], &[data-level="5"], &[data-level="6"] { font-size: 1.1em; }
`

const ListContainer = styled.ul`
    margin-bottom: var(--space-l);
    padding-left: var(--space-xl);
    list-style-type: ${ p => p.$ordered ? `decimal` : `disc` };
`

const ListItem = styled.li`
    margin-bottom: var(--space-s);
    line-height: 1.8;
`

const Blockquote = styled.blockquote`
    border-left: 3px solid var(--accent);
    padding-left: var(--space-l);
    margin: var(--space-l) 0;
    color: var(--text-muted);
    font-style: italic;
`

const Figure = styled.img`
    display: block;
    max-width: 100%;
    /* A picture has to fit on one page */
    max-height: calc(100cqh - var(--space-l) * 2);
    height: auto;
    margin: var(--space-l) auto;
    break-inside: avoid;
`

// EPUB images are archive paths; the reader resolves them to blob URLs on demand
function ChapterImage( { src, alt, resolve_asset, ...rest } ) {

    const [ url, set_url ] = useState( null )

    useEffect( () => {
        let live = true
        resolve_asset( src ).then( resolved => live && set_url( resolved ) ).catch( () => {} )
        return () => {
            live = false
        }
    }, [ src, resolve_asset ] )

    return url ? <Figure src={ url } alt={ alt } { ...rest } /> : null

}

/**
 * Renders one chapter's parsed elements.
 * Memoised so changes around the page do not rebuild the element tree for every sentence in the chapter.
 * @param {Object} props
 * @param {Array} props.elements - Parsed chapter elements
 * @param {Object} props.translations - Sentence id to translated text
 * @param {Object|null} props.selection - { sentence_id, word_index } of the word with an open bubble
 * @param {Set<string>} props.originals - Sentences the reader swapped to the original
 * @param {boolean} props.waiting - Missing translations are on their way
 * @param {Function} props.resolve_asset - Turns an image element's src into a loadable URL
 * @returns {JSX.Element}
 */
function ChapterContent( { elements, translations, selection, originals, waiting, resolve_asset } ) {

    // Render sentences with inter-sentence spacing via text node
    const render_sentence = ( sentence, index ) => <Fragment key={ sentence.id }>
        { index > 0 && ` ` }
        <Sentence
            sentence_id={ sentence.id }
            original={ sentence.text }
            translated={ translations[sentence.id] }
            showing_original={ originals.has( sentence.id ) }
            waiting={ waiting }
            selected_word_index={ selection?.sentence_id === sentence.id ? selection.word_index : null }
        />
    </Fragment>

    const render_element = ( element, i ) => {

        // The chapter list can point into the middle of a chapter
        const anchors = { 'data-anchors': element.anchors?.join( ` ` ) }

        switch ( element.type ) {

        case `heading`:
            return <Heading key={ i } { ...anchors } role="heading" aria-level={ element.level } data-level={ element.level }>
                { element.sentences.map( render_sentence ) }
            </Heading>

        case `paragraph`:
            return <Paragraph key={ i } { ...anchors }>
                { element.sentences.map( render_sentence ) }
            </Paragraph>

        case `unordered_list`:
        case `ordered_list`:
            return <ListContainer key={ i } { ...anchors } $ordered={ element.type === `ordered_list` }>
                { element.items.map( ( item, j ) =>
                    <ListItem key={ j }>
                        { item.sentences.map( render_sentence ) }
                    </ListItem>
                ) }
            </ListContainer>

        case `blockquote`:
            return <Blockquote key={ i } { ...anchors }>
                { element.sentences.map( render_sentence ) }
            </Blockquote>

        case `image`:
            return <ChapterImage key={ i } { ...anchors } src={ element.src } alt={ element.alt } resolve_asset={ resolve_asset } />

        default:
            return null
        }

    }

    return <>{ elements.map( render_element ) }</>

}

export default memo( ChapterContent )
