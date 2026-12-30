import { get_all_progress, get_progress, save_progress } from './cache.js'
import { fetch_places, push_place } from './api.js'
import { use_settings_store } from '../stores/settings_store.js'
import { log } from 'mentie'

// A place: { book_id, last_read_at, chapter_index, chapter_label, sentence_id, sentence_part, page, percent, language, level }
// and only on this device: `reader`, whose place it is, and `unread`, when the book was opened but no page was turned

const SHARE_DELAY_MS = 4_000
const REMEMBER_MS = 60_000
const current_reader = () => use_settings_store.getState().me?.id
// Just opening a book never beats having read in it
const read_at = place => !place || place.unread ? `` : place.last_read_at
const newest = ( a, b ) => a && ( !b || read_at( a ) >= read_at( b ) ) ? a : b

// The server hears about it once reading pauses; the device is always up to date. Chapter names stay here.
const waiting = new Map()
// Books opened before the server answered, with the date of the place they opened at.
// Their new places wait here until it is clear that no other device got further.
const unsure = new Map()
let share_timer

const share_now = () => {
    clearTimeout( share_timer )
    share_timer = null
    // Never someone else's places, when two people share a device
    const places = [ ...waiting.values() ].filter( ( { book_id, reader, unread } ) => reader === current_reader() && !unread && !unsure.has( book_id ) )
    places.forEach( ( { book_id } ) => waiting.delete( book_id ) )
    places.forEach( ( { chapter_label, unread, ...place } ) => push_place( place ).catch( error => {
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

export const is_unsure = book_id => unsure.has( book_id )

// What was read without internet reaches the server the next time there is some
const share_newer = async places => {
    const known = new Map( places.map( place => [ place.book_id, place ] ) )
    const local = await get_all_progress().catch( () => [] )
    local.filter( place => read_at( place ) > read_at( known.get( place.book_id ) ) ).forEach( share_soon )
}

/**
 * Places saved elsewhere, or null when there was no answer. Opening a book right after the library doesn't ask twice.
 * @param {number} patience_ms - Reading never waits longer than this
 */
const remote_places = async patience_ms => {
    if( navigator.onLine === false ) return null
    if( remembered.reader === current_reader() && Date.now() - remembered.at < REMEMBER_MS ) return remembered.places
    const asked = fetch_places().then( places => {
        remembered = { at: Date.now(), places, reader: current_reader() }
        share_newer( places )
        return places
    } ).catch( () => null )
    const too_slow = new Promise( resolve => setTimeout( () => resolve( null ), patience_ms ) )
    return Promise.race( [ asked, too_slow ] )
}

/**
 * Where every book was left, on this device or another one
 * @returns {Promise<Map<string, Object>>} book_id → its most recent place
 */
export const load_places = async () => {
    const [ local, remote ] = await Promise.all( [ get_all_progress().catch( () => [] ), remote_places( 1_500 ) ] )
    const places = new Map()
    for( const place of [ ...local, ...remote || [] ] ) places.set( place.book_id, newest( place, places.get( place.book_id ) ) )
    return places
}

// A place from elsewhere is also kept here, so it is there without internet
const keep_newest = async ( local, remote ) => {
    const place = newest( local, remote )
    if( place && place === remote ) await save_progress( { ...place, reader: current_reader() } ).catch( () => {} )
    return place
}

/** Where one book was left, or undefined when it was never opened */
export const load_place = async book_id => {
    const local = await get_progress( book_id ).catch( () => undefined )
    // A book that is new here may be half read elsewhere: worth a longer wait than starting over
    const remote = await remote_places( local ? 3_000 : 10_000 )
    if( !remote ) unsure.set( book_id, read_at( local ) )
    return keep_newest( local, remote?.find( place => place.book_id === book_id ) )
}

/** Where another device got to in the meantime, or null when this one is up to date */
export const newer_elsewhere = async book_id => {
    remembered = { at: 0, places: [] }
    const places = await remote_places( 10_000 )
    if( !places ) return null
    const remote = places.find( place => place.book_id === book_id )
    const local = await get_progress( book_id ).catch( () => undefined )
    const read_here = unsure.get( book_id ) ?? read_at( local )
    unsure.delete( book_id )
    if( !Number.isInteger( remote?.chapter_index ) || read_at( remote ) <= read_here ) return null
    waiting.delete( book_id )
    return keep_newest( null, remote )
}

/** Remembers a place on this device now and on the server shortly after */
export const save_place = async place => {
    const dated = { ...place, last_read_at: new Date().toISOString(), reader: current_reader() }
    share_soon( dated )
    await save_progress( dated )
}

/** Opens a book at its beginning with a language and level already chosen */
export const start_book = ( book_id, { language, level } ) => save_place( { book_id, chapter_index: null, language, level, percent: 0, unread: true } )
