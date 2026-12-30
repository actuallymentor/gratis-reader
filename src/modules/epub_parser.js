import { log } from 'mentie'
import { split_sentences } from './sentence_splitter.js'

// Bump when extract_chapter_content or the splitter changes shape: cached chapters are rebuilt.
// v2: image elements carry their path inside the EPUB archive instead of the raw relative src.
// v3: that path stays URI-encoded; epubjs decodes it once when reading from the archive.
// v4: sentences end after their closing quote, pictures inside SVG and paragraphs, link targets, section sizes.
export const PARSER_VERSION = 5

// Book identity hashes only the archive head, which is enough to tell files apart cheaply
export const HASH_BYTES = 8192

/**
 * Loads the epubjs module on demand: with JSZip and xmldom it is a third of the
 * bundle and only needed once a book is opened. A failed download is a network
 * problem, never a verdict on the book, so callers can tell the two apart.
 * @returns {Promise<Function>} The ePub factory
 */
export const load_epubjs = async () => {
    try {
        const { default: ePub } = await import( `epubjs` )
        return ePub
    } catch ( error ) {
        throw Object.assign( new Error( `Could not load the EPUB parser: ${ error.message }` ), { code: `module_load` } )
    }
}

/**
 * Parses an EPUB file and extracts metadata + content structure
 * @param {ArrayBuffer} array_buffer - The EPUB file data
 * @param {number} [timeout_ms=15000] - Max time to wait for epubjs to parse
 * @returns {Promise<Object>} { metadata, toc, spine, cover_url, book }
 */
export const parse_epub = async ( array_buffer, timeout_ms = 15_000 ) => {

    const ePub = await load_epubjs()
    const book = ePub( array_buffer )

    // epubjs hangs forever on corrupt/non-epub data — race against a timeout
    let timeout_id
    const timeout = new Promise( ( _, reject ) =>
        timeout_id = setTimeout( () => reject( new Error( `epub parse timed out after ${ timeout_ms }ms` ) ), timeout_ms )
    )
    try {
        await Promise.race( [ book.ready, timeout ] )
    } catch ( error ) {
        // A failed parse still holds the archive and any object URLs it minted
        book.destroy()
        throw error
    } finally {
        clearTimeout( timeout_id )
    }

    // Load metadata — guard against epubjs failing to parse (e.g. image-heavy epubs)
    const metadata = await book.loaded?.metadata || {}
    log.info( `Parsed EPUB:`, metadata.title, `by`, metadata.creator )

    // Load cover URL
    let cover_url = null
    try {
        cover_url = await book.coverUrl()
    } catch ( error ) {
        log.debug( `No cover image found:`, error.message )
    }

    // Load table of contents and flatten nested subitems into a single list
    const navigation = await book.loaded?.navigation || {}
    const raw_toc = navigation.toc || []

    const flatten_toc = ( items ) => items.flatMap( item =>
        [ item, ... item.subitems?.length ? flatten_toc( item.subitems ) : []  ]
    )

    const toc = flatten_toc( raw_toc )

    // Load spine items
    const spine = book.spine?.spineItems || []

    return { metadata, toc, spine, cover_url, book }

}

