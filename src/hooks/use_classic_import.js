import { useCallback, useRef, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import toast from 'react-hot-toast'
import { log } from 'mentie'
import { use_library_store } from '../stores/library_store.js'
import { parse_epub } from '../modules/epub_parser.js'
import { offer_parsed_book } from '../modules/book_handoff.js'

const BOOK_ID_PREFIX = `book_gutenberg_`

/** The library id of a classic, and back: null for uploaded books */
export const classic_book_id = gutenberg_id => `${ BOOK_ID_PREFIX }${ gutenberg_id }`
export const gutenberg_id_of = book_id => book_id.startsWith( BOOK_ID_PREFIX ) ? Number( book_id.slice( BOOK_ID_PREFIX.length ) ) : null

/** The catalogue sorts by surname; "Doyle, Arthur Conan" reads as "Arthur Conan Doyle" */
export const classic_author = book => {
    const { name = `Unknown author` } = book?.authors?.[0] || {}
    const [ surname, first_names, ...titles ] = name.split( `, ` )
    return first_names && !titles.length ? `${ first_names } ${ surname }` : name
}

const fetch_image = async url => {
    const blob = await fetch( url ).then( response => response.blob() ).catch( () => null )
    return blob?.type.startsWith( `image/` ) ? blob : null
}

/**
 * Puts a classic from the catalogue in the library and opens it. One already there just opens.
 * @returns {{ import_classic: Function, importing_id: number|null }} `import_classic( book )` takes a catalogue
 * entry; only `id` and `title` are required. It never throws: a failed download is reported to the reader.
 */
export const use_classic_import = () => {

    const navigate = useNavigate()
    const [ importing_id, set_importing_id ] = useState( null )
    // A ref, so import_classic stays the same function for memoised cards
    const importing_ref = useRef( null )

    const import_classic = useCallback( async book => {

        // One import at a time: a second would race the first for the spinner and the toast.
        // Say so rather than ignore the tap; disabling every Read button would re-render all cards.
        if( importing_ref.current ) {
            toast( `Still loading "${ importing_ref.current.title }", one moment` )
            return
        }

        const { get_book, add_book } = use_library_store.getState()
        const book_id = classic_book_id( book.id )
        importing_ref.current = book
        set_importing_id( book.id )
        let parsed = null
        let handed_off = false

        try {

            if( await get_book( book_id ) ) {
                navigate( `/read/${ book_id }` )
                return
            }

            // Fetch the epub from static assets
            const response = await fetch( `/gutenberg_epubs/${ book.id }.epub` )
            if( !response.ok ) throw new Error( `Failed to fetch epub` )

            // The app's own page answers for missing files instead of a 404
            const content_type = response.headers.get( `content-type` ) || ``
            if( !/epub|octet-stream/.test( content_type ) ) throw new Error( `Unexpected content type: ${ content_type }` )

            const array_buffer = await response.arrayBuffer()
            parsed = await parse_epub( array_buffer )
            const { metadata, cover_url } = parsed

            // The book's own cover, else the catalogue's
            const cover_image = cover_url && await fetch_image( cover_url ) || await fetch_image( `/gutenberg_epubs/${ book.id }.jpg` )

            const book_record = {
                id: book_id,
                title: metadata?.title || book.title,
                author: metadata?.creator || classic_author( book ),
                language: metadata?.language || book.languages?.[0] || `en`,
                cover_image,
                file: new Blob( [ array_buffer ], { type: `application/epub+zip` } ),
                added_at: new Date().toISOString()
            }

            await add_book( book_record )
            toast.success( `Added "${ book_record.title }"` )

            // The reader opens next: let it reuse this parse instead of re-reading the blob
            offer_parsed_book( book_id, { parsed, array_buffer } )
            handed_off = true
            navigate( `/read/${ book_id }` )

        } catch ( error ) {
            log.error( `Failed to import classic:`, error )
            toast.error( navigator.onLine === false ? `You are offline. Connect to the internet to open this book.` : `Could not load this book` )
        } finally {
            if( !handed_off ) parsed?.book?.destroy()
            importing_ref.current = null
            set_importing_id( null )
        }

    }, [ navigate ] )

    return { import_classic, importing_id }

}
