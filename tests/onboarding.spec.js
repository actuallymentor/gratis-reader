import { test, expect } from './helpers/app_fixture.js'

const CODE = `abcdefghijklmnopqrstuv`
const READER = { name: `Lea`, is_owner: false, start: null, left: 1 }
const GIFT = { gutenberg_id: 84, title: `Frankenstein`, language: `French`, level: `a2` }

/**
 * Answers /api/join and remembers which codes were tried
 * @param {import('@playwright/test').Page} page
 * @param {{ status?: number, json: Object, wait_for?: Promise }} answer
 */
const mock_join = async ( page, { status = 200, json, wait_for } ) => {
    const codes = []
    await page.route( `**/api/me`, route => status === 200 ? route.fulfill( { json } ) : route.fulfill( { status: 401, json: { error: `not_invited` } } ) )
    await page.route( `**/api/places`, route => route.fulfill( { json: { places: [] } } ) )
    await page.route( `**/api/join`, async route => {
        codes.push( route.request().postDataJSON().code )
        await wait_for
        await route.fulfill( { status, json } )
    } )
    return codes
}

const field = page => page.getByLabel( `Invitation`, { exact: true } )
const open_button = page => page.getByRole( `button`, { name: `Open`, exact: true } )

test.describe( `Onboarding`, () => {

    test( `asks for an invitation and says so to visitors without one`, async ( { page } ) => {
        await page.goto( `/` )
        await expect( field( page ) ).toBeVisible()
        await expect( page.getByText( `Gratis Reader is by invitation.` ) ).toBeVisible()
        await expect( page.getByText( /API key|OpenRouter/i ) ).toHaveCount( 0 )

        // Nothing to open yet
        await expect( open_button( page ) ).toBeDisabled()
        await field( page ).fill( `   ` )
        await expect( open_button( page ) ).toBeDisabled()
    } )

    test( `opens the library with a bare code, and stays signed in after a reload`, async ( { page } ) => {
        const codes = await mock_join( page, { json: READER } )
        await page.goto( `/` )
        await field( page ).fill( `  ${ CODE } ` )
        await open_button( page ).click()

        await expect( page ).toHaveURL( /\/library$/ )
        expect( codes ).toEqual( [ CODE ] )

        await page.goto( `/` )
        await expect( page ).toHaveURL( /\/library$/ )
    } )

    test( `takes the code out of a pasted link, and opens the book someone picked`, async ( { page } ) => {
        const codes = await mock_join( page, { json: { ...READER, start: GIFT } } )
        await page.goto( `/` )
        await field( page ).fill( `https://reader.example/#invite=${ CODE }` )
        await page.keyboard.press( `Enter` )

        await expect( page.getByRole( `button`, { name: `Start reading` } ) ).toBeVisible()
        await expect( page ).toHaveURL( /\/welcome$/ )
        expect( codes ).toEqual( [ CODE ] )
    } )

    test( `shows that it is working`, async ( { page } ) => {
        let answer
        const wait_for = new Promise( resolve => {
            answer = resolve
        } )
        await mock_join( page, { json: READER, wait_for } )
        await page.goto( `/` )
        await field( page ).fill( CODE )
        await open_button( page ).click()

        await expect( page.getByRole( `button`, { name: `Opening…` } ) ).toBeDisabled()
        answer()
        await expect( page ).toHaveURL( /\/library$/ )
    } )

    const refusals = [
        [ `unknown code`, 401, `not_invited`, /We don't know this invitation/ ],
        [ `switched off`, 403, `switched_off`, /This invitation is switched off/ ],
        [ `server trouble`, 500, `server_error`, /Something went wrong on our side/ ]
    ]
    refusals.forEach( ( [ name, status, error, message ] ) => test( `explains a refusal: ${ name }`, async ( { page } ) => {
        await mock_join( page, { status, json: { error } } )
        await page.goto( `/` )
        await field( page ).fill( CODE )
        await open_button( page ).click()

        await expect( page.getByRole( `alert` ) ).toHaveText( message )
        await expect( page ).toHaveURL( url => url.pathname === `/` )

        // Typing again clears the message, and what was typed is still there
        await expect( field( page ) ).toHaveValue( CODE )
        await field( page ).fill( `another` )
        await expect( page.getByRole( `alert` ) ).toHaveCount( 0 )
    } ) )

    test( `says there is no connection instead of blaming the invitation`, async ( { page } ) => {
        await page.route( `**/api/join`, route => route.abort( `connectionrefused` ) )
        await page.goto( `/` )
        await field( page ).fill( CODE )
        await open_button( page ).click()
        await expect( page.getByRole( `alert` ) ).toHaveText( /No connection/ )
    } )

    test( `sends every other page here without an invitation`, async ( { page } ) => {
        for( const path of [ `/library`, `/read/fakeid`, `/welcome`, `/people` ] ) {
            await page.goto( path )
            await page.waitForURL( url => url.pathname === `/` )
            await expect( field( page ) ).toBeVisible()
        }
    } )

    test( `still renders when the stored settings JSON is corrupt`, async ( { page } ) => {
        await page.addInitScript( () => localStorage.setItem( `settings-storage`, `NOT VALID JSON!!!` ) )
        await page.goto( `/` )
        await expect( field( page ) ).toBeVisible()
    } )

    test( `landing artwork can be paused, and the choice survives a reload`, async ( { page } ) => {

        await page.goto( `/` )
        const artwork = page.locator( `svg[data-paused]` )
        const illustrations = page.locator( `main svg[aria-hidden="true"][viewBox]` ).filter( { has: page.locator( `.drift, .sway, .breathe` ) } )
        await expect( illustrations ).toHaveCount( 4 )

        // Every illustration pauses together and the control flips its label
        await page.getByRole( `button`, { name: `Pause animations` } ).click()
        await expect( artwork ).toHaveCount( 4 )
        await expect( page.getByRole( `button`, { name: `Play animations` } ) ).toBeVisible()

        await page.reload()
        await expect( page.getByRole( `button`, { name: `Play animations` } ) ).toBeVisible()
        await expect( artwork ).toHaveCount( 4 )

        // Playing again resumes whatever is on screen: the hero, at least
        await page.getByRole( `button`, { name: `Play animations` } ).click()
        await expect( page.locator( `svg[viewBox="0 0 440 380"]` ) ).not.toHaveAttribute( `data-paused` )

    } )

    test( `opening someone else's link while signed in asks first, and Cancel changes nothing`, async ( { page } ) => {
        const asked = []
        await page.addInitScript( () => localStorage.setItem( `settings-storage`, JSON.stringify( { version: 3, state: { me: { id: 1, name: `Owner`, is_owner: true } } } ) ) )
        await page.route( `**/api/**`, route => {
            if( !route.request().url().endsWith( `/join` ) ) return route.fulfill( { json: { places: [] } } )
            asked.push( route.request().postDataJSON() )
            return route.fulfill( { json: { signed_in_as: `Owner` } } )
        } )
        await page.goto( `/#invite=some-code-for-another-person` )
        const dialog = page.getByRole( `alertdialog`, { name: `Open this invitation?` } )
        await expect( dialog ).toContainText( `You are signed in as Owner.` )
        await dialog.getByRole( `button`, { name: `Cancel` } ).click()
        await expect( page ).toHaveURL( /\/library$/ )
        expect( asked.every( ( { replace } ) => !replace ) ).toBe( true )
    } )

    test( `visitors can try a paragraph: levels, meanings and originals, without asking the server`, async ( { page } ) => {
        const asked = []
        await page.route( `**/api/**`, route => {
            asked.push( route.request().url() )
            return route.fulfill( { status: 401, json: { error: `not_invited` } } )
        } )
        await page.goto( `/` )
        const sample = page.locator( `[data-try-it]` )
        const first = sample.locator( `[data-sentence-id]` ).first()

        await sample.getByText( `lluvia` ).click()
        await expect( page.locator( `[data-word-bubble]` ) ).toContainText( `rain` )
        await page.keyboard.press( `Escape` )
        await expect( page.locator( `[data-word-bubble]` ) ).toBeHidden()

        await sample.getByRole( `button`, { name: `Caveman` } ).click()
        await expect( first ).toHaveText( `Vi mi trabajo listo.` )
        await first.getByText( `trabajo` ).click()
        await page.getByRole( `button`, { name: `Original` } ).click()
        await expect( first ).toContainText( `dreary night of November` )
        await first.click()
        await expect( first ).toHaveText( `Vi mi trabajo listo.` )
        expect( asked.filter( url => /translate|words|explain/.test( url ) ) ).toEqual( [] )
    } )

} )
