import { readFile } from 'node:fs/promises'
import { test, expect, SEEDED_BOOK_ID, SEEDED_BOOK_TITLE, SEEDED_READER_URL } from './helpers/app_fixture.js'
import { confirm_in_modal } from './helpers/confirm_modal.js'

const DEMO_EPUB = `./tests/fixtures/book.epub`

// Parsing the 2 MB EPUB takes ~2 s idle but 40 s+ on a loaded machine; ceilings cost nothing when fast
const UPLOAD_TIMEOUT = 60_000

const book_heading = page => page.getByRole( `heading`, { name: SEEDED_BOOK_TITLE } )

/**
 * Reads every record of an IndexedDB store, straight from the app database.
 * @param {import('@playwright/test').Page} page
 * @param {string} store_name
 * @returns {Promise<Object[]>}
 */
const get_store_records = ( page, store_name ) => page.evaluate( name => new Promise( ( resolve, reject ) => {
    const request = indexedDB.open( `gratis_reader` )
    request.onerror = () => reject( request.error )
    request.onsuccess = () => {
        const records = request.result.transaction( name, `readonly` ).objectStore( name ).getAll()
        records.onsuccess = () => resolve( records.result )
        records.onerror = () => reject( records.error )
    }
} ), store_name )

const store_count = async ( page, store_name ) => ( await get_store_records( page, store_name ) ).length

const file_input = page => page.locator( `input[type="file"]` )
const section = ( page, name ) => page.getByRole( `region`, { name } )
const classics = page => page.getByRole( `heading`, { name: `Classics` } )
// Only classics offer to read or open; the reader's own cards are links
const classic_cards = page => page.getByRole( `article` ).filter( { has: page.getByRole( `button`, { name: /^(Read|Open|Loading…)$/ } ) } )

const remove_book = ( page, title ) => confirm_in_modal( page, {
    title: `Remove “${ title }”?`,
    action: () => page.getByRole( `button`, { name: `Remove` } ).first().click()
} )

/** Puts records straight into the app's database, as an earlier visit would have */
const seed = async ( page, { books = [], places = [], translations = [] } ) => {
    await page.goto( `/library` )
    await page.evaluate( async records => {
        const { save_book, save_progress, save_translation } = await import( `/src/modules/cache.js` )
        const file = new Blob( [ `not opened here` ], { type: `application/epub+zip` } )
        await Promise.all( [
            ...records.books.map( book => save_book( { author: `Someone`, cover_image: null, file, ...book } ) ),
            ...records.places.map( save_progress ),
            ...records.translations.map( save_translation )
        ] )
    }, { books, places, translations } )
    await page.reload()
}

const place = ( book_id, day, extra = {} ) => ( {
    book_id, last_read_at: `2026-12-${ day }T10:00:00.000Z`, chapter_index: 5, percent: 23, language: `Albanian (Gheg, Kosovar)`, level: `a2`, ...extra
} )

const mock_server_places = ( page, places ) => page.route( `**/api/places`, route => route.fulfill( { json: { places } } ) )

