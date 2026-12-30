const TRANSLATE = text => `[TRANSLATED] ${ text }`
const GLOSS = word => `Source ${ word.toLowerCase() }`
export const ME = { id: 7, name: `Test reader`, is_owner: false, start: null, left: 1 }

/**
 * Answers the app's own server from the test, and remembers every reading request.
 * @param {import('@playwright/test').Page} page
 * @param {Object} [answers]
 * @param {Function} [answers.translate] - ( sentence, body ) → text, or null when the model gave none
 * @param {Function} [answers.gloss] - ( word, body ) → text
 * @param {Function} [answers.explain] - ( body ) → markdown
 * @param {Object[]} [answers.places] - Places saved from other devices
 * @returns {Promise<Object>} `translate`, `words`, `explain`: request bodies; `sentences`: every sentence asked for;
 *   `saved_places`; `fail`: set to `{ status, error }` to refuse reading; `hold()` / `release()` to keep requests waiting
 */
export const mock_api = async ( page, { translate = TRANSLATE, gloss = GLOSS, explain = () => `**Explained.** A short note.`, places = [] } = {} ) => {

    const calls = { translate: [], words: [], explain: [], sentences: [], saved_places: [], places, fail: null, answers: { translate, gloss, explain } }
    let gate = Promise.resolve()
    let open_gate = () => {}
    calls.hold = () => {
        gate = new Promise( resolve => {
            open_gate = resolve
        } )
    }
    calls.release = () => open_gate()

    const reply = {
        translate: body => ( { translations: body.sentences.map( sentence => calls.answers.translate( sentence, body ) ) } ),
        words: body => ( { glosses: body.words.map( word => calls.answers.gloss( word, body ) ) } ),
        explain: body => ( { explanation: calls.answers.explain( body ) } )
    }

    await page.route( `**/api/**`, async route => {
        const request = route.request()
        const name = new URL( request.url() ).pathname.replace( `/api/`, `` )
        const body = request.postDataJSON()

        if( name === `me` ) return route.fulfill( { json: ME } )
        if( name === `places` && request.method() === `GET` ) return route.fulfill( { json: { places: calls.places } } )
        if( name === `places` ) calls.saved_places.push( body )
        if( !reply[name] ) return route.fulfill( { json: { ok: true } } )

        calls[name].push( body )
        if( name === `translate` ) calls.sentences.push( ...body.sentences )
        await gate
        const { fail } = calls
        if( fail ) return route.fulfill( { status: fail.status, json: { error: fail.error } } ).catch( () => {} )
        await route.fulfill( { json: reply[name]( body ) } ).catch( () => {} )
    } )

    return calls

}
