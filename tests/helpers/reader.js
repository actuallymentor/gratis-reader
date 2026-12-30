import { expect } from '@playwright/test'

/** The reader's searchable chapter list */
export const chapter_combobox = page => page.getByRole( `combobox`, { name: `Chapter` } )

/** The target language field (first-open modal and settings); typing filters, Enter picks */
export const language_combobox = page => page.getByRole( `combobox`, { name: `Language you are learning` } )

/** Picks a chapter by its visible name */
export const choose_chapter = async ( page, name ) => {
    await chapter_combobox( page ).click()
    await page.getByRole( `listbox`, { name: `Chapter` } ).getByRole( `option`, { name, exact: true } ).click()
}

/** The words standing on the page right now, in reading order */
export const words_on_page = page => page.evaluate( () => {
    const stage = document.querySelector( `main` )
    if( !stage ) return []
    const { left, right } = stage.getBoundingClientRect()
    return [ ...document.querySelectorAll( `[data-reading-word]` ) ]
        .filter( word => [ ...word.getClientRects() ].some( rect => rect.left >= left - 1 && rect.left < right ) )
        .map( word => word.textContent )
} )

/** `[ page, pages ]` from "Page 3 of 12" */
export const page_numbers = async page => {
    const [ , at, of ] = ( await page.locator( `footer` ).textContent() ).match( /Page (\d+) of (\d+)/ ) || []
    return [ Number( at ), Number( of ) ]
}

/** Waits until the page no longer changes: translations have landed and nothing scrolls */
export const settled = async page => {
    let previous
    await expect.poll( async () => {
        const now = await page.evaluate( () => JSON.stringify( [ document.querySelector( `main` )?.scrollLeft, document.querySelectorAll( `[data-pale]` ).length, document.querySelector( `footer` ).textContent ] ) )
        const same = now === previous
        previous = now
        return same
    }, { intervals: [ 250 ] } ).toBe( true )
}

/** A translated word on the visible page */
export const word_on_page = async ( page, index = 0 ) => {
    await settled( page )
    await page.evaluate( position => {
        const { left, right } = document.querySelector( `main` ).getBoundingClientRect()
        document.querySelector( `[data-test-pick]` )?.removeAttribute( `data-test-pick` )
        const words = [ ...document.querySelectorAll( `[data-translation-word]` ) ].filter( word => {
            const rect = word.getBoundingClientRect()
            return rect.left >= left && rect.right <= right
        } )
        words.at( position ).setAttribute( `data-test-pick`, `` )
    }, index )
    return page.locator( `[data-test-pick]` )
}

/** Presses and holds, with a finger or the mouse */
export const hold = async ( page, locator ) => {
    const { x, y, width, height } = await locator.boundingBox()
    const at = { clientX: x + width / 2, clientY: y + height / 2, isPrimary: true, button: 0, pointerId: 1, pointerType: `touch`, bubbles: true }
    await locator.dispatchEvent( `pointerdown`, at )
    await page.waitForTimeout( 600 )
    await locator.dispatchEvent( `pointerup`, at )
    // Browsers still send a click after a hold with little movement
    await locator.dispatchEvent( `click`, at )
}