test.describe( `Library`, () => {

    test.use( { app_state: `authenticated` } )

    test.beforeEach( async ( { page } ) => {
        await page.route( `**/api/me`, route => route.fulfill( { json: { name: `Test reader`, is_owner: false, start: null, left: 1 } } ) )
        await mock_server_places( page, [] )
    } )

    test.describe( `without books`, () => {

        test( `starts with the classics, and offers to add a book`, async ( { page } ) => {

            const errors = []
            page.on( `pageerror`, error => errors.push( error.message ) )

            await page.goto( `/library` )
            await expect( classics( page ) ).toBeVisible()
            await expect( page.getByText( `Add book` ) ).toBeVisible()
            await expect( classic_cards( page ).first() ).toBeVisible()
            await expect( page.getByRole( `heading`, { name: /Continue reading|Your books/ } ) ).toHaveCount( 0 )

            expect( errors ).toEqual( [] )

        } )

        test( `rejects non-EPUB files and only offers .epub in the picker`, async ( { page } ) => {

            await page.goto( `/library` )
            await expect( file_input( page ) ).toHaveAttribute( `accept`, `.epub` )

            // The accept filter is only a hint: a forced non-EPUB pick must still be refused
            await file_input( page ).setInputFiles( { name: `fake_book.txt`, mimeType: `text/plain`, buffer: Buffer.from( `not an epub` ) } )
            await expect( page.getByText( /only epub files are supported/i ) ).toBeVisible()
            expect( await store_count( page, `books` ) ).toBe( 0 )

        } )

        test( `adds an EPUB with its cover, removes it, and takes the same file again`, async ( { page } ) => {

            test.slow()

            await page.goto( `/library` )
            await file_input( page ).setInputFiles( DEMO_EPUB )
            await expect( book_heading( page ) ).toBeVisible( { timeout: UPLOAD_TIMEOUT } )
            await expect( page.getByText( `Mentor Palokaj` ) ).toBeVisible()

            // Cover comes from the EPUB itself, so the img only exists if extraction worked
            await expect( page.locator( `img[alt="${ SEEDED_BOOK_TITLE }"]` ) ).toHaveAttribute( `src`, /^blob:/ )

            // Persisted, not just held in memory
            await page.reload()
            await expect( book_heading( page ) ).toBeVisible( { timeout: 30_000 } )
            expect( ( await get_store_records( page, `books` ) ).map( book => book.id ) ).toEqual( [ SEEDED_BOOK_ID ] )

            await remove_book( page, SEEDED_BOOK_TITLE )
            await expect( book_heading( page ) ).toHaveCount( 0 )

            // A field that still holds the file would stay silent in a real browser
            await file_input( page ).setInputFiles( DEMO_EPUB )
            await expect( book_heading( page ) ).toBeVisible( { timeout: UPLOAD_TIMEOUT } )
            expect( await file_input( page ).inputValue() ).toBe( `` )

        } )

        test( `takes a file dropped anywhere on the page`, async ( { page } ) => {

            test.slow()

            await page.goto( `/library` )
            await expect( classics( page ) ).toBeVisible()
            const bytes = ( await readFile( DEMO_EPUB ) ).toString( `base64` )
            const dragged = await page.evaluateHandle( async data => {
                const blob = await ( await fetch( `data:application/epub+zip;base64,${ data }` ) ).blob()
                const transfer = new DataTransfer()
                transfer.items.add( new File( [ blob ], `book.epub`, { type: `application/epub+zip` } ) )
                return transfer
            }, bytes )

            const hint = page.getByText( `Drop an EPUB file to add it` )
            await classics( page ).dispatchEvent( `dragenter`, { dataTransfer: dragged } )
            await expect( hint ).toBeVisible()
            await classics( page ).dispatchEvent( `dragleave`, { dataTransfer: dragged } )
            await expect( hint ).toHaveCount( 0 )

            await classics( page ).dispatchEvent( `dragenter`, { dataTransfer: dragged } )
            await classics( page ).dispatchEvent( `drop`, { dataTransfer: dragged } )
            await expect( hint ).toHaveCount( 0 )
            await expect( book_heading( page ) ).toBeVisible( { timeout: UPLOAD_TIMEOUT } )

        } )

        test( `draws a few classics, more on scrolling, and searches all of them`, async ( { page } ) => {

            await page.goto( `/library` )
            await expect( classic_cards( page ) ).toHaveCount( 24 )

            await classic_cards( page ).last().scrollIntoViewIfNeeded()
            await expect.poll( () => classic_cards( page ).count() ).toBeGreaterThan( 24 )

            // The last book of the catalogue is far beyond what is drawn
            const last_title = await page.evaluate( () => fetch( `/gutenberg.json` ).then( response => response.json() ).then( books => books.at( -1 ).title ) )
            await page.getByRole( `searchbox` ).fill( last_title )
            await expect( page.getByRole( `heading`, { name: last_title } ).first() ).toBeVisible()

            await page.getByRole( `searchbox` ).fill( `zzz no such book` )
            await page.getByRole( `button`, { name: `Clear search` } ).click()
            await expect( classic_cards( page ).first() ).toBeVisible()

        } )

        test( `offline banner appears and clears with the network`, async ( { page } ) => {

            await page.goto( `/library` )
            await expect( classics( page ) ).toBeVisible()
            const banner = page.getByText( `Offline · showing your saved library`, { exact: true } )

            await page.context().setOffline( true )
            await expect( banner ).toBeVisible()

            await page.context().setOffline( false )
            await expect( banner ).not.toBeVisible()

        } )

        test( `unknown routes redirect to the library`, async ( { page } ) => {
            await page.goto( `/totally-random-url` )
            await expect( page ).toHaveURL( /\/library\/?$/ )
        } )

        test( `a reader URL for a book that never existed redirects to the library`, async ( { page } ) => {
            await page.goto( `/read/fake-book-12345` )
            await page.waitForURL( /\/library/ )
        } )

    } )

    test.describe( `with books`, () => {

        const books = [
            { id: `book_aaa`, title: `Added first`, added_at: `2026-11-01T00:00:00.000Z` },
            { id: `book_bbb`, title: `Added last`, added_at: `2026-11-03T00:00:00.000Z` },
            { id: `book_ccc`, title: `Read before`, added_at: `2026-11-02T00:00:00.000Z` },
            { id: `book_ddd`, title: `Read now`, added_at: `2026-10-01T00:00:00.000Z` }
        ]
        const places = [
            place( `book_ddd`, 20, { chapter_label: `Chapter 5` } ),
            place( `book_ccc`, 10, { percent: 61.4, language: `Spanish`, level: `a1` } )
        ]

        test( `puts the book being read first, then the others by last read and added`, async ( { page } ) => {

            await seed( page, { books, places } )

            const current = section( page, `Continue reading` )
            await expect( current.getByRole( `heading`, { name: `Read now` } ) ).toBeVisible()
            await expect( current ).toContainText( `Chapter 5 · Albanian · Primary Schooler` )
            await expect( current.getByRole( `progressbar` ) ).toHaveAttribute( `aria-valuenow`, `23` )

            const others = section( page, `Your books` )
            await expect( others.getByRole( `heading`, { level: 3 } ) ).toHaveText( [ `Read before`, `Added last`, `Added first` ] )
            await expect( others ).toContainText( `Spanish · Toddler · 61%` )
            await expect( others.getByText( `Add book` ) ).toBeVisible()
            await expect( page.getByText( `Add book` ) ).toHaveCount( 1 )

            await current.getByRole( `button`, { name: `Continue` } ).click()
            await expect( page ).toHaveURL( /\/read\/book_ddd$/ )

        } )

        test( `a later place from another device wins`, async ( { page } ) => {
            await mock_server_places( page, [ place( `book_ccc`, 25, { percent: 80 } ), place( `book_not_on_this_device`, 28 ) ] )
            await seed( page, { books, places } )
            const current = section( page, `Continue reading` )
            await expect( current.getByRole( `heading`, { name: `Read before` } ) ).toBeVisible()
            await expect( current.getByRole( `progressbar` ) ).toHaveAttribute( `aria-valuenow`, `80` )
        } )

        test( `continues a classic from another device by downloading it, until it is removed here`, async ( { page } ) => {

            await mock_server_places( page, [ place( `book_gutenberg_84`, 28 ) ] )
            await page.goto( `/library` )

            const current = section( page, `Continue reading` )
            await expect( current.getByRole( `heading`, { name: /Frankenstein/ } ) ).toBeVisible()
            await current.getByRole( `button`, { name: `Continue` } ).click()
            await expect( page ).toHaveURL( /\/read\/book_gutenberg_84$/, { timeout: 30_000 } )

            // Removing it must not bring it straight back from the server's copy of the place
            await page.goto( `/library` )
            const [ { title } ] = await get_store_records( page, `books` )
            await remove_book( page, title )
            await expect( current ).toHaveCount( 0 )
            await page.reload()
            await expect( classic_cards( page ).first() ).toBeVisible()
            await expect( current ).toHaveCount( 0 )

        } )

        test( `removing a book deletes its place but keeps its translations`, async ( { page } ) => {
            await seed( page, { books: [ books[3] ], places: [ places[0] ], translations: [ { key: `hash:0:0:0`, original: `Hello`, translated: `Hola` } ] } )
            await remove_book( page, `Read now` )

            await expect( page.getByRole( `heading`, { name: `Continue reading` } ) ).toHaveCount( 0 )
            await expect.poll( () => store_count( page, `books` ) ).toBe( 0 )
            await expect.poll( () => store_count( page, `progress` ) ).toBe( 0 )
            expect( await store_count( page, `translations` ) ).toBe( 1 )
        } )

    } )

    test.describe( `with an uploaded book`, () => {

        test.use( { app_state: `book` } )

        test( `opens it from its card`, async ( { page } ) => {
            await page.goto( `/library` )
            await book_heading( page ).click()
            await expect( page ).toHaveURL( new RegExp( `${ SEEDED_READER_URL }$` ) )
        } )

        test( `adding the same book again shows progress and replaces it`, async ( { page } ) => {

            test.slow()

            await page.goto( `/library` )
            await expect( book_heading( page ) ).toBeVisible( { timeout: 10_000 } )
            const [ seeded ] = await get_store_records( page, `books` )

            const working = page.getByText( `Adding…` )
            await Promise.all( [ working.waitFor(), file_input( page ).setInputFiles( DEMO_EPUB ) ] )
            await expect( working ).toHaveCount( 0, { timeout: UPLOAD_TIMEOUT } )

            await expect.poll( async () => ( await get_store_records( page, `books` ) )[0]?.added_at ).not.toBe( seeded.added_at )
            expect( await store_count( page, `books` ) ).toBe( 1 )
            await expect( book_heading( page ) ).toHaveCount( 1 )

        } )

    } )

} )
