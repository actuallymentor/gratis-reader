import { get_all_progress, get_progress, save_progress } from './cache.js'
import { fetch_places, push_place } from './api.js'
import { log } from 'mentie'

// A place: { book_id, last_read_at, chapter_index, chapter_label, sentence_id, sentence_part, percent, language, level }

const SHARE_DELAY_MS = 4_000
const newest = ( a, b ) => !b || a && a.last_read_at >= b.last_read_at ? a : b

const REMEMBER_MS = 60_000
let remembered = { at: 0, places: [] }

/** Places saved elsewhere, or nothing when offline or signed out. Opening a book right after the library doesn't ask twice. */
const remote_places = async () => {
    if( navigator.onLine === false ) return []
    if( Date.now() - remembered.at < REMEMBER_MS ) return remembered.places
    const asked = fetch_places().then( places => {
        remembered = { at: Date.now(), places }
        return places
    } ).catch( () => [] )
    // Reading never waits for them for long
    const too_slow = new Promise( resolve => setTimeout( () => resolve( [] ), 1_500 ) )
    return Promise.race( [ asked, too_slow ] )
}

/**
 * Where every book was left, on this device or another one
 * @returns {Promise<Map<string, Object>>} book_id → its most recent place
 */
export const load_places = async () => {
    const [ local, remote ] = await Promise.all( [ get_all_progress().catch( () => [] ), remote_places() ] )
    const places = new Map()
    for( const place of [ ...local, ...remote ] ) places.set( place.book_id, newest( place, places.get( place.book_id ) ) )
    return places
}

/** Where one book was left, or undefined when it was never opened */
export const load_place = async book_id => {
    const [ local, remote ] = await Promise.all( [ get_progress( book_id ).catch( () => undefined ), remote_places() ] )
    return newest( local, remote.find( place => place.book_id === book_id ) )
}

// The server hears about it once reading pauses; the device is always up to date
const waiting = new Map()
let share_timer

const share_now = () => {
    clearTimeout( share_timer )
    share_timer = null
    const places = [ ...waiting.values() ]
    waiting.clear()
    places.forEach( place => push_place( place ).catch( error => log.debug( `Place not shared:`, error.message ) ) )
}
if( typeof document !== `undefined` ) document.addEventListener( `visibilitychange`, () => document.hidden && share_now() )

/** Remembers a place on this device now and on the server shortly after */
export const save_place = async place => {
    const dated = { ...place, last_read_at: new Date().toISOString() }
    waiting.set( place.book_id, dated )
    share_timer ||= setTimeout( share_now, SHARE_DELAY_MS )
    await save_progress( dated )
}

/** Opens a book at its beginning with a language and level already chosen */
export const start_book = ( book_id, { language, level } ) => save_place( { book_id, chapter_index: null, language, level, percent: 0 } )
