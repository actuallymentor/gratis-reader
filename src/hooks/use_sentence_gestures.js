import { useCallback, useEffect, useMemo, useRef } from 'react'

const HOLD_MS = 450
const REST_MS = 400
const MOVE_PX = 10
const EDGE_SHARE = 0.15

const word_at = target => target.closest?.( `[data-translation-word-index]` )
const sentence_at = target => target.closest?.( `[data-sentence-id]` )?.dataset.sentenceId

/**
 * What a finger, mouse or keyboard means on the page:
 * tap a word, hold a sentence, tap an original sentence, rest the mouse on a word, tap the margin.
 * @param {Object} actions
 * @param {Function} actions.select_word - Receives the word's element
 * @param {Function} actions.rest_on_word - Receives the word's element, or null when the mouse leaves
 * @param {Function} actions.tap_original - Receives the sentence id
 * @param {Function} actions.hold_sentence - Receives the sentence id
 * @param {Function} actions.tap_empty - Receives -1 (left margin), 1 (right margin) or 0
 * @returns {Object} Event handlers for the element around the text
 */
export const use_sentence_gestures = actions => {

    const actions_ref = useRef( actions )
    actions_ref.current = actions
    const hold = useRef( { timer: null, held: false, x: 0, y: 0 } )
    const rest_timer = useRef( null )

    const cancel_hold = useCallback( () => {
        clearTimeout( hold.current.timer )
        hold.current.timer = null
    }, [] )

    useEffect( () => () => {
        clearTimeout( hold.current.timer )
        clearTimeout( rest_timer.current )
    }, [] )

    return useMemo( () => {

        const activate = event => {
            const { select_word, tap_original, tap_empty } = actions_ref.current
            const word = word_at( event.target )
            if( word ) return select_word( word )
            const original = event.target.closest( `[data-showing-original]` )
            if( original ) return tap_original( original.dataset.sentenceId )
            if( event.type === `keydown` || sentence_at( event.target ) ) return tap_empty( 0 )
            const { left, width } = event.currentTarget.getBoundingClientRect()
            const share = ( event.clientX - left ) / width
            tap_empty( share < EDGE_SHARE ? -1 : share > 1 - EDGE_SHARE ? 1 : 0 )
        }

        return {

            onPointerDown: event => {
                cancel_hold()
                hold.current.held = false
                const sentence_id = sentence_at( event.target )
                if( !sentence_id || event.button !== 0 || !event.isPrimary ) return
                Object.assign( hold.current, { x: event.clientX, y: event.clientY } )
                hold.current.timer = setTimeout( () => {
                    hold.current.held = true
                    actions_ref.current.hold_sentence( sentence_id )
                }, HOLD_MS )
            },
            onPointerMove: event => {
                if( Math.hypot( event.clientX - hold.current.x, event.clientY - hold.current.y ) > MOVE_PX ) cancel_hold()
            },
            onPointerUp: cancel_hold,
            onPointerCancel: cancel_hold,
            onScroll: cancel_hold,
            // Phones would open their own text menu on top of ours, some just before our own hold is up
            onContextMenu: event => {
                if( hold.current.held || hold.current.timer ) event.preventDefault()
            },

            onClick: event => {
                // Lifting the finger after a hold is not a tap
                if( hold.current.held ) {
                    hold.current.held = false
                    return
                }
                activate( event )
            },
            onKeyDown: event => {
                if( ![ `Enter`, ` ` ].includes( event.key ) || !event.target.closest( `[role="button"]` ) ) return
                event.preventDefault()
                event.stopPropagation()
                activate( event )
            },

            onPointerOver: event => {
                if( event.pointerType !== `mouse` ) return
                clearTimeout( rest_timer.current )
                const word = word_at( event.target )
                if( !word ) return actions_ref.current.rest_on_word( null )
                // Just moving the mouse across the page looks nothing up
                rest_timer.current = setTimeout( () => actions_ref.current.rest_on_word( word ), REST_MS )
            },
            onPointerLeave: () => {
                clearTimeout( rest_timer.current )
                actions_ref.current.rest_on_word( null )
            }

        }

    }, [ cancel_hold ] )

}
