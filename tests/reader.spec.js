import { test, expect, open_seeded_reader, SEEDED_BOOK_ID, SEEDED_READER_URL } from './helpers/app_fixture.js'
import { mock_api } from './helpers/api_mock.js'
import { numbered_chapters, seed_epub } from './helpers/epub.js'
import { chapter_combobox, choose_chapter, language_combobox, page_numbers, settled, words_on_page } from './helpers/reader.js'

const SENTENCE = `[data-sentence-id]`
const PHONE = { viewport: { width: 390, height: 740 }, hasTouch: true, isMobile: true }
const next = page => page.getByRole( `button`, { name: `Next page` } )
const previous = page => page.getByRole( `button`, { name: `Previous page` } )
const page_is = ( page, number ) => expect.poll( async () => ( await page_numbers( page ) )[0] ).toBe( number )

// The same text in both languages keeps every word findable
const same = { translate: text => text }

const swipe = async ( page, direction ) => {
    const session = await page.context().newCDPSession( page )
    const { width, height } = page.viewportSize()
    const from = direction > 0 ? width * 0.85 : width * 0.15
    const touch = ( type, x ) => session.send( `Input.dispatchTouchEvent`, { type, touchPoints: type === `touchEnd` ? [] : [ { x, y: height / 2 } ] } )
    await touch( `touchStart`, from )
    for( let step = 1; step <= 8; step++ ) await touch( `touchMove`, from - direction * width * 0.08 * step )
    await touch( `touchEnd` )
}

