/**
 * The one end-to-end journey through the real UI: invitation (at the real server), EPUB upload,
 * first open, next chapter and back. Everything else seeds state instead.
 */
import { test, expect } from './helpers/app_fixture.js'
import { mock_api } from './helpers/api_mock.js'
import { settled } from './helpers/reader.js'

test.use( { app_state: `empty` } )

test( `invitation → upload → first open → next page → library, with no page errors`, async ( { page } ) => {

    // Real UI upload: slow on a loaded machine, see library.spec
    test.slow()

    const errors = []
    page.on( `pageerror`, error => errors.push( error.message ) )

    // The link signs in and disappears from the address bar
    await page.goto( `/#invite=owner-code-for-local-tests` )
    await page.waitForURL( /\/library$/ )
    // The server tests change what the shared stand-in translator answers, so reading is answered here
    await mock_api( page )

    await page.locator( `input[type="file"]` ).setInputFiles( `./tests/fixtures/book.epub` )
    const book = page.getByRole( `heading`, { name: `Smart work beats hard work` } )
    await expect( book ).toBeVisible( { timeout: 60_000 } )
    await page.getByRole( `img`, { name: /Smart work beats hard work/ } ).first().click()

    await page.getByRole( `button`, { name: `Start reading` } ).click()
    await expect( page.locator( `[data-translation-word]` ).first() ).toBeVisible()
    await settled( page )
    const chapter = await page.getByRole( `combobox`, { name: `Chapter` } ).inputValue()
    await page.keyboard.press( `ArrowRight` )
    await expect( async () => {
        const footer = await page.locator( `footer` ).textContent()
        const now = await page.getByRole( `combobox`, { name: `Chapter` } ).inputValue()
        expect( now !== chapter || footer.includes( `Page 2` ) ).toBe( true )
    } ).toPass()

    await page.getByRole( `button`, { name: `Back to library` } ).click()
    await expect( book ).toBeVisible()
    expect( errors ).toEqual( [] )

} )
