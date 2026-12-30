import { get_all_progress, get_progress, save_progress } from './cache.js'
import { fetch_places, push_place } from './api.js'
import { log } from 'mentie'

// A place: { book_id, last_read_at, chapter_index, chapter_label, sentence_id, sentence_part, percent, language, level }

const SHARE_DELAY_MS = 4_000
const REMEMBER_MS = 60_000
const newest = ( a, b ) => !b || a && a.last_read_at >= b.last_read_at ? a : b

// The server hears about it once reading pauses; the device is always up to date. Chapter names stay here.
const waiting = new Map()
let share_timer

const share_now = () => {
    clearTimeout( share_timer )
    share_timer = null
    const places = [ ...waiting.values() ]
    waiting.clear()
    places.forEach( ( { chapter_label, ...place } ) => push_place( place ).catch( error => {
        log.debug( `Place not shared:`, error.message )
        // Without an answer it was the connection: keep it for later, unless reading went on
        if( !error.status && !waiting.has( place.book_id ) ) waiting.set( place.book_id, place )
    } ) )
}
const share_soon = place => {
    waiting.set( place.book_id, place )
    share_timer ||= setTimeout( share_now, SHARE_DELAY_MS )
}
if( typeof document !== `undefined` ) {
    document.addEventListener( `visibilitychange`, () => document.hidden && share_now() )
    window.addEventListener( `online`, share_now )
}

let remembered = { at: 0, places: [] }

// What was read without internet reaches the server the next time there is some
const share_newer = async places => {
    const known = new Map( places.map( place => [ place.book_id, place ] ) )
    const local = await get_all_progress().catch( () => [] )
    local.filter( place => place.last_read_at > ( known.get( place.book_id )?.last_read_at || `` ) ).forEach( share_soon )
}

/**
 * Places saved elsewhere, or nothing when offline or signed out. Opening a book right after the library doesn't ask twice.
 * @param {number} patience_ms - Reading never waits longer than this
 */
const remote_places = async patience_ms => {
    if( navigator.onLine === false ) return []
    if( Date.now() - remembered.at < REMEMBER_MS ) return remembered.places
    const asked = fetch_places().then( places => {
        remembered = { at: Date.now(), places }
        share_newer( places )
        return places
    } ).catch( () => [] )
    const too_slow = new Promise( resolve => setTimeout( () => resolve( [] ), patience_ms ) )
    return Promise.race( [ asked, too_slow ] )
}

/**
 * Where every book was left, on this device or another one
 * @returns {Promise<Map<string, Object>>} book_id → its most recent place
 */
export const load_places = async () => {
    const [ local, remote ] = await Promise.all( [ get_all_progress().catch( () => [] ), remote_places( 1_500 ) ] )
    const places = new Map()
    for( const place of [ ...local, ...remote ] ) places.set( place.book_id, newest( place, places.get( place.book_id ) ) )
    return places
}

/** Where one book was left, or undefined when it was never opened */
export const load_place = async book_id => {
    const local = await get_progress( book_id ).catch( () => undefined )
    // A book that is new here may be half read elsewhere: worth a longer wait than starting over
    const remote = await remote_places( local ? 3_000 : 10_000 )
    return newest( local, remote.find( place => place.book_id === book_id ) )
}

/** Remembers a place on this device now and on the server shortly after */
export const save_place = async place => {
    const dated = { ...place, last_read_at: new Date().toISOString() }
    share_soon( dated )
    await save_progress( dated )
}

/** Opens a book at its beginning with a language and level already chosen */
export const start_book = ( book_id, { language, level } ) => save_place( { book_id, chapter_index: null, language, level, percent: 0 } )
