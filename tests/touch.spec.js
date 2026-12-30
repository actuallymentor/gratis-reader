import { test, expect, open_seeded_reader } from './helpers/app_fixture.js'
import { mock_api } from './helpers/api_mock.js'
import { seed_epub } from './helpers/epub.js'
import { confirm_in_modal } from './helpers/confirm_modal.js'
import { hold, settled, word_on_page } from './helpers/reader.js'

const PHONE = { viewport: { width: 390, height: 740 }, hasTouch: true, isMobile: true }
const TEXT = [ `<p>The river was wide. He sat on the bank.</p><p>Nobody came that day.</p>` ]
const bubble = page => page.locator( `[data-word-bubble]` )
const sentence = ( page, index ) => page.locator( `[data-sentence-id]` ).nth( index )

const open_text = async ( page, answers ) => {
    await seed_epub( page, TEXT, { place: { chapter_index: 0, language: `Spanish`, level: `a2` } } )
    const calls = await mock_api( page, answers )
    await open_seeded_reader( page )
    await expect( page.locator( `[data-translation-word]` ).first() ).toBeVisible()
    await settled( page )
    return calls
}

test.describe( `Touching the text on a phone`, () => {

    test.use( { app_state: `reader`, ...PHONE } )

    test( `tap a word for its meaning; the rest of the sentence is ready for the next tap`, async ( { page } ) => {
        const calls = await open_text( page )
        await sentence( page, 1 ).getByText( `bank` ).tap()
        await expect( bubble( page ) ).toContainText( `Source bank` )
        expect( calls.words[0] ).toMatchObject( { words: [ `bank` ], original: `He sat on the bank.`, sentence: `[TRANSLATED] He sat on the bank.` } )
        await expect.poll( () => calls.words.length ).toBe( 2 )

        // The bubble stays on the screen, with all three buttons on one line
        const box = await bubble( page ).boundingBox()
        expect( box.x ).toBeGreaterThanOrEqual( 0 )
        expect( box.x + box.width ).toBeLessThanOrEqual( 390 )
        const tops = await bubble( page ).getByRole( `button` ).evaluateAll( buttons => buttons.map( button => button.offsetTop ) )
        expect( tops ).toHaveLength( 3 )
        expect( new Set( tops ).size ).toBe( 1 )

        await sentence( page, 1 ).getByText( `sat` ).tap()
        await expect( bubble( page ) ).toContainText( `Source sat` )
        expect( calls.words ).toHaveLength( 2 )

        // Elsewhere closes it, and does not turn the page
        await page.touchscreen.tap( 380, 600 )
        await expect( bubble( page ) ).toBeHidden()
        await expect( page.locator( `footer` ) ).toContainText( `Page 1 of 1` )
    } )

    test( `hold for the original, tap to go back, hold the original for an explanation`, async ( { page } ) => {
        const calls = await open_text( page )
        await hold( page, sentence( page, 1 ).getByText( `bank` ) )
        await expect( sentence( page, 1 ) ).toHaveText( `He sat on the bank.` )
        await expect( sentence( page, 0 ) ).toHaveText( `[TRANSLATED] The river was wide.` )
        await expect( bubble( page ) ).toBeHidden()
        expect( calls.words ).toHaveLength( 0 )

        await sentence( page, 1 ).tap()
        await expect( sentence( page, 1 ) ).toHaveText( `[TRANSLATED] He sat on the bank.` )

        await hold( page, sentence( page, 1 ) )
        await hold( page, sentence( page, 1 ) )
        const dialog = page.getByRole( `dialog`, { name: `Explanation` } )
        await expect( dialog ).toContainText( `Explained.` )
        expect( calls.explain ).toHaveLength( 1 )
        expect( calls.explain[0] ).toMatchObject( { original: `He sat on the bank.`, translated: `[TRANSLATED] He sat on the bank.`, level: `a2` } )
    } )

    test( `the Original button does the same without holding`, async ( { page } ) => {
        await open_text( page )
        await sentence( page, 2 ).getByText( `Nobody` ).tap()
        await bubble( page ).getByRole( `button`, { name: `Original` } ).tap()
        await expect( sentence( page, 2 ) ).toHaveText( `Nobody came that day.` )
        await expect( bubble( page ) ).toBeHidden()
    } )

    test( `Easier rewrites one sentence a level lower, My level brings it back, and a reload keeps it`, async ( { page } ) => {
        const calls = await open_text( page, { translate: ( text, { level } ) => `${ level } ${ text }` } )
        await sentence( page, 0 ).getByText( `river` ).tap()
        await bubble( page ).getByRole( `button`, { name: `Easier` } ).tap()
        await expect( sentence( page, 0 ) ).toHaveText( `a1 The river was wide.` )
        await expect( sentence( page, 1 ) ).toHaveText( `a2 He sat on the bank.` )
        expect( calls.translate.at( -1 ) ).toMatchObject( { sentences: [ `The river was wide.` ], level: `a1`, fresh: false } )

        await page.reload()
        await expect( sentence( page, 0 ) ).toHaveText( `a1 The river was wide.` )
        await sentence( page, 0 ).getByText( `river` ).tap()
        await bubble( page ).getByRole( `button`, { name: `My level` } ).tap()
        await expect( sentence( page, 0 ) ).toHaveText( `a2 The river was wide.` )
        // The old sentence itself comes back, nobody is asked for a new one
        expect( calls.translate.filter( body => body.sentences[0] === `The river was wide.` ) ).toHaveLength( 2 )

        // Nothing is easier than Caveman
        await page.getByRole( `button`, { name: /^Level:/ } ).tap()
        await page.getByRole( `radio`, { name: /Caveman/ } ).tap()
        await expect( sentence( page, 0 ) ).toHaveText( `a0 The river was wide.` )
        await sentence( page, 0 ).getByText( `river` ).tap()
        await expect( bubble( page ).getByRole( `button` ) ).toHaveText( [ `Original`, `Explain` ] )
    } )

    test( `a sentence that cannot be rewritten stays as it was`, async ( { page } ) => {
        const calls = await open_text( page )
        await sentence( page, 0 ).getByText( `river` ).tap()
        await expect( bubble( page ) ).toContainText( `Source river` )
        calls.answers.translate = () => null
        await bubble( page ).getByRole( `button`, { name: `Easier` } ).tap()
        await expect( page.getByText( `The sentence stays as it was.` ) ).toBeVisible()
        await expect( sentence( page, 0 ) ).toHaveText( `[TRANSLATED] The river was wide.` )
    } )

} )