// A chapter's share of the book is its share of the text. The archive already knows how big each file is.
const section_size = ( book, url = `` ) => {
    const path = decodeURIComponent( url ).replace( /^\//, `` )
    return book?.archive?.zip?.files?.[path]?._data?.uncompressedSize || 1
}

/**
 * Reduces a parsed EPUB to the plain, storable structure the reader navigates with
 * @param {Object} parsed - Result of parse_epub
 * @returns {{ metadata: Object, toc: Array<{ href: string, label: string }>, spine: Array<{ href: string, url: string, size: number }> }}
 */
export const book_index_from = ( { metadata, toc, spine, book } ) => ( {
    metadata: { title: metadata.title, creator: metadata.creator, language: metadata.language },
    toc: toc.map( ( { href, label } ) => ( { href, label } ) ),
    // `url` is the section's path inside the archive; chapter images resolve against it
    spine: spine.map( ( { href, url } ) => ( { href, url, size: section_size( book, url ) } ) )
} )

// Absolute links stay as they are; anything else becomes a path inside the EPUB archive
const EXTERNAL_SRC_RE = /^(?:[a-z][a-z0-9+.-]*:|\/\/)/i
const archive_path = ( src, spine_item ) => {
    if( EXTERNAL_SRC_RE.test( src ) ) return src
    const chapter_url = spine_item.url || `/${ spine_item.href }`
    // Keep the pathname encoded: the archive decodes it, and decoding twice breaks names with "%"
    return new URL( src, `https://epub.invalid${ chapter_url.startsWith( `/` ) ? `` : `/` }${ chapter_url }` ).pathname
}

/**
 * Resolves an image element's src to something an <img> can load
 * @param {Object} book - The epubjs Book instance
 * @param {string} src - Archive path or absolute URL from extract_chapter_content
 * @returns {Promise<string>} Blob or absolute URL; blob URLs live until the book is destroyed
 */
export const resolve_archive_asset = async ( book, src ) => {
    if( EXTERNAL_SRC_RE.test( src ) ) return src
    return book.archive.createUrl( src )
}

const CONTAINER_TAGS = [
    `div`, `section`, `article`, `span`, `main`, `aside`, `header`, `footer`, `figure`, `figcaption`, `nav`, `details`, `summary`,
    `table`, `tbody`, `thead`, `tfoot`, `tr`
]

/**
 * Extracts text content from a single spine item as structured paragraphs/sentences
 * @param {Object} book - The epubjs Book instance
 * @param {Object} spine_item - A spine item from book.spine.spineItems
 * @param {string} book_hash - The book's unique hash
 * @param {number} chapter_index - The chapter index in the spine
 * @returns {Promise<Object>} { elements: [{ type, sentences | items | src, anchors? }] }
 */
export const extract_chapter_content = async ( book, spine_item, book_hash, chapter_index ) => {

    // Load the document for this spine item
    const doc = await book.load( spine_item.href )
    const elements = []

    // Parse the document — it could be a Document or an HTML string
    let body
    if( doc instanceof Document ) {
        body = doc.body || doc.documentElement
    } else if( typeof doc === `string` ) {
        const parser = new DOMParser()
        const { body: parsed_body } = parser.parseFromString( doc, `text/html` )
        body = parsed_body
    } else {
        log.warn( `Unexpected content type for spine item:`, spine_item.href )
        return { elements: [] }
    }

    if( !body ) return { elements: [] }

    let paragraph_index = 0
    let link_targets = []

    // The number of a paragraph is part of its saved translations: never let a picture or an empty node take one
    const to_sentences = ( text, split = split_sentences ) => {
        const sentences = split( text ).map( ( sentence, sentence_index ) => ( {
            id: `${ book_hash }:${ chapter_index }:${ paragraph_index }:${ sentence_index }`,
            text: sentence
        } ) )
        if( sentences.length ) paragraph_index++
        return sentences
    }

    // The table of contents can point at any id. Remember them for the next thing on the page.
    const push_element = element => {
        elements.push( link_targets.length ? { ...element, anchors: link_targets } : element )
        link_targets = []
    }
    const note_targets = ( node, { deep } ) => {
        const nodes = deep ? [ node, ...node.querySelectorAll( `[id], a[name]` ) ] : [ node ]
        link_targets.push( ...nodes.map( target => target.id || target.getAttribute( `name` ) ).filter( Boolean ) )
    }

    // Relative src is resolved against the chapter's own path in the archive. Covers often sit inside an SVG.
    const push_image = node => {
        const src = node.getAttribute( `src` ) || node.getAttribute( `href` ) || node.getAttribute( `xlink:href` )
        if( src ) push_element( { type: `image`, src: archive_path( src, spine_item ), alt: node.getAttribute( `alt` ) || `` } )
    }

    const push_text = ( node, type = `paragraph` ) => {
        const sentences = to_sentences( node.textContent.trim() )
        if( sentences.length ) push_element( { type, sentences } )
    }

    // Walk through child elements
    const walk_nodes = ( parent ) => {

        for( const node of parent.childNodes ) {

            if( node.nodeType === Node.TEXT_NODE ) {
                push_text( node )
                continue
            }

            if( node.nodeType !== Node.ELEMENT_NODE ) continue

            const tag = node.tagName.toLowerCase()

            if( tag === `svg` ) {
                node.querySelectorAll( `image` ).forEach( push_image )
                continue
            }

            // Skip non-content tags — these should never produce translatable text
            if( [ `script`, `style`, `noscript`, `math`, `canvas`, `template` ].includes( tag ) ) continue

            // Containers and tables: go inside, so each part becomes its own paragraph
            if( CONTAINER_TAGS.includes( tag ) ) {
                note_targets( node, { deep: false } )
                walk_nodes( node )
                continue
            }

            note_targets( node, { deep: true } )

            if( tag === `img` ) {
                push_image( node )
                continue
            }

            // A picture inside a paragraph or heading comes before its text
            node.querySelectorAll( `img, svg image` ).forEach( push_image )

            // Headings stay in one piece
            if( /^h[1-6]$/.test( tag ) ) {
                const text = node.textContent.trim()
                if( text ) push_element( { type: `heading`, level: parseInt( tag[1] ), sentences: to_sentences( text, whole => [ whole ] ) } )
                continue
            }

            // Lists: direct children only, querySelectorAll( 'li' ) would flatten nested lists
            if( tag === `ul` || tag === `ol` ) {
                const items = [ ...node.children ].filter( child => child.tagName?.toLowerCase() === `li` ).map( li => {
                    const sentences = to_sentences( li.textContent.trim() )
                    // An empty item has always counted: keep the numbers of the paragraphs after it
                    if( !sentences.length ) paragraph_index++
                    return { sentences }
                } ).filter( item => item.sentences.length > 0 )

                if( items.length > 0 ) push_element( { type: tag === `ol` ? `ordered_list` : `unordered_list`, items } )
                continue
            }

            push_text( node, tag === `blockquote` ? `blockquote` : `paragraph` )

        }

    }

    walk_nodes( body )

    return { elements }

}

/**
 * Generates a hash from an ArrayBuffer (first 8KB for speed)
 * @param {ArrayBuffer} buffer
 * @returns {Promise<string>} Hex hash string
 */
export const hash_buffer = async ( buffer ) => {

    const slice = buffer.slice( 0, HASH_BYTES )
    const hash_buffer = await crypto.subtle.digest( `SHA-256`, slice )
    const hash_array = Array.from( new Uint8Array( hash_buffer ) )
    return hash_array.map( b => b.toString( 16 ).padStart( 2, `0` ) ).join( `` ).slice( 0, 12 )

}
