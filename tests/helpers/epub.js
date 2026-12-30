import JSZip from 'jszip'
import { SEEDED_BOOK_ID } from './app_fixture.js'

const as_html = chapter => Array.isArray( chapter ) ? chapter.map( sentence => `<p>${ sentence }</p>` ).join( `` ) : chapter

/** Sentences of twelve words that occur nowhere else, so a word tells exactly where it stands in the book */
export const numbered_chapters = counts => counts.map( ( count, chapter ) => Array.from( { length: count }, ( _, sentence ) =>
    `${ Array.from( { length: 12 }, ( _, word ) => `word${ chapter }x${ sentence }x${ word }` ).join( ` ` ) }.`
) )

/**
 * Replaces the seeded book with a real EPUB made of these chapters
 * @param {import('@playwright/test').Page} page - A page with a seeded book
 * @param {Array<string|string[]>} chapters - Body HTML, or sentences that each get a paragraph
 * @param {Object} [options]
 * @param {Array<{ href: string, label: string }>} [options.toc]
 * @param {Object} [options.place] - Overrides the saved place; null removes it
 * @param {Object} [options.settings] - Settings to store
 * @param {string} [options.language]
 */
export const seed_epub = async ( page, chapters, { toc = [], place, settings = {}, language = `en` } = {} ) => {

    const zip = new JSZip()
    const items = chapters.map( ( _, index ) => `<item id="c${ index }" href="c${ index }.xhtml" media-type="application/xhtml+xml"/>` ).join( `` )
    zip.file( `mimetype`, `application/epub+zip` )
    zip.file( `META-INF/container.xml`, `<?xml version="1.0"?><container version="1.0" xmlns="urn:oasis:names:tc:opendocument:xmlns:container"><rootfiles><rootfile full-path="book.opf" media-type="application/oebps-package+xml"/></rootfiles></container>` )
    zip.file( `book.opf`, `<?xml version="1.0"?><package version="3.0" unique-identifier="id" xmlns="http://www.idpf.org/2007/opf"><metadata xmlns:dc="http://purl.org/dc/elements/1.1/"><dc:identifier id="id">fixture</dc:identifier><dc:title>Fixture</dc:title><dc:language>${ language }</dc:language></metadata><manifest><item id="nav" href="nav.xhtml" properties="nav" media-type="application/xhtml+xml"/><item id="pic" href="pic.svg" media-type="image/svg+xml"/>${ items }</manifest><spine>${ chapters.map( ( _, index ) => `<itemref idref="c${ index }"/>` ).join( `` ) }</spine></package>` )
    zip.file( `nav.xhtml`, `<?xml version="1.0"?><html xmlns="http://www.w3.org/1999/xhtml" xmlns:epub="http://www.idpf.org/2007/ops"><body><nav epub:type="toc"><ol>${ toc.map( ( { href, label } ) => `<li><a href="${ href }">${ label }</a></li>` ).join( `` ) }</ol></nav></body></html>` )
    zip.file( `pic.svg`, `<svg xmlns="http://www.w3.org/2000/svg" width="600" height="3000"><rect width="600" height="3000" fill="teal"/></svg>` )
    chapters.forEach( ( chapter, index ) => zip.file( `c${ index }.xhtml`, `<?xml version="1.0"?><html xmlns="http://www.w3.org/1999/xhtml" xmlns:xlink="http://www.w3.org/1999/xlink"><head><title>${ index }</title></head><body>${ as_html( chapter ) }</body></html>` ) )
    const bytes = Array.from( await zip.generateAsync( { type: `uint8array` } ) )

    await page.evaluate( async ( { bytes, book_id, place, settings } ) => {
        const { get_book, save_book, save_progress, open_db } = await import( `/src/modules/cache.js` )
        const book = await get_book( book_id )
        await save_book( { ...book, file: new Blob( [ new Uint8Array( bytes ) ], { type: `application/epub+zip` } ) } )
        if( place ) await save_progress( { book_id, last_read_at: new Date().toISOString(), ...place } )
        if( place === null ) ( await open_db() ).transaction( `progress`, `readwrite` ).objectStore( `progress` ).delete( book_id )
        const saved = JSON.parse( localStorage.getItem( `settings-storage` ) )
        Object.assign( saved.state, settings )
        localStorage.setItem( `settings-storage`, JSON.stringify( saved ) )
    }, { bytes, book_id: SEEDED_BOOK_ID, place, settings } )

}
