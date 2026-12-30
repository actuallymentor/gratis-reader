import { useCallback, useEffect, useState } from 'react'
import styled from 'styled-components'
import { Loader2, Plus, Upload } from 'lucide-react'
import toast from 'react-hot-toast'
import { log } from 'mentie'
import { ButtonBase } from '../atoms/Button.jsx'
import { parse_epub, hash_buffer } from '../../modules/epub_parser.js'
import { use_library_store } from '../../stores/library_store.js'

// A label around a visually hidden file input: Tab reaches the input and Enter or Space opens
// the native file chooser, with no scripted click
const PickerButton = styled( ButtonBase )`
    background: var(--bg-surface);
    color: var(--text);
    cursor: ${ p => p.$busy ? `progress` : `pointer` };

    &:focus-within { box-shadow: 0 0 0 5px var(--focus-halo); }

    .spin { animation: spin 1s linear infinite; }
`

// Covers the page while a file is dragged over it. It ignores the pointer, so the window keeps the drag events.
const DropOverlay = styled.div`
    position: fixed;
    inset: 0;
    z-index: 100;
    display: grid;
    place-items: center;
    padding: var(--space-m);
    background: var(--overlay);
    pointer-events: none;
`

const DropPanel = styled.div`
    display: grid;
    place-content: center;
    justify-items: center;
    gap: var(--space-s);
    width: 100%;
    height: 100%;
    border: 2px dashed var(--accent);
    border-radius: var(--radius-l);
    background: var(--bg-surface);
    color: var(--text);
    font-size: 1.25rem;
    text-align: center;

    svg { width: 2rem; height: 2rem; color: var(--link); }
`

const HiddenInput = styled.input`
    position: absolute;
    width: 1px;
    height: 1px;
    opacity: 0;
    overflow: hidden;
    clip: rect(0 0 0 0);
`

const MAX_FILE_SIZE = 200 * 1024 * 1024
const has_files = event => event.dataTransfer?.types?.includes( `Files` )

/**
 * "Add book" button for EPUB files. While it is on the page, a file can also be dropped anywhere.
 */
export default function FileUploader() {

    const [ is_dragging, set_is_dragging ] = useState( false )
    const [ is_uploading, set_is_uploading ] = useState( false )
    const add_book = use_library_store( state => state.add_book )

    const process_file = useCallback( async ( file ) => {

        if( !file.name.toLowerCase().endsWith( `.epub` ) ) {
            toast.error( `Only EPUB files are supported` )
            return
        }

        // Reject excessively large files to prevent browser memory exhaustion
        if( file.size > MAX_FILE_SIZE ) {
            toast.error( `File is too large (max 200 MB)` )
            return
        }

        set_is_uploading( true )

        try {
            const array_buffer = await file.arrayBuffer()
            const book_hash = await hash_buffer( array_buffer )

            // Parse to extract metadata, then release the archive once the cover is copied out
            const { metadata, cover_url, book } = await parse_epub( array_buffer )

            // Convert cover URL to blob if available
            let cover_blob = null
            try {
                if( cover_url ) {
                    const response = await fetch( cover_url )
                    if( response.ok ) cover_blob = await response.blob()
                }
            } catch ( error ) {
                log.debug( `Could not fetch cover blob:`, error.message )
            } finally {
                book.destroy()
            }

            // Create book record
            const book_record = {
                id: `book_${ book_hash }`,
                title: metadata.title || file.name.replace( /\.epub$/i, `` ),
                author: metadata.creator || `Unknown`,
                language: metadata.language || `en`,
                cover_image: cover_blob,
                file: new Blob( [ array_buffer ], { type: `application/epub+zip` } ),
                added_at: new Date().toISOString()
            }

            await add_book( book_record )
            toast.success( `Added "${ book_record.title }"` )
            log.info( `Book uploaded:`, book_record.title )

        } catch ( error ) {
            log.error( `Failed to process EPUB:`, error )
            toast.error( `Could not read this file` )
        } finally {
            set_is_uploading( false )
        }

    }, [ add_book ] )

    // Files dropped anywhere on the page
    useEffect( () => {

        // Moving between elements fires enter and leave in pairs: only the last leave means the file left the page
        let depth = 0
        const track = change => event => {
            if( !has_files( event ) ) return
            event.preventDefault()
            depth = Math.max( 0, depth + change )
            set_is_dragging( depth > 0 )
        }
        const drop = event => {
            if( !has_files( event ) ) return
            event.preventDefault()
            depth = 0
            set_is_dragging( false )
            const [ file ] = event.dataTransfer.files
            if( file && !is_uploading ) process_file( file )
        }

        const listeners = { dragenter: track( 1 ), dragover: track( 0 ), dragleave: track( -1 ), drop }
        Object.entries( listeners ).forEach( ( [ name, listener ] ) => window.addEventListener( name, listener ) )
        return () => Object.entries( listeners ).forEach( ( [ name, listener ] ) => window.removeEventListener( name, listener ) )

    }, [ process_file, is_uploading ] )

    const pick_file = event => {
        const [ file ] = event.target.files
        if( file ) process_file( file )
        // Browsers stay silent when the same file is picked twice in a row, unless the field is emptied
        event.target.value = ``
    }

    return <>

        <PickerButton as="label" $busy={ is_uploading }>
            { is_uploading ? <Loader2 className="spin" strokeWidth={ 1.5 } aria-hidden="true" /> : <Plus strokeWidth={ 1.5 } aria-hidden="true" /> }
            <span aria-live="polite">{ is_uploading ? `Adding…` : `Add book` }</span>
            <HiddenInput type="file" accept=".epub" disabled={ is_uploading } onChange={ pick_file } />
        </PickerButton>

        { is_dragging && <DropOverlay>
            <DropPanel>
                <Upload strokeWidth={ 1.5 } aria-hidden="true" />
                Drop an EPUB file to add it
            </DropPanel>
        </DropOverlay> }

    </>

}
