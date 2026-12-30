/**
 * The English name of a language code, or the text itself when it already is a name
 * @param {string} language - `en`, `fr`, or a name such as `French`
 * @returns {string}
 */
export const language_name = language => {
    try {
        return new Intl.DisplayNames( [ `en` ], { type: `language` } ).of( language ) || language
    } catch {
        return language
    }
}

/** Translating a book into the language it is already in would only cost money */
export const is_same_language = ( source, target ) =>
    !!source && !!target && language_name( source ).toLowerCase() === language_name( target ).toLowerCase()