test.describe( `Mouse and keyboard`, () => {

    test.use( { app_state: `reader` } )

    test( `resting the mouse shows a meaning; just passing over looks nothing up`, async ( { page } ) => {
        const calls = await open_text( page )
        const words = page.locator( `[data-translation-word]` )
        for( let index = 1; index < 6; index++ ) await words.nth( index ).hover()
        await page.mouse.move( 5, 400 )
        await page.waitForTimeout( 600 )
        expect( calls.words ).toHaveLength( 0 )

        await sentence( page, 1 ).getByText( `bank` ).hover()
        await expect( bubble( page ) ).toHaveText( `Source bank` )
        expect( calls.words ).toHaveLength( 1 )
        await page.mouse.move( 5, 400 )
        await expect( bubble( page ) ).toBeHidden()
    } )

    test( `the keyboard opens a word, and Escape returns to it`, async ( { page } ) => {
        await open_text( page )
        const word = await word_on_page( page, 2 )
        await word.focus()
        await page.keyboard.press( `Enter` )
        await expect( bubble( page ) ).toBeVisible()
        await page.keyboard.press( `Escape` )
        await expect( bubble( page ) ).toBeHidden()
        await expect( word ).toBeFocused()
    } )

    test( `an explanation is saved, its words can be tapped, and hostile text stays harmless`, async ( { page } ) => {
        const calls = await open_text( page, { explain: () => `The word **bank** is a place. <img src=x onerror="window.__pwned = true"> [link](javascript:alert(1))` } )
        const open = async () => {
            await sentence( page, 1 ).getByText( `bank` ).click()
            await bubble( page ).getByRole( `button`, { name: `Explain` } ).click()
        }
        const dialog = page.getByRole( `dialog`, { name: `Explanation` } )
        const explanation = dialog.locator( `[data-explanation]` )

        await open()
        await explanation.locator( `strong` ).getByText( `bank` ).click()
        await expect( dialog.locator( `[data-word-bubble]` ) ).toHaveText( `Source bank` )
        await expect( explanation.locator( `img, a` ) ).toHaveCount( 0 )
        expect( await page.evaluate( () => window.__pwned ) ).toBeUndefined()

        // Arrows belong to the dialog while it is open; the second time costs nothing
        await page.keyboard.press( `Escape` )
        await expect( dialog ).toBeHidden()
        await open()
        await expect( explanation ).toContainText( `is a place` )
        expect( calls.explain ).toHaveLength( 1 )
    } )

    test( `translating a sentence again asks first, replaces it, and explains the new one`, async ( { page } ) => {
        const calls = await open_text( page )
        await sentence( page, 0 ).getByText( `river` ).click()
        await bubble( page ).getByRole( `button`, { name: `Explain` } ).click()
        const dialog = page.getByRole( `dialog`, { name: `Explanation` } )
        await expect( dialog ).toContainText( `Explained.` )

        calls.answers.translate = () => `A new sentence.`
        await confirm_in_modal( page, { title: `Translate this sentence again?`, action: () => dialog.getByRole( `button`, { name: `Translate again` } ).click() } )
        await expect( sentence( page, 0 ) ).toHaveText( `A new sentence.` )
        expect( calls.translate.at( -1 ) ).toMatchObject( { fresh: true, level: `a2` } )
        await expect.poll( () => calls.explain.length ).toBe( 2 )
    } )

} )
