import { test, expect, open_seeded_reader, SEEDED_BOOK_ID } from './helpers/app_fixture.js'
import { mock_api } from './helpers/api_mock.js'
import { numbered_chapters, seed_epub } from './helpers/epub.js'
import { choose_chapter, language_combobox, settled, words_on_page } from './helpers/reader.js'

const SENTENCE = `[data-sentence-id]`
const same = { translate: text => text }
const notice = page => page.locator( `[data-service-notice]` )
const place = { chapter_index: 0, language: `Spanish`, level: `a2` }
const words_in = sentences => sentences.flatMap( sentence => sentence.replace( `.`, `` ).split( ` ` ) )

// The spending rule: the page you see, and twice as many words after it
const affordable = async ( page, chapters ) => {
    const words = words_in( chapters.flat() )
    const visible = await words_on_page( page )
    const [ first, last ] = [ words.indexOf( visible[0] ), words.indexOf( visible.at( -1 ) ) + visible.length * 2 ]
    return chapters.flat().filter( sentence => words_in( [ sentence ] ).some( word => words.indexOf( word ) >= first && words.indexOf( word ) <= last ) )
}

test.describe( `Translating`, () => {

    test.use( { app_state: `reader`, viewport: { width: 900, height: 800 } } )

    test( `only the page on screen and twice as much after it is translated, also into the next chapter`, async ( { page } ) => {
        const chapters = numbered_chapters( [ 12, 60 ] )
        await seed_epub( page, chapters, { place } )
        const calls = await mock_api( page, same )
        await open_seeded_reader( page )
        await settled( page )

        const expected = await affordable( page, chapters )
        expect( expected.some( sentence => chapters[1].includes( sentence ) ) ).toBe( true )
        await expect.poll( () => new Set( calls.sentences ) ).toEqual( new Set( expected ) )
        expect( calls.sentences ).toHaveLength( expected.length )
        expect( calls.words ).toHaveLength( 0 )
    } )

    test( `sentences of a paragraph travel together, with the paragraph as context`, async ( { page } ) => {
        await seed_epub( page, [ `<p>${ Array.from( { length: 10 }, ( _, index ) => `Part ${ index } ends.` ).join( ` ` ) }</p>` ], { place } )
        const calls = await mock_api( page )
        await open_seeded_reader( page )
        await expect( page.locator( SENTENCE ).last() ).toHaveText( `[TRANSLATED] Part 9 ends.` )
        expect( calls.translate.map( body => body.sentences.length ) ).toEqual( [ 8, 2 ] )
        expect( calls.translate[1].context ).toContain( `Part 0 ends. Part 1 ends.` )
    } )

    test( `the original waits in pale, and is replaced by the translation`, async ( { page } ) => {
        await seed_epub( page, [ [ `One short line.` ] ], { place } )
        const calls = await mock_api( page )
        calls.hold()
        await open_seeded_reader( page )
        await expect( page.locator( SENTENCE ) ).toHaveText( `One short line.` )
        await expect( page.locator( SENTENCE ) ).toHaveAttribute( `data-pale` )
        calls.release()
        await expect( page.locator( SENTENCE ) ).toHaveText( `[TRANSLATED] One short line.` )
        await expect( page.locator( SENTENCE ) ).not.toHaveAttribute( `data-pale` )
    } )

    test( `a page you read before opens without asking again, also offline`, async ( { page, context } ) => {
        await seed_epub( page, [ [ `One short line.` ], [ `Another line.` ] ], { place } )
        const calls = await mock_api( page )
        await open_seeded_reader( page )
        await expect( page.locator( SENTENCE ) ).toHaveText( `[TRANSLATED] One short line.` )
        await expect.poll( () => calls.sentences ).toEqual( [ `One short line.`, `Another line.` ] )

        await page.reload()
        await expect( page.locator( SENTENCE ) ).toHaveText( `[TRANSLATED] One short line.` )
        await context.setOffline( true )
        await expect( notice( page ) ).toContainText( `You are offline.` )
        await choose_chapter( page, `Section 2` )
        await expect( page.locator( SENTENCE ) ).toHaveText( `[TRANSLATED] Another line.` )
        expect( calls.sentences ).toHaveLength( 2 )
        await context.setOffline( false )
        await expect( notice( page ) ).toBeHidden()
    } )

    for( const [ error, status, text ] of [
        [ `limit_reached`, 402, `They start again on 1` ], [ `switched_off`, 403, `switched off` ],
        [ `not_invited`, 401, `Open your invitation link` ], [ `out_of_credit`, 503, `Ask the person who invited you` ]
    ] ) test( `${ error } stops every request, says so once, and Try again goes on`, async ( { page } ) => {
        await seed_epub( page, numbered_chapters( [ 40 ] ), { place } )
        const calls = await mock_api( page, same )
        calls.fail = { error, status }
        await open_seeded_reader( page )
        await expect( notice( page ) ).toContainText( text )
        const asked = calls.translate.length
        expect( asked ).toBeLessThanOrEqual( 5 )

        // Comfortable to read as it is, and nothing keeps knocking on the door
        await expect( page.locator( `[data-pale]` ) ).toHaveCount( 0 )
        await page.keyboard.press( `ArrowRight` )
        await page.waitForTimeout( 1_200 )
        expect( calls.translate ).toHaveLength( asked )

        calls.fail = null
        await page.getByRole( `button`, { name: `Try again` } ).click()
        await expect( notice( page ) ).toBeHidden()
        await expect( page.locator( `[data-translation-word]` ).first() ).toBeVisible()
    } )

    test( `a sentence that failed is tried again by itself, alone`, async ( { page } ) => {
        await seed_epub( page, [ `<p>Good one. Bad one. Fine one.</p>` ], { place } )
        let bad_tries = 0
        const calls = await mock_api( page, { translate: text => text === `Bad one.` && ++bad_tries < 2 ? null : `[TRANSLATED] ${ text }` } )
        await open_seeded_reader( page )
        await expect( page.locator( SENTENCE ).nth( 0 ) ).toHaveText( `[TRANSLATED] Good one.` )
        await expect( page.locator( SENTENCE ).nth( 1 ) ).toHaveText( `Bad one.` )
        await expect( page.locator( SENTENCE ).nth( 1 ) ).toHaveText( `[TRANSLATED] Bad one.`, { timeout: 6_000 } )
        expect( calls.translate.map( body => body.sentences.length ) ).toEqual( [ 3, 1 ] )
    } )

    test( `at most five requests run at once`, async ( { page } ) => {
        await seed_epub( page, numbered_chapters( [ 60 ] ), { place } )
        const calls = await mock_api( page, same )
        calls.hold()
        await open_seeded_reader( page )
        await expect.poll( () => calls.translate.length ).toBe( 5 )
        await page.keyboard.press( `ArrowRight` )
        await page.waitForTimeout( 800 )
        expect( calls.translate ).toHaveLength( 5 )
        calls.release()
        await expect.poll( () => calls.translate.length ).toBeGreaterThan( 5 )
    } )

    test( `another level or language translates this page anew and keeps the old one`, async ( { page } ) => {
        await seed_epub( page, [ [ `One short line.` ] ], { place } )
        const calls = await mock_api( page, { translate: ( text, body ) => `${ body.target_language } ${ body.level }` } )
        await open_seeded_reader( page )
        await expect( page.locator( SENTENCE ) ).toHaveText( `Spanish a2` )

        await page.getByRole( `button`, { name: /^Level:/ } ).click()
        await page.getByRole( `radio`, { name: /Toddler/ } ).click()
        await expect( page.locator( SENTENCE ) ).toHaveText( `Spanish a1` )

        await page.getByRole( `button`, { name: `Settings` } ).click()
        await language_combobox( page ).fill( `French` )
        await page.keyboard.press( `Enter` )
        await page.keyboard.press( `Escape` )
        await expect( page.locator( SENTENCE ) ).toHaveText( `French a1` )

        await page.getByRole( `button`, { name: `Settings` } ).click()
        await language_combobox( page ).fill( `Spanish` )
        await page.keyboard.press( `Enter` )
        await expect( page.locator( SENTENCE ) ).toHaveText( `Spanish a1` )
        expect( calls.translate ).toHaveLength( 3 )
    } )

    test( `"Save this chapter" translates all of it, and nothing of the next`, async ( { page } ) => {
        const chapters = numbered_chapters( [ 70, 40 ] )
        await seed_epub( page, chapters, { place } )
        const calls = await mock_api( page, same )
        await open_seeded_reader( page )
        await settled( page )
        expect( calls.sentences.length ).toBeLessThan( 70 )
        await page.getByRole( `button`, { name: `Settings` } ).click()
        await page.getByRole( `button`, { name: `Save this chapter` } ).click()
        await expect( page.getByRole( `button`, { name: `This chapter is saved` } ) ).toBeDisabled()
        expect( new Set( calls.sentences ) ).toEqual( new Set( chapters[0] ) )
        expect( calls.sentences ).toHaveLength( 70 )

        // Trying another level translates the page, not the whole chapter again
        await page.keyboard.press( `Escape` )
        await page.getByRole( `button`, { name: /^Level:/ } ).click()
        await page.getByRole( `radio`, { name: /Toddler/ } ).click()
        await expect.poll( () => calls.translate.at( -1 ).level ).toBe( `a1` )
        await settled( page )
        expect( calls.translate.filter( body => body.level === `a1` ).flatMap( body => body.sentences ).length ).toBeLessThan( 70 )
    } )

    test( `deleting saved translations refreshes the open page`, async ( { page } ) => {
        await seed_epub( page, [ [ `One short line.` ] ], { place } )
        const calls = await mock_api( page )
        await open_seeded_reader( page )
        await expect( page.locator( SENTENCE ) ).toHaveText( `[TRANSLATED] One short line.` )
        calls.answers.translate = () => `Something else.`
        await page.getByRole( `button`, { name: `Settings` } ).click()
        await page.getByRole( `button`, { name: `Delete saved translations` } ).click()
        const confirm = page.getByRole( `alertdialog` )
        await confirm.getByRole( `checkbox` ).check()
        await confirm.getByRole( `button`, { name: `Delete translations` } ).click()
        await expect( page.locator( SENTENCE ) ).toHaveText( `Something else.` )
    } )

    test( `translations saved before a paragraph was split better move along with their sentence`, async ( { page } ) => {
        await seed_epub( page, [ `<p>“Wait!” She ran. He hid.</p>` ], { place } )
        await page.evaluate( async book_id => {
            const { get_book, save_translation } = await import( `/src/modules/cache.js` )
            const { hash_buffer } = await import( `/src/modules/epub_parser.js` )
            const hash = await hash_buffer( await ( await get_book( book_id ) ).file.arrayBuffer() )
            const save = ( index, original, translated ) => save_translation( { key: `${ hash }:0:0:${ index }:Spanish:a2`, original, translated, language: `Spanish`, level: `a2` } )
            await save( 0, `“Wait!” She ran.`, `Old first.` )
            await save( 1, `He hid.`, `Old second.` )
        }, SEEDED_BOOK_ID )
        const calls = await mock_api( page )
        await open_seeded_reader( page )
        await expect( page.locator( SENTENCE ) ).toHaveText( [ `[TRANSLATED] “Wait!”`, `[TRANSLATED] She ran.`, `Old second.` ] )
        expect( calls.sentences ).toEqual( [ `“Wait!”`, `She ran.` ] )

        await page.reload()
        await expect( page.locator( SENTENCE ).last() ).toHaveText( `Old second.` )
        expect( calls.sentences ).toHaveLength( 2 )
    } )

} )

test.describe( `Turbo Mode`, () => {

    test.use( { app_state: `reader` } )

    test( `looks up the words around the page in the background, so a tap needs no request`, async ( { page } ) => {
        await seed_epub( page, [ [ `The river was wide.`, `He sat down.` ] ], { place, settings: { turbo_mode: true } } )
        const calls = await mock_api( page, same )
        await open_seeded_reader( page )
        await expect.poll( () => calls.words.map( body => body.words ).flat().length ).toBe( 7 )
        await page.locator( SENTENCE ).first().getByText( `river` ).click()
        await expect( page.locator( `[data-word-bubble]` ) ).toContainText( `Source river` )
        expect( calls.words ).toHaveLength( 2 )
        expect( calls.words.map( body => body.original ).sort() ).toEqual( [ `He sat down.`, `The river was wide.` ] )
    } )

} )
