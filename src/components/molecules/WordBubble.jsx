import { useLayoutEffect, useRef } from 'react'
import { createPortal } from 'react-dom'
import styled from 'styled-components'

const SCREEN_GAP = 12
const WORD_GAP = 8

const Bubble = styled.div`
    position: fixed;
    top: 0;
    left: 0;
    z-index: 100;
    width: max-content;
    max-width: min(22rem, calc(100vw - 1.5rem));
    padding: var(--space-s) 0.75rem;
    border: 1px solid var(--border);
    border-radius: var(--radius-m);
    background: var(--bg-surface);
    color: var(--text);
    box-shadow: var(--shadow-l);
    font-size: 1rem;
    line-height: 1.4;
    overflow-wrap: anywhere;
    visibility: hidden;

    &[role="tooltip"] { pointer-events: none; }

    strong { display: block; font-weight: 600; }
`

const Actions = styled.div`
    display: flex;
    flex-wrap: wrap;
    gap: 0.5rem;
    margin-top: var(--space-s);
`

const clamp = ( value, minimum, maximum ) => Math.max( minimum, Math.min( maximum, value ) )

/**
 * A small bubble at a word: its meaning, and what else can be done with the sentence
 * @param {Object} props
 * @param {HTMLElement} props.anchor - The word
 * @param {HTMLElement} [props.container] - An open dialog has to hold its own bubbles
 * @param {React.ReactNode} props.meaning
 * @param {React.ReactNode} [props.children] - Buttons. Without them the bubble can't be touched.
 */
export default function WordBubble( { anchor, container = document.body, meaning, children } ) {

    const bubble_ref = useRef( null )

    // Text moves while translations arrive, so follow the word on every render and scroll
    useLayoutEffect( () => {

        const place = () => {
            const bubble = bubble_ref.current
            const [ word ] = [ ...anchor.getClientRects() ].filter( rect => rect.right > 0 && rect.left < window.innerWidth )
            if( !bubble ) return
            if( !word ) {
                bubble.style.visibility = `hidden`
                return
            }
            const { offsetWidth: width, offsetHeight: height } = bubble
            const above = word.top - WORD_GAP - height
            bubble.style.left = `${ clamp( word.left + word.width / 2 - width / 2, SCREEN_GAP, window.innerWidth - SCREEN_GAP - width ) }px`
            bubble.style.top = `${ above >= SCREEN_GAP ? above : Math.min( word.bottom + WORD_GAP, window.innerHeight - SCREEN_GAP - height ) }px`
            bubble.style.visibility = `visible`
        }

        place()
        // The page may still move to keep the reader's place after this render
        const frame = requestAnimationFrame( place )
        window.addEventListener( `resize`, place )
        window.addEventListener( `scroll`, place, true )
        return () => {
            cancelAnimationFrame( frame )
            window.removeEventListener( `resize`, place )
            window.removeEventListener( `scroll`, place, true )
        }

    } )

    return createPortal( <Bubble ref={ bubble_ref } role={ children ? `dialog` : `tooltip` } aria-label={ children ? `Meaning of ${ anchor.textContent }` : undefined } data-word-bubble>
        <strong aria-live="polite">{ meaning }</strong>
        { children && <Actions>{ children }</Actions> }
    </Bubble>, container )

}
