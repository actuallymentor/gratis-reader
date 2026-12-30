import { test, expect } from './helpers/app_fixture.js'
import { mock_api } from './helpers/api_mock.js'

// The 1857-book Gutenberg catalogue keeps /library's main thread busy for seconds
// (clicks wait on "stable"); settings never read it, so serve an empty one
const skip_gutenberg_catalogue = page => page.route( `**/gutenberg.json`, route => route.fulfill( { json: [] } ) )

test.describe( `Turbo Mode settings`, () => {

    test.use( { app_state: `authenticated` } )

    test( `requires confirmation, supports cancel and Escape, and persists the choice`, async ( { page } ) => {

        await skip_gutenberg_catalogue( page )
        await mock_api( page )
        await page.goto( `/library`, { waitUntil: `domcontentloaded` } )
        await page.getByRole( `button`, { name: `Settings` } ).click()

        const turbo_switch = page.getByRole( `switch`, { name: `Turbo Mode` } )
        const dialog = page.getByRole( `dialog`, { name: `Turn on Turbo Mode?` } )
        const persisted_turbo_mode = () => page.evaluate( () =>
            JSON.parse( localStorage.getItem( `settings-storage` ) ).state.turbo_mode === true
        )

        await expect( turbo_switch ).not.toBeChecked()
        await turbo_switch.click()
        await expect( dialog ).toBeVisible()
        await expect( dialog ).toContainText( `Most of them you will never tap` )
        await expect( dialog ).toContainText( `monthly translations run out sooner` )
        await expect( dialog.getByRole( `button`, { name: `Cancel` } ) ).toBeFocused()
        expect( await persisted_turbo_mode() ).toBe( false )

        await dialog.getByRole( `button`, { name: `Cancel` } ).click()
        await expect( dialog ).not.toBeVisible()
        await expect( turbo_switch ).not.toBeChecked()
        await expect( turbo_switch ).toBeFocused()

        await turbo_switch.click()
        await page.keyboard.press( `Escape` )
        await expect( dialog ).not.toBeVisible()
        await expect( turbo_switch ).toBeVisible()
        await expect( turbo_switch ).not.toBeChecked()

        await turbo_switch.click()
        await dialog.getByRole( `button`, { name: `Turn on`, exact: true } ).click()
        await expect( dialog ).not.toBeVisible()
        await expect( turbo_switch ).toBeChecked()
        expect( await persisted_turbo_mode() ).toBe( true )

        // On survives a fresh hydration; turning it off needs no confirmation
        await page.reload( { waitUntil: `domcontentloaded` } )
        await page.getByRole( `button`, { name: `Settings` } ).click()
        await expect( turbo_switch ).toBeChecked()
        await turbo_switch.click()
        await expect( turbo_switch ).not.toBeChecked()
        await expect( dialog ).not.toBeVisible()
        expect( await persisted_turbo_mode() ).toBe( false )

        // Off is stored (above), so re-enabling asks for confirmation again
        await turbo_switch.click()
        await expect( dialog ).toBeVisible()

    } )

} )