test.describe( `Pages`, () => {

    test.use( { app_state: `reader` } )

    test( `every word appears on exactly one page, in order, and pages never scroll down`, async ( { page } ) => {
        const chapters = numbered_chapters( [ 40 ] )
        await seed_epub( page, chapters )
        await mock_api( page, same )
        await open_seeded_reader( page )
        await settled( page )

        const [ , pages ] = await page_numbers( page )
        expect( pages ).toBeGreaterThan( 2 )
        const seen = []
        for( let number = 1; number <= pages; number++ ) {
            await page_is( page, number )
            await settled( page )
            seen.push( ...await words_on_page( page ) )
            if( number < pages ) await next( page ).click()
        }
        expect( seen ).toEqual( chapters[0].flatMap( sentence => sentence.replace( `.`, `` ).split( ` ` ) ) )
        expect( await page.evaluate( () => [ document.documentElement.scrollHeight - innerHeight, document.querySelector( `main` ).scrollTop ] ) ).toEqual( [ 0, 0 ] )
    } )

    test( `buttons, keys and the wheel turn pages; past the last page comes the next chapter`, async ( { page } ) => {
        await seed_epub( page, numbered_chapters( [ 24, 24 ] ) )
        await mock_api( page, same )
        await open_seeded_reader( page )
        await settled( page )
        await expect( previous( page ) ).toBeDisabled()

        await page.keyboard.press( `ArrowRight` )
        await page_is( page, 2 )
        await page.keyboard.press( `PageUp` )
        await page_is( page, 1 )
        await page.keyboard.press( `Space` )
        await page_is( page, 2 )
        await settled( page )
        await page.mouse.move( 600, 400 )
        await page.mouse.wheel( 0, -120 )
        await page_is( page, 1 )

        // One key press each, also while the page is still moving
        const [ , pages ] = await page_numbers( page )
        for( let turn = 1; turn < pages; turn++ ) await page.keyboard.press( `ArrowRight` )
        await page_is( page, pages )
        await settled( page )

        await next( page ).click()
        await expect( page.locator( SENTENCE ).first() ).toContainText( `word1x0x0` )
        await page_is( page, 1 )

        // Back over the edge lands on the last page of the previous chapter
        await previous( page ).click()
        await expect( page.locator( SENTENCE ).first() ).toContainText( `word0x0x0` )
        await expect.poll( () => words_on_page( page ) ).toContain( `word0x23x11` )
    } )

    test( `the page you read stays put while translations of another length arrive`, async ( { page } ) => {
        const [ sentences ] = numbered_chapters( [ 40 ] )
        await seed_epub( page, [ sentences ], { place: { chapter_index: 0, language: `Spanish`, level: `a2` } } )
        const calls = await mock_api( page, { translate: text => `${ text } ${ text } ${ text }` } )
        await open_seeded_reader( page )
        await settled( page )
        await next( page ).click()
        await page_is( page, 2 )
        await settled( page )
        const [ first ] = await words_on_page( page )

        // A narrower window moves every word to another page
        await page.setViewportSize( { width: 500, height: 500 } )
        await settled( page )
        expect( await words_on_page( page ) ).toContain( first )
        expect( ( await page_numbers( page ) )[0] ).toBeGreaterThan( 2 )
        expect( calls.sentences.length ).toBeGreaterThan( 0 )
        await page.setViewportSize( { width: 1100, height: 900 } )
        await settled( page )
        expect( await words_on_page( page ) ).toContain( first )
    } )

    test( `the book opens at the same sentence again`, async ( { page } ) => {
        await seed_epub( page, numbered_chapters( [ 12, 40 ] ) )
        const calls = await mock_api( page, same )
        await open_seeded_reader( page )
        await choose_chapter( page, `Section 2` )
        await expect( page.locator( SENTENCE ).first() ).toContainText( `word1x0x0` )
        await settled( page )
        await next( page ).click()
        await page_is( page, 2 )
        await settled( page )
        const [ first ] = await words_on_page( page )

        await page.reload()
        await expect.poll( () => words_on_page( page ).then( words => words[0] ) ).toBe( first )

        // The server heard about it too, so another device can continue here
        await expect.poll( () => calls.saved_places.at( -1 ) ).toMatchObject( { book_id: SEEDED_BOOK_ID, chapter_index: 1, language: `Spanish` } )
        expect( calls.saved_places.at( -1 ).percent ).toBeGreaterThan( 20 )
    } )

    test( `a newer place from another device wins`, async ( { page } ) => {
        await seed_epub( page, numbered_chapters( [ 12, 40 ] ), { place: { chapter_index: 0, last_read_at: `2026-01-01T00:00:00.000Z` } } )
        await mock_api( page, { ...same, places: [ { book_id: SEEDED_BOOK_ID, chapter_index: 1, language: `French`, level: `c1-c2`, percent: 50, last_read_at: `2026-02-02T00:00:00.000Z` } ] } )
        await open_seeded_reader( page )
        await expect( page.locator( SENTENCE ).first() ).toContainText( `word1x0x0` )
        await expect( page.getByRole( `button`, { name: `Level: C1-C2 Adult` } ) ).toBeVisible()
    } )

    test( `opening a book without reading on leaves a newer place elsewhere alone`, async ( { page } ) => {
        await seed_epub( page, numbered_chapters( [ 40 ] ), { place: { chapter_index: 0, language: `Spanish`, level: `a2`, percent: 5 } } )
        const calls = await mock_api( page, { ...same, places: [ { book_id: SEEDED_BOOK_ID, chapter_index: 0, percent: 5, last_read_at: `2999-01-01T00:00:00.000Z` } ] } )
        await open_seeded_reader( page )
        await settled( page )
        await page.waitForTimeout( 4_500 )
        expect( calls.saved_places ).toEqual( [] )
        await next( page ).click()
        await expect.poll( () => calls.saved_places.length, { timeout: 8_000 } ).toBeGreaterThan( 0 )
        expect( calls.saved_places[0] ).not.toHaveProperty( `chapter_label` )
    } )

    test( `coming back to an open book continues where another device got`, async ( { page } ) => {
        await seed_epub( page, numbered_chapters( [ 12, 40 ] ), { place: { chapter_index: 0, language: `Spanish`, level: `a2` } } )
        const calls = await mock_api( page, same )
        await open_seeded_reader( page )
        await settled( page )
        calls.places = [ { book_id: SEEDED_BOOK_ID, chapter_index: 1, percent: 50, language: `Spanish`, level: `a2`, last_read_at: `2999-01-01T00:00:00.000Z` } ]
        await page.evaluate( () => document.dispatchEvent( new Event( `visibilitychange` ) ) )
        await expect( page.locator( SENTENCE ).first() ).toContainText( `word1x0x0` )
    } )

    test( `a slow answer about places still wins from an older place on this device`, async ( { page } ) => {
        test.slow()
        await seed_epub( page, numbered_chapters( [ 40, 40 ] ), { place: { chapter_index: 0, language: `Spanish`, level: `a2`, last_read_at: `2026-01-01T00:00:00.000Z`, reader: 7 } } )
        const calls = await mock_api( page, same )
        const place = { book_id: SEEDED_BOOK_ID, chapter_index: 1, percent: 60, language: `Spanish`, level: `a2`, last_read_at: `2026-02-02T00:00:00.000Z` }
        let slow = true
        await page.route( `**/api/places`, async route => {
            if( route.request().method() !== `GET` ) return route.fallback()
            if( slow ) await new Promise( resolve => setTimeout( resolve, 7_000 ) )
            slow = false
            await route.fulfill( { json: { places: [ place ] } } ).catch( () => {} )
        } )
        await open_seeded_reader( page )
        await next( page ).click()
        await expect( page.locator( SENTENCE ).first() ).toContainText( `word1x0x0`, { timeout: 12_000 } )
        expect( calls.saved_places.filter( ( { chapter_index } ) => chapter_index === 0 ) ).toEqual( [] )
    } )

    test( `what you read without internet counts, whatever another device read before it`, async ( { page } ) => {
        await seed_epub( page, numbered_chapters( [ 40, 40 ] ), { place: { chapter_index: 0, language: `Spanish`, level: `a2`, last_read_at: `2026-01-01T00:00:00.000Z`, reader: 7 } } )
        const calls = await mock_api( page, { ...same, places: [ { book_id: SEEDED_BOOK_ID, chapter_index: 1, percent: 60, language: `Spanish`, level: `a2`, last_read_at: `2026-02-02T00:00:00.000Z` } ] } )
        await page.addInitScript( () => Object.defineProperty( navigator, `onLine`, { get: () => !!window.__landed } ) )
        await open_seeded_reader( page )
        await next( page ).click()
        await page_is( page, 2 )
        await settled( page )
        await page.evaluate( () => {
            window.__landed = true
            window.dispatchEvent( new Event( `online` ) )
        } )
        await expect.poll( () => calls.saved_places.at( -1 )?.chapter_index, { timeout: 8_000 } ).toBe( 0 )
        await expect( page.locator( SENTENCE ).first() ).toContainText( `word0x0x0` )
        await page_is( page, 2 )
    } )

    test( `a file that is no book says so instead of loading forever`, async ( { page } ) => {
        await mock_api( page )
        await page.evaluate( async book_id => {
            const { get_book, save_book } = await import( `/src/modules/cache.js` )
            await save_book( { ...await get_book( book_id ), file: new Blob( [ `not a book` ] ) } )
        }, SEEDED_BOOK_ID )
        await page.goto( SEEDED_READER_URL )
        await expect( page.getByText( `This book could not be opened` ) ).toBeVisible( { timeout: 15_000 } )
    } )

    test( `a place read by someone else on this device is never sent under your name`, async ( { page } ) => {
        await seed_epub( page, numbered_chapters( [ 40 ] ), { place: { chapter_index: 0, language: `Spanish`, level: `a2`, reader: 3 } } )
        const calls = await mock_api( page, same )
        await open_seeded_reader( page )
        await page.waitForTimeout( 4_800 )
        expect( calls.saved_places ).toEqual( [] )
    } )

    test( `turning back from a short chapter lands on the last page of a long one`, async ( { page } ) => {
        await seed_epub( page, numbered_chapters( [ 60, 2 ] ) )
        await mock_api( page, same )
        await open_seeded_reader( page )
        await choose_chapter( page, `Section 2` )
        await expect( page.locator( SENTENCE ).first() ).toContainText( `word1x0x0` )
        await settled( page )
        await previous( page ).click()
        await expect.poll( () => words_on_page( page ) ).toContain( `word0x59x11` )
    } )

    test( `the chapter list has every chapter, also several in one file, and search keys stay in the search`, async ( { page } ) => {
        const paragraphs = part => Array.from( { length: 14 }, ( _, index ) => `<p>${ part } paragraph ${ index } with some more words in it to fill the line.</p>` ).join( `` )
        await seed_epub( page, [ `<h2 id="one">One</h2>${ paragraphs( `First` ) }<div id="two"><h2>Two</h2>${ paragraphs( `Second` ) }</div>`, `<h2>Three</h2>${ paragraphs( `Third` ) }` ], {
            toc: [ { href: `c0.xhtml#one`, label: `Chapter One` }, { href: `c0.xhtml#two`, label: `Chapter Two` }, { href: `c1.xhtml`, label: `Chapter Three` } ]
        } )
        await mock_api( page, same )
        await open_seeded_reader( page )
        await expect( chapter_combobox( page ) ).toHaveValue( `Chapter One` )

        await choose_chapter( page, `Chapter Two` )
        await expect( chapter_combobox( page ) ).toHaveValue( `Chapter Two` )
        await expect.poll( () => words_on_page( page ) ).toContain( `Two` )

        const before = await page_numbers( page )
        await chapter_combobox( page ).click()
        await page.keyboard.press( `ArrowLeft` )
        await page.keyboard.press( `ArrowRight` )
        await page.keyboard.press( `Escape` )
        expect( await page_numbers( page ) ).toEqual( before )

        await choose_chapter( page, `Chapter Three` )
        await expect( page.locator( SENTENCE ).first() ).toContainText( `Three` )
    } )

    test( `Escape closes what is open and never leaves the book`, async ( { page } ) => {
        await mock_api( page )
        await open_seeded_reader( page )
        await page.getByRole( `button`, { name: /^Level:/ } ).click()
        await page.keyboard.press( `Escape` )
        await expect( page.locator( `[data-level-menu]` ) ).toBeHidden()
        await page.keyboard.press( `Escape` )
        await expect( page ).toHaveURL( new RegExp( `${ SEEDED_READER_URL }$` ) )
        await page.getByRole( `button`, { name: `Back to library` } ).click()
        await expect( page ).toHaveURL( /\/library$/ )
    } )

    test( `pictures fit on a page, also from inside an SVG or a paragraph`, async ( { page } ) => {
        await seed_epub( page, [ `<p>Before.</p><p><img src="pic.svg"/>Beside the picture.</p><svg xmlns="http://www.w3.org/2000/svg"><image xlink:href="pic.svg"/></svg><p>After.</p>` ] )
        await mock_api( page, same )
        await open_seeded_reader( page )
        await expect( page.locator( `main img` ) ).toHaveCount( 2 )
        await expect.poll( () => page.locator( `main img` ).evaluateAll( images => images.every( image => image.complete && image.offsetHeight > 100 && image.offsetHeight < innerHeight - 90 ) ) ).toBe( true )
        await expect( page.locator( SENTENCE ) ).toHaveText( [ `Before.`, `Beside the picture.`, `After.` ] )
    } )

} )

