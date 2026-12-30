import {
    test,
    expect,
    SEEDED_BOOK_ID,
    SEEDED_READER_URL
} from './helpers/app_fixture.js'
import { mock_api } from './helpers/api_mock.js'

test.describe( `isolated app fixture`, () => {

    test.describe( `empty state`, () => {
        test.use( { app_state: `empty` } )

        test( `asks for an invitation when nobody is signed in`, async ( { page } ) => {
            await page.goto( `/` )
            await expect( page.getByPlaceholder( `Paste your link or code` ) ).toBeVisible()
        } )
    } )

    test.describe( `authenticated state`, () => {
        test.use( { app_state: `authenticated` } )

        test( `opens the library for someone who is signed in`, async ( { page } ) => {
            await page.goto( `/library` )
            await expect( page.getByRole( `button`, { name: `Settings` } ) ).toBeVisible( { timeout: 15_000 } )
        } )
    } )

    test.describe( `book state`, () => {
        test.use( { app_state: `book` } )

        test( `stores the EPUB file as a real Blob`, async ( { page } ) => {
            const record = await page.evaluate( async book_id => {
                const { get_book } = await import( `/src/modules/cache.js` )
                const book = await get_book( book_id )
                return {
                    id: book.id,
                    is_blob: book.file instanceof Blob,
                    size: book.file.size,
                    type: book.file.type
                }
            }, SEEDED_BOOK_ID )

            expect( record ).toEqual( {
                id: SEEDED_BOOK_ID,
                is_blob: true,
                size: 1_964_592,
                type: `application/epub+zip`
            } )
        } )

        test( `open_db reuses one connection that has the app stores`, async ( { page } ) => {

            // The seed page is still loaded, so the module import needs no navigation
            const result = await page.evaluate( async () => {
                const { open_db } = await import( `/src/modules/cache.js` )
                const first = await open_db()
                const second = await open_db()
                return { same: first === second, stores: [ ...first.objectStoreNames ] }
            } )

            expect( result.same ).toBe( true )
            expect( result.stores ).toEqual( expect.arrayContaining( [ `books`, `translations`, `progress`, `token_usage` ] ) )

        } )

        test( `shows first-open language selection`, async ( { page } ) => {
            await page.goto( SEEDED_READER_URL )
            await expect( page.getByRole( `button`, { name: `Start reading` } ) ).toBeVisible( { timeout: 15_000 } )
        } )
    } )

    test.describe( `reader state`, () => {
        test.use( { app_state: `reader` } )

        test( `opens parsed reader content without first-open selection`, async ( { page } ) => {
            await mock_api( page )
            await page.goto( SEEDED_READER_URL )
            await expect( page.locator( `span[data-sentence-id]` ).first() )
                .toBeVisible( { timeout: 10_000 } )
            await expect( page.getByRole( `button`, { name: `Start reading` } ) ).not.toBeVisible()
        } )
    } )

} )
