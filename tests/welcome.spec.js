import { test, expect } from './helpers/app_fixture.js'

const GIFT = { gutenberg_id: 84, title: `Frankenstein`, language: `Albanian (Gheg, Kosovar)`, level: `a2` }
const BOOK_ID = `book_gutenberg_84`

const sign_in = async ( page, { start = GIFT, places = [] } = {} ) => {
    const me = { name: `Lea`, is_owner: false, start, left: 1 }
    await page.addInitScript( state => {
        if( !localStorage.getItem( `settings-storage` ) ) localStorage.setItem( `settings-storage`, JSON.stringify( { state, version: 3 } ) )
    }, { me } )
    await page.route( `**/api/me`, route => route.fulfill( { json: me } ) )
    await page.route( `**/api/places`, route => route.fulfill( { json: route.request().method() === `GET` ? { places } : { ok: true } } ) )
}

const saved_state = page => page.evaluate( async book_id => {
    const { get_progress, get_book } = await import( `/src/modules/cache.js` )
    const { state } = JSON.parse( localStorage.getItem( `settings-storage` ) )
    return { place: await get_progress( book_id ), has_book: !!await get_book( book_id ), language: state.last_language, level: state.last_level }
}, BOOK_ID )

const start_button = page => page.getByRole( `button`, { name: `Start reading` } )

test.describe( `Welcome`, () => {

    test( `shows the picked book and opens it in the picked language and level`, async ( { page } ) => {

        await sign_in( page )
        await page.goto( `/welcome` )

        await expect( page.getByText( `Lea, someone picked a book for you` ) ).toBeVisible()
        await expect( page.getByRole( `heading`, { name: `Frankenstein` } ) ).toBeVisible()
        await expect( page.getByText( `Mary Wollstonecraft Shelley` ) ).toBeVisible()
        await expect( page.getByText( `In Albanian (Gheg, Kosovar), at Primary Schooler level` ) ).toBeVisible()

        await start_button( page ).click()
        await expect( page ).toHaveURL( new RegExp( `/read/${ BOOK_ID }$` ), { timeout: 30_000 } )

        const saved = await saved_state( page )
        expect( saved ).toMatchObject( { has_book: true, language: GIFT.language, level: `a2` } )
        expect( saved.place ).toMatchObject( { language: GIFT.language, level: `a2` } )

    } )

    test( `keeps the page and offers another try when the book cannot be downloaded`, async ( { page } ) => {
        await sign_in( page )
        await page.route( `**/gutenberg_epubs/84.epub`, route => route.abort() )
        await page.goto( `/welcome` )
        await start_button( page ).click()

        await expect( page.getByText( `Could not load this book` ) ).toBeVisible()
        await expect( start_button( page ) ).toBeEnabled()
    } )

    test( `a second device keeps the place the reader already reached`, async ( { page } ) => {
        const place = { book_id: BOOK_ID, last_read_at: `2026-12-01T10:00:00.000Z`, chapter_index: 7, percent: 40, language: `French`, level: `a1` }
        await sign_in( page, { places: [ place ] } )
        // Stop before the reader opens, so only this page can have written a place
        await page.route( `**/gutenberg_epubs/84.epub`, route => route.abort() )
        await page.goto( `/welcome` )
        await start_button( page ).click()

        await expect( page.getByText( `Could not load this book` ) ).toBeVisible()
        expect( ( await saved_state( page ) ).place ).toMatchObject( { chapter_index: 7, language: `French`, level: `a1` } )
    } )

    test( `goes to the library when nobody picked a book`, async ( { page } ) => {
        await sign_in( page, { start: null } )
        await page.goto( `/welcome` )
        await expect( page ).toHaveURL( /\/library$/ )
    } )

} )
