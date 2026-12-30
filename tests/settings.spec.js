import { execSync } from 'node:child_process'
import { test, expect, open_seeded_reader, SEEDED_READER_URL } from './helpers/app_fixture.js'
import { mock_api } from './helpers/api_mock.js'
import { confirm_in_modal } from './helpers/confirm_modal.js'

const expected_commit_hash = () => {

    const environment_commit = [
        process.env.CF_PAGES_COMMIT_SHA,
        process.env.GITHUB_SHA,
        process.env.COMMIT_REF,
        process.env.COMMIT_SHA
    ].find( Boolean )

    if( environment_commit ) return environment_commit.slice( 0, 12 )
    return execSync( `git rev-parse --short=12 HEAD`, { encoding: `utf8` } ).trim()

}

// Persisted zustand state, as the next page load will hydrate it
const stored_settings = page => page.evaluate( () => JSON.parse( localStorage.getItem( `settings-storage` ) ) )

const css_var = ( page, name ) => page.evaluate( variable =>
    getComputedStyle( document.documentElement ).getPropertyValue( variable ).trim(), name )

const theme_attribute = page => page.locator( `html` )

const open_settings = async page => {
    await page.getByRole( `button`, { name: `Settings` } ).click()
    const drawer = page.getByRole( `dialog`, { name: `Settings` } )
    await expect( drawer ).toBeVisible()
    return drawer
}

// The 1857-book Gutenberg catalogue keeps /library's main thread busy for seconds
// (clicks wait on "stable"); settings never read it, so serve an empty one
const skip_gutenberg_catalogue = page => page.route( `**/gutenberg.json`, route => route.fulfill( { json: [] } ) )

// IndexedDB record count for one store of the app database
const store_count = ( page, store_name ) => page.evaluate( name => new Promise( resolve => {
    const request = indexedDB.open( `gratis_reader` )
    request.onsuccess = () => {
        const count = request.result.transaction( name, `readonly` ).objectStore( name ).count()
        count.onsuccess = () => resolve( count.result )
        count.onerror = () => resolve( -1 )
    }
    request.onerror = () => resolve( -1 )
} ), store_name )

