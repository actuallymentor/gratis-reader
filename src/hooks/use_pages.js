import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react'

const SETTLE_MS = 120
// A trackpad keeps sending wheel events while it glides: a pause starts the next turn
const WHEEL_PAUSE_MS = 120
const WHEEL_MIN_DELTA = 4
const SWIPE_PAST_EDGE_PX = 60

const prefers_stillness = () => window.matchMedia?.( `(prefers-reduced-motion: reduce)` ).matches

/**
 * Finds the element a place points at
 * @param {HTMLElement} stage
 * @param {Object} place - { sentence_id, sentence_part } or { anchor }
 * @returns {HTMLElement|null}
 */
const element_at = ( stage, { sentence_id, sentence_part = 0, anchor } ) => {

    if( anchor ) return stage.querySelector( `[data-anchors~="${ CSS.escape( anchor ) }"]` )
    if( !sentence_id ) return null

    // The app may have learned to split this paragraph differently since: its start is close enough
    const paragraph_id = sentence_id.slice( 0, sentence_id.lastIndexOf( `:` ) + 1 )
    const sentence = stage.querySelector( `[data-sentence-id="${ CSS.escape( sentence_id ) }"]` )
        || stage.querySelector( `[data-sentence-id^="${ CSS.escape( paragraph_id ) }"]` )
    const words = sentence?.querySelectorAll( `[data-reading-word-index]` ) || []
    return words[Math.min( words.length - 1, Math.round( sentence_part * words.length ) )] || sentence

}

/**
 * Turns a horizontally scrolling stage of CSS columns into book pages. Swiping is native scrolling
 * with snap points; this adds keys, buttons, the wheel, and a place that survives reflow:
 * translations are longer or shorter than the original, so text moves between pages while you read.
 * @param {Object} options
 * @param {Object} options.stage_ref - The scrolling element, exactly one page wide
 * @param {Object} options.columns_ref - The element whose columns are the pages
 * @param {string|null} options.content_key - Identifies the chapter on the page; null while it loads
 * @param {Object|null} options.start - Where a newly opened chapter begins: { sentence_id, sentence_part }, { anchor }, { page: 'last' } or null
 * @param {Array} options.reflow_keys - Anything that changes how much text fits on a page
 * @param {Function} options.on_past_end - Turning past the last page
 * @param {Function} options.on_past_start - Turning back from the first page
 * @returns {{ page: number, pages: number, place: Object|null, turn: Function, go_to: Function }}
 */