test.describe( `Swiping`, () => {

    test.use( { app_state: `reader`, ...PHONE } )

    test( `a swipe turns one page; at the edges it opens the next or previous chapter`, async ( { page } ) => {
        await seed_epub( page, numbered_chapters( [ 8, 8 ] ) )
        await mock_api( page, same )
        await open_seeded_reader( page )
        await settled( page )
        const [ , pages ] = await page_numbers( page )
        expect( pages ).toBeGreaterThan( 1 )

        for( let number = 2; number <= pages; number++ ) {
            await swipe( page, 1 )
            await page_is( page, number )
            await settled( page )
        }
        await swipe( page, 1 )
        await expect( page.locator( SENTENCE ).first() ).toContainText( `word1x0x0` )
        await settled( page )
        await page_is( page, 1 )
        await swipe( page, -1 )
        await expect( page.locator( SENTENCE ).first() ).toContainText( `word0x0x0` )
        await expect.poll( () => words_on_page( page ) ).toContain( `word0x7x11` )
    } )

} )

test.describe( `First opening`, () => {

    test.use( { app_state: `book` } )

    test( `asks for language and level, starts where the text starts, and remembers both for this book`, async ( { page } ) => {
        await seed_epub( page, [ `<svg xmlns="http://www.w3.org/2000/svg"><image xlink:href="pic.svg"/></svg>`, `<p>The story begins.</p>` ], { place: null } )
        const calls = await mock_api( page )
        await page.goto( SEEDED_READER_URL )
        const start = page.getByRole( `button`, { name: `Start reading` } )
        await expect( start ).toBeVisible()
        await expect( page.getByText( `Tap a word for its meaning. Hold a sentence to see the original.` ) ).toBeVisible()
        expect( calls.sentences ).toEqual( [] )

        // Learning English from an English book makes no sense
        await language_combobox( page ).fill( `English` )
        await page.keyboard.press( `Enter` )
        await expect( page.getByRole( `alert` ) ).toContainText( `already in English` )

        await language_combobox( page ).fill( `Dutch` )
        await page.keyboard.press( `Enter` )
        await page.getByRole( `radio`, { name: /Caveman/ } ).click()
        await start.click()

        await expect( page.locator( SENTENCE ) ).toHaveText( [ `[TRANSLATED] The story begins.` ] )
        expect( calls.translate[0] ).toMatchObject( { target_language: `Dutch`, level: `a0`, source_language: `en`, context: `The story begins.` } )

        // Another book may use another language; this one keeps its own
        await page.evaluate( () => {
            const saved = JSON.parse( localStorage.getItem( `settings-storage` ) )
            Object.assign( saved.state, { last_language: `French`, last_level: `a2` } )
            localStorage.setItem( `settings-storage`, JSON.stringify( saved ) )
        } )
        await page.reload()
        await expect( page.getByRole( `button`, { name: `Level: A0 Caveman` } ) ).toBeVisible()
        await expect( page.locator( SENTENCE ) ).toHaveText( [ `[TRANSLATED] The story begins.` ] )
        expect( new Set( calls.translate.map( body => body.target_language ) ) ).toEqual( new Set( [ `Dutch` ] ) )
    } )

} )
