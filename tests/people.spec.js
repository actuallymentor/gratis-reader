import { test, expect } from './helpers/app_fixture.js'
import { confirm_in_modal } from './helpers/confirm_modal.js'

const days_ago = days => new Date( Date.now() - days * 24 * 60 * 60 * 1000 ).toISOString()
const person = ( id, name, extra = {} ) => ( { id, name, is_owner: false, is_off: false, joined_at: days_ago( 20 ), last_read_at: null, spent: 0, limit: 3, ...extra } )

const MODELS = [ `openai/gpt-6-luna`, `google/gemini-3.8-flash`, `anthropic/claude-sonnet-5.6` ]

/**
 * Signs the owner in against a small stand-in for the people routes
 * @returns {Promise<Object>} Its state: { people, model, changes, invited, fails }
 */
const open_people = async page => {

    const server = {
        people: [
            person( 1, `You`, { is_owner: true, spent: 0.38, last_read_at: days_ago( 0 ) } ),
            person( 2, `Ana`, { joined_at: null } ),
            person( 3, `Ben`, { spent: 2.71, last_read_at: days_ago( 3 ) } ),
            person( 4, `Lea`, { spent: 0.13, last_read_at: days_ago( 1 ) } )
        ],
        model: MODELS[0],
        changes: [],
        invited: [],
        fails: false
    }

    const actions = {
        give_extra: found => {
            found.limit += 3
        },
        switch_off: found => {
            found.is_off = true
        },
        switch_on: found => {
            found.is_off = false
        },
        new_link: () => ( { code: `new-code-for-ben-0123456789` } )
    }

    const me = { name: `You`, is_owner: true, start: null, left: 1 }
    await page.addInitScript( state => localStorage.setItem( `settings-storage`, JSON.stringify( { state, version: 3 } ) ), { me, last_language: `French`, last_level: `a1` } )
    await page.route( `**/api/me`, route => route.fulfill( { json: me } ) )
    await page.route( `**/api/people`, route => {
        if( server.fails ) return route.abort( `connectionrefused` )
        const { people, model } = server
        if( route.request().method() === `GET` ) return route.fulfill( { json: { people, model, models: MODELS } } )
        const invitation = route.request().postDataJSON()
        server.invited.push( invitation )
        people.push( person( 9, invitation.name, { joined_at: null } ) )
        return route.fulfill( { json: { code: `fresh-code-0123456789abc` } } )
    } )
    await page.route( `**/api/people/change`, route => {
        const { id, action } = route.request().postDataJSON()
        server.changes.push( [ id, action ] )
        return route.fulfill( { json: actions[action]( server.people.find( found => found.id === id ) ) || { ok: true } } )
    } )
    await page.route( `**/api/model`, route => {
        if( server.fails ) return route.abort( `connectionrefused` )
        server.model = route.request().postDataJSON().model
        return route.fulfill( { json: { ok: true } } )
    } )

    await page.goto( `/people` )
    return server

}

const row = ( page, name ) => page.getByRole( `listitem` ).filter( { has: page.getByRole( `heading`, { name, exact: true } ) } )