test.describe( `Settings`, () => {

    test.use( { app_state: `authenticated` } )

    test.beforeEach( async ( { page } ) => {
        await skip_gutenberg_catalogue( page )
        await mock_api( page )
    } )

    test( `settings of someone who used their own key survive the move to invitations, without the key`, async ( { browser, baseURL } ) => {
        const old = { state: { api_key: `sk-or-test-fake-key`, model: `openai/gpt-4o-mini`, font_size: 24, theme: `dark` }, version: 2 }
        const context = await browser.newContext( { baseURL, storageState: { cookies: [], origins: [ { origin: new URL( baseURL ).origin, localStorage: [ { name: `settings-storage`, value: JSON.stringify( old ) } ] } ] } } )
        const page = await context.newPage()
        await skip_gutenberg_catalogue( page )
        await mock_api( page )
        await page.goto( `/library`, { waitUntil: `domcontentloaded` } )
        await open_settings( page )
        await expect( page.locator( `input[type="range"]` ) ).toHaveValue( `24` )
        await expect( theme_attribute( page ) ).toHaveAttribute( `data-theme`, `dark` )
        await expect.poll( async () => ( await stored_settings( page ) ).version ).toBe( 3 )
        expect( JSON.stringify( await stored_settings( page ) ) ).not.toContain( `sk-or-test-fake-key` )
        await context.close()
    } )

    test( `library drawer shows display settings only, closes via Close and Escape`, async ( { page } ) => {

        await page.goto( `/library` )
        const drawer = await open_settings( page )

        await expect( drawer.getByText( `Font size`, { exact: true } ) ).toBeVisible()
        await expect( drawer.getByText( `Theme`, { exact: true } ) ).toBeVisible()

        // Library drawer has no reading-language controls
        await expect( drawer.getByText( `Language you are learning`, { exact: true } ) ).toHaveCount( 0 )

        await drawer.getByRole( `button`, { name: `Close`, exact: true } ).click()
        await expect( drawer ).toBeHidden()

        await open_settings( page )
        await page.keyboard.press( `Escape` )
        await expect( drawer ).toBeHidden()
        await expect( page ).toHaveURL( /\/library$/ )

    } )

    test( `theme buttons set data-theme and visibly change the colours`, async ( { page } ) => {

        await page.goto( `/library` )
        await open_settings( page )

        await page.getByRole( `button`, { name: `Dark` } ).click()
        await expect( theme_attribute( page ) ).toHaveAttribute( `data-theme`, `dark` )
        const dark_bg = await css_var( page, `--bg` )

        // Dark backgrounds have low average RGB
        const body_bg = await page.evaluate( () => getComputedStyle( document.body ).backgroundColor )
        const [ red, green, blue ] = body_bg.match( /\d+/g ).map( Number )
        expect( ( red + green + blue ) / 3 ).toBeLessThan( 100 )

        await page.getByRole( `button`, { name: `Sepia` } ).click()
        await expect( theme_attribute( page ) ).toHaveAttribute( `data-theme`, `sepia` )
        const sepia_bg = await css_var( page, `--bg` )
        const sepia_accent = await css_var( page, `--accent` )

        // Sepia swaps the default cyan accent for a warm one
        expect( sepia_accent ).toBeTruthy()
        expect( sepia_accent ).not.toContain( `7ec0d0` )

        await page.getByRole( `button`, { name: `Light` } ).click()
        await expect( theme_attribute( page ) ).toHaveAttribute( `data-theme`, `light` )
        const light_bg = await css_var( page, `--bg` )

        // Three distinct backgrounds
        expect( new Set( [ dark_bg, sepia_bg, light_bg ] ).size ).toBe( 3 )
        expect( dark_bg ).toBeTruthy()

    } )

    test( `maintenance offers an update and shows the build commit`, async ( { page } ) => {

        await page.goto( `/library` )
        await open_settings( page )

        await expect( page.getByText( `Maintenance`, { exact: true } ) ).toBeVisible()
        await expect( page.getByRole( `button`, { name: `Update the app` } ) ).toBeVisible()
        await expect( page.getByText( `Version: ${ expected_commit_hash() }` ) ).toBeVisible()

    } )

    test( `signing out returns to the welcome page`, async ( { page } ) => {

        await page.goto( `/library` )
        await open_settings( page )

        await confirm_in_modal( page, {
            title: `Sign out on this device?`,
            action: () => page.getByRole( `button`, { name: `Sign out` } ).click()
        } )
        await page.waitForURL( `/`, { timeout: 5000 } )

        await expect( page.getByPlaceholder( `Paste your link or code` ) ).toBeVisible()

    } )

    test.describe( `in the reader`, () => {

        test.use( { app_state: `reader` } )

        test.beforeEach( async ( { page } ) => {
            await mock_api( page )
        } )

        test( `drawer lists every section and closes via Close or Escape without leaving the reader`, async ( { page } ) => {

            await open_seeded_reader( page )
            const drawer = await open_settings( page )

            for( const label of [ `Language you are learning`, `Your level`, `Language of the book`, `Read offline`, `Font size`, `Font family`, `Theme`, `Turbo Mode` ] ) {
                await expect( drawer.getByText( label, { exact: true } ) ).toBeVisible()
            }
            await expect( drawer.getByRole( `button`, { name: `Delete saved translations` } ) ).toBeVisible()
            await expect( drawer.getByRole( `button`, { name: /people/ } ) ).toHaveCount( 0 )

            // Every level from A0 Caveman to C1-C2 Adult
            const levels = drawer.getByRole( `radio` )
            await expect( levels ).toHaveCount( 5 )
            for( const name of [ /Caveman/, /Toddler/, /Primary Schooler/, /Adult/ ] ) {
                await expect( drawer.getByRole( `radio`, { name } ) ).toBeVisible()
            }

            await drawer.getByRole( `button`, { name: `Close`, exact: true } ).click()
            await expect( drawer ).toBeHidden()

            // Escape closes the drawer only
            await open_settings( page )
            await page.keyboard.press( `Escape` )
            await expect( drawer ).toBeHidden()
            await expect( page ).toHaveURL( new RegExp( `${ SEEDED_READER_URL }$` ) )
            await expect( page.locator( `span[data-sentence-id]` ).first() ).toBeVisible()

        } )

        test( `font size applies to reader text and shows its px label`, async ( { page } ) => {

            await open_seeded_reader( page )
            const reader = page.locator( `main > div` ).first()
            const initial_size = await reader.evaluate( main => getComputedStyle( main ).fontSize )

            const drawer = await open_settings( page )
            const slider = page.locator( `input[type="range"]` )
            await slider.fill( `24` )

            await expect( slider ).toHaveValue( `24` )
            await expect( drawer.getByText( `24px`, { exact: true } ) ).toBeVisible()
            await expect( reader ).not.toHaveCSS( `font-size`, initial_size )
            await expect( reader ).toHaveCSS( `font-size`, `24px` )

        } )

        test( `font family applies in the reader without errors`, async ( { page } ) => {

            const errors = []
            page.on( `pageerror`, error => errors.push( error.message ) )

            await open_seeded_reader( page )
            const drawer = await open_settings( page )
            const reader = page.locator( `main > div` ).first()

            for( const font of [ `Georgia`, `Merriweather` ] ) {
                await page.getByLabel( `Font family` ).selectOption( font )
                await expect( reader ).toHaveCSS( `font-family`, new RegExp( font ) )
            }

            // Choices outlive the drawer and the reader keeps working
            await page.keyboard.press( `Escape` )
            await expect( drawer ).toBeHidden()
            await expect( reader ).toHaveCSS( `font-family`, /Merriweather/ )
            await expect( page.locator( `span[data-sentence-id]` ).first() ).toBeVisible()
            expect( errors ).toEqual( [] )

        } )

        test( `deleting saved translations: Cancel keeps them, confirm deletes them`, async ( { page } ) => {

            await open_seeded_reader( page )
            await expect.poll( () => store_count( page, `translations` ), { timeout: 15_000 } ).toBeGreaterThan( 0 )

            const drawer = await open_settings( page )
            const clear_button = drawer.getByRole( `button`, { name: `Delete saved translations` } )

            await confirm_in_modal( page, { title: `Delete all saved translations?`, action: () => clear_button.click(), cancel: true } )
            await expect( drawer ).toBeVisible()
            expect( await store_count( page, `translations` ) ).toBeGreaterThan( 0 )

            await confirm_in_modal( page, { title: `Delete all saved translations?`, action: () => clear_button.click() } )
            await expect( page.getByText( `Saved translations deleted` ) ).toBeVisible()

            // Settings stays usable
            await expect( drawer.getByText( `Font size`, { exact: true } ) ).toBeVisible()

        } )

        test( `theme persists across reader, library, reload and back`, async ( { page } ) => {

            await open_seeded_reader( page )
            const drawer = await open_settings( page )
            await page.getByRole( `button`, { name: `Dark` } ).click()
            await expect( theme_attribute( page ) ).toHaveAttribute( `data-theme`, `dark` )

            await page.keyboard.press( `Escape` )
            await expect( drawer ).toBeHidden()
            await page.getByRole( `button`, { name: `Back to library` } ).click()
            await page.waitForURL( /\/library/ )
            await expect( theme_attribute( page ) ).toHaveAttribute( `data-theme`, `dark` )

            // Fresh hydration from storage
            await page.reload()
            await expect( page.getByRole( `button`, { name: `Settings` } ) ).toBeVisible()
            await expect( theme_attribute( page ) ).toHaveAttribute( `data-theme`, `dark` )

            await open_seeded_reader( page )
            await expect( theme_attribute( page ) ).toHaveAttribute( `data-theme`, `dark` )

        } )

        test( `font size persists after page reload`, async ( { page } ) => {

            await open_seeded_reader( page )
            const drawer = await open_settings( page )
            await page.locator( `input[type="range"]` ).fill( `22` )
            await expect( page.locator( `main > div` ).first() ).toHaveCSS( `font-size`, `22px` )
            await page.keyboard.press( `Escape` )
            await expect( drawer ).toBeHidden()

            await page.reload()
            await expect( page.locator( `span[data-sentence-id]` ).first() ).toBeVisible( { timeout: 10_000 } )
            await expect( page.locator( `main > div` ).first() ).toHaveCSS( `font-size`, `22px` )

            // The slider hydrates too, not just the CSS
            await open_settings( page )
            await expect( page.locator( `input[type="range"]` ) ).toHaveValue( `22` )

        } )

    } )

} )