export const use_pages = ( { stage_ref, columns_ref, content_key, start, reflow_keys, on_past_end, on_past_start } ) => {

    const [ page, set_page ] = useState( 0 )
    const [ pages, set_pages ] = useState( 1 )
    const [ place, set_place ] = useState( null )
    const [ measure_count, set_measure_count ] = useState( 0 )

    const place_ref = useRef( null )
    const moving_ref = useRef( { scrolling: false, touching: false, target: null, restored_left: null, width: 0, heading_for: {}, start_moving: () => {} } )
    const latest = useRef( null )
    latest.current = { pages, on_past_end, on_past_start }

    const page_width = () => stage_ref.current?.getBoundingClientRect().width || 1
    const page_of = useCallback( element => {
        const stage = stage_ref.current
        const [ rect ] = element.getClientRects()
        if( !rect ) return 0
        const left = rect.left - stage.getBoundingClientRect().left + stage.scrollLeft
        return Math.max( 0, Math.floor( left / page_width() + 0.01 ) )
    }, [ stage_ref ] )

    // The first word on a page, by default the visible one
    const visible_place = useCallback( page_number => {
        const stage = stage_ref.current
        const bounds = stage.getBoundingClientRect()
        const offset = page_number === undefined ? 0 : page_number * page_width() - stage.scrollLeft
        const [ left, right ] = [ bounds.left + offset, bounds.right + offset ]
        const is_visible = element => [ ...element.getClientRects() ].some( rect => rect.width > 0 && rect.left >= left - 1 && rect.left < right )
        const sentence = [ ...stage.querySelectorAll( `[data-sentence-id]` ) ].find( is_visible )
        if( !sentence ) return { page: page_number ?? Math.round( stage.scrollLeft / page_width() ) }
        const words = [ ...sentence.querySelectorAll( `[data-reading-word-index]` ) ]
        const first = Math.max( 0, words.findIndex( is_visible ) )
        return { sentence_id: sentence.dataset.sentenceId, sentence_part: words.length ? first / words.length : 0 }
    }, [ stage_ref ] )

    const show_place = useCallback( () => {
        const stage = stage_ref.current
        const target = place_ref.current
        const element = target && element_at( stage, target )
        const last = latest.current.pages - 1
        const wanted = element ? page_of( element ) : target?.page === `last` ? last : target?.page || 0
        const next_page = Math.min( wanted, last )
        const left = next_page * page_width()
        // This position is ours: scroll events for it must not count as the reader moving to an earlier word on the page
        moving_ref.current.restored_left = left
        moving_ref.current.width = page_width()
        if( Math.abs( stage.scrollLeft - left ) > 1 ) stage.scrollLeft = left
        set_page( next_page )
        return element
    }, [ stage_ref, page_of ] )

    // A new chapter starts at the place it was opened for
    useLayoutEffect( () => {
        if( !content_key ) return
        place_ref.current = start
        moving_ref.current = { ...moving_ref.current, target: null, scrolling: false, touching: false, heading_for: {} }
        set_measure_count( count => count + 1 )
    // `start` belongs to the chapter that is opening; it never moves an open one
    }, [ content_key ] )

    // Count the pages whenever the text or the screen changes, before the browser paints
    useLayoutEffect( () => {
        if( !columns_ref.current || !content_key ) return
        const count = Math.max( 1, Math.ceil( columns_ref.current.scrollWidth / page_width() - 0.02 ) )
        latest.current.pages = count
        set_pages( count )
    }, [ content_key, measure_count, ...reflow_keys ] )

    // Then stay with the word that was on top. A page that is being swiped is left alone.
    useLayoutEffect( () => {
        if( !stage_ref.current || !content_key ) return
        const { scrolling, touching } = moving_ref.current
        if( scrolling || touching ) return
        // The browser refuses to go to a page before its snap point exists; the next render has them all
        if( pages !== latest.current.pages ) return
        const element = show_place()
        // Now that the page is known, a chapter link or "last page" becomes a real place in the text
        const linked = !place_ref.current?.sentence_id && element?.querySelector( `[data-sentence-id]` )
        if( linked ) place_ref.current = { sentence_id: linked.dataset.sentenceId, sentence_part: 0 }
        else if( !place_ref.current?.sentence_id ) place_ref.current = visible_place()
        set_place( current => current?.sentence_id === place_ref.current.sentence_id && current?.sentence_part === place_ref.current.sentence_part ? current : place_ref.current )
    }, [ content_key, measure_count, pages, show_place, visible_place, ...reflow_keys ] )

    const turn = useCallback( direction => {
        const { pages: count, on_past_end: after, on_past_start: before } = latest.current
        const from = moving_ref.current.target ?? Math.round( stage_ref.current.scrollLeft / page_width() )
        const target = from + direction
        if( target < 0 ) return before()
        if( target >= count ) return after()
        moving_ref.current.target = target
        moving_ref.current.restored_left = null
        // Translations that land during the turn move the text, but not where the reader is going
        moving_ref.current.heading_for[target] = visible_place( target )
        // From this moment, not from the first scroll event: a translation landing in between would undo the turn
        moving_ref.current.start_moving()
        stage_ref.current.scrollTo( { left: target * page_width(), behavior: prefers_stillness() ? `auto` : `smooth` } )
    }, [ stage_ref, visible_place ] )

    const go_to = useCallback( target => {
        place_ref.current = target
        Object.assign( moving_ref.current, { target: null, scrolling: false, heading_for: {} } )
        set_measure_count( count => count + 1 )
    }, [] )

    // Swipes, the wheel, and anything that changes the size of the page
    useEffect( () => {

        const stage = stage_ref.current
        if( !stage ) return

        const measure = () => set_measure_count( count => count + 1 )
        let settle_timer
        let last_wheel = 0
        let touch_start = null

        const settle = () => {
            const moving = moving_ref.current
            if( moving.touching ) return
            moving.scrolling = false
            moving.target = null
            const was_restored = moving.restored_left !== null && Math.abs( stage.scrollLeft - moving.restored_left ) < 2
            if( !was_restored ) {
                place_ref.current = moving.heading_for[Math.round( stage.scrollLeft / page_width() )] || visible_place()
                set_place( place_ref.current )
            }
            moving.heading_for = {}
            set_page( Math.round( stage.scrollLeft / page_width() ) )
            // Text that arrived during the swipe has moved things
            measure()
        }
        const on_scroll = () => {
            // The screen changed size and the browser moved the pages, not the reader: the measurement that follows puts it right
            if( Math.abs( page_width() - moving_ref.current.width ) > 0.5 ) return
            const { scrolling, touching, target, restored_left } = moving_ref.current
            // Our own correction is no movement; treating it as one would let the next translation move the reader
            if( !scrolling && !touching && target === null && restored_left !== null && Math.abs( stage.scrollLeft - restored_left ) < 2 ) return
            moving_ref.current.scrolling = true
            clearTimeout( settle_timer )
            settle_timer = setTimeout( settle, SETTLE_MS )
        }

        moving_ref.current.start_moving = on_scroll

        const on_wheel = event => {
            // Sideways gestures already scroll the pages
            if( event.ctrlKey || Math.abs( event.deltaX ) > Math.abs( event.deltaY ) ) return
            event.preventDefault()
            const is_new_gesture = event.timeStamp - last_wheel > WHEEL_PAUSE_MS
            last_wheel = event.timeStamp
            if( is_new_gesture && Math.abs( event.deltaY ) >= WHEEL_MIN_DELTA ) turn( Math.sign( event.deltaY ) )
        }

        // There is nothing left to scroll beyond the outer pages, so a swipe there opens the next chapter
        const on_touch_end = event => {
            // Another finger is still on the page
            if( event.touches.length ) return
            moving_ref.current.touching = false
            // The phone was turned with a finger on the page
            if( Math.abs( page_width() - moving_ref.current.width ) > 0.5 ) {
                moving_ref.current.scrolling = false
                touch_start = null
                return measure()
            }
            on_scroll()
            // Nothing moved, but a translation may have landed under the resting finger
            if( !moving_ref.current.scrolling ) measure()
            const start_point = touch_start
            touch_start = null
            if( !start_point || event.type === `touchcancel` ) return
            const [ touch ] = event.changedTouches
            const dx = touch.clientX - start_point.x
            if( Math.abs( dx ) < SWIPE_PAST_EDGE_PX || Math.abs( dx ) < Math.abs( touch.clientY - start_point.y ) * 1.5 ) return
            if( dx < 0 && start_point.at_end ) latest.current.on_past_end()
            if( dx > 0 && start_point.at_start ) latest.current.on_past_start()
        }
        const on_touch_start = event => {
            const moving = moving_ref.current
            const [ touch ] = event.touches
            const at = Math.round( stage.scrollLeft / page_width() )
            // Where a swipe can go is only known now: translations may move the text under the finger
            if( !moving.scrolling && !moving.touching ) moving.heading_for = Object.fromEntries( [ at - 1, at, at + 1 ].filter( number => number >= 0 && number < latest.current.pages ).map( number => [ number, visible_place( number ) ] ) )
            moving.touching = true
            // A translation can replace the touched word, and then its touch no longer reaches the stage
            event.target.addEventListener( `touchend`, on_touch_end, { once: true } )
            event.target.addEventListener( `touchcancel`, on_touch_end, { once: true } )
            touch_start = event.touches.length > 1 ? null : { x: touch.clientX, y: touch.clientY, at_start: at === 0, at_end: at >= latest.current.pages - 1 }
        }

        const observer = new ResizeObserver( measure )
        observer.observe( stage )
        document.fonts?.ready.then( measure )
        stage.addEventListener( `scroll`, on_scroll )
        stage.addEventListener( `wheel`, on_wheel, { passive: false } )
        stage.addEventListener( `touchstart`, on_touch_start, { passive: true } )
        // Pictures take their space once they are loaded; load events don't bubble
        stage.addEventListener( `load`, measure, true )

        return () => {
            clearTimeout( settle_timer )
            observer.disconnect()
            stage.removeEventListener( `scroll`, on_scroll )
            stage.removeEventListener( `wheel`, on_wheel )
            stage.removeEventListener( `touchstart`, on_touch_start )
            stage.removeEventListener( `load`, measure, true )
        }

    }, [ stage_ref, content_key, turn, visible_place ] )

    return { page, pages, place, turn, go_to }

}