test.describe( `People`, () => {

    test( `shows the month total, what each person spent and when they last read`, async ( { page } ) => {

        await open_people( page )
        const month = new Date().toLocaleDateString( `en-US`, { month: `long`, timeZone: `UTC` } )
        await expect( page.getByText( `${ month }: $3.22` ) ).toBeVisible()

        await expect( row( page, `Lea` ) ).toContainText( `Read yesterday` )
        await expect( row( page, `Lea` ) ).toContainText( `$0.13 of $3` )
        await expect( row( page, `Ben` ) ).toContainText( `Read 3 days ago` )
        await expect( row( page, `Ana` ) ).toContainText( `Invited, not opened yet` )

        // The owner can't lock themselves out, and extra money is only offered to who nearly ran out
        await expect( row( page, `You` ) ).toContainText( `Read today` )
        await expect( row( page, `You` ).getByRole( `button` ) ).toHaveCount( 0 )
        await expect( page.getByRole( `button`, { name: `Give $3 extra` } ) ).toHaveCount( 1 )

    } )

    test( `gives extra, and switches someone off and on`, async ( { page } ) => {

        const server = await open_people( page )
        await row( page, `Ben` ).getByRole( `button`, { name: `Give $3 extra` } ).click()
        await expect( row( page, `Ben` ) ).toContainText( `$2.71 of $6` )
        await expect( page.getByRole( `button`, { name: `Give $3 extra` } ) ).toHaveCount( 0 )

        await row( page, `Lea` ).getByRole( `button`, { name: `Switch off` } ).click()
        await expect( row( page, `Lea` ) ).toContainText( `Switched off` )
        await row( page, `Lea` ).getByRole( `button`, { name: `Switch on` } ).click()
        await expect( row( page, `Lea` ) ).toContainText( `Read yesterday` )
        expect( server.changes ).toEqual( [ [ 3, `give_extra` ], [ 4, `switch_off` ], [ 4, `switch_on` ] ] )

    } )

    test( `makes a new link only after confirming`, async ( { page } ) => {

        const server = await open_people( page )
        const action = () => row( page, `Ben` ).getByRole( `button`, { name: `New link` } ).click()
        const title = `Make a new link for Ben?`

        await confirm_in_modal( page, { action, title, cancel: true } )
        expect( server.changes ).toEqual( [] )

        await confirm_in_modal( page, { action, title } )
        await expect( page.getByLabel( `Invitation link` ) ).toHaveValue( /\/#invite=new-code-for-ben-0123456789$/ )

    } )

    test( `invites someone with only a name, and copies the link`, async ( { page, context } ) => {

        await context.grantPermissions( [ `clipboard-read`, `clipboard-write` ] )
        const server = await open_people( page )
        await page.getByRole( `button`, { name: `Invite` } ).click()
        await expect( page.getByRole( `button`, { name: `Make link` } ) ).toBeDisabled()
        await page.getByLabel( `Name` ).fill( `Noa` )
        await expect( page.getByRole( `radiogroup` ) ).toHaveCount( 0 )
        await page.getByRole( `button`, { name: `Make link` } ).click()

        await page.getByRole( `button`, { name: `Copy` } ).click()
        await expect( page.getByText( `Link copied` ) ).toBeVisible()
        expect( await page.evaluate( () => navigator.clipboard.readText() ) ).toMatch( /\/#invite=fresh-code-0123456789abc$/ )
        expect( server.invited ).toEqual( [ { name: `Noa` } ] )

        await page.getByRole( `button`, { name: `Close` } ).click()
        await expect( row( page, `Noa` ) ).toContainText( `Invited, not opened yet` )

    } )

    test( `invites someone with a book, language and level`, async ( { page } ) => {

        const server = await open_people( page )
        await page.getByRole( `button`, { name: `Invite` } ).click()
        await page.getByLabel( `Name` ).fill( `Noa` )
        await page.getByLabel( `Book to start with` ).click()
        await page.getByLabel( `Book to start with` ).fill( `frankenstein` )
        await page.getByRole( `option`, { name: /^Frankenstein.*Shelley/ } ).first().click()
        await page.getByLabel( `Language` ).click()
        await page.getByRole( `option`, { name: `Spanish` } ).click()
        await page.getByRole( `radio`, { name: /Primary Schooler/ } ).click()
        await page.getByRole( `button`, { name: `Make link` } ).click()

        await expect( page.getByLabel( `Invitation link` ) ).toBeVisible()
        expect( server.invited[0] ).toMatchObject( { name: `Noa`, start: { gutenberg_id: 84, language: `Spanish`, level: `a2` } } )

    } )

    test( `changes the model for everyone, and goes back when that fails`, async ( { page } ) => {

        const server = await open_people( page )
        const luna = page.getByRole( `radio`, { name: /GPT-6 Luna about \$0\.13/ } )
        const gemini = page.getByRole( `radio`, { name: /Gemini 3\.8 Flash about \$2\.59/ } )
        const sonnet = page.getByRole( `radio`, { name: /Claude Sonnet 5\.6 about \$3\.59/ } )

        await expect( luna ).toBeChecked()
        await gemini.check()
        await expect.poll( () => server.model ).toBe( MODELS[1] )

        server.fails = true
        await sonnet.click()
        await expect( page.getByText( /The model was not changed/ ) ).toBeVisible()
        await expect( gemini ).toBeChecked()

    } )

    test( `offers a retry when the list cannot be loaded`, async ( { page } ) => {

        const server = await open_people( page )
        await expect( row( page, `Lea` ) ).toBeVisible()
        server.fails = true
        await page.reload()
        await expect( page.getByRole( `dialog`, { name: `Couldn't load your people` } ) ).toBeVisible()

        server.fails = false
        await page.getByRole( `button`, { name: `Retry` } ).click()
        await expect( row( page, `Lea` ) ).toBeVisible()

    } )

} )

test.describe( `People for a reader who is not the owner`, () => {

    test.use( { app_state: `authenticated` } )

    test( `is not reachable`, async ( { page } ) => {
        await page.goto( `/people` )
        await expect( page ).toHaveURL( /\/library$/ )
    } )

} )
