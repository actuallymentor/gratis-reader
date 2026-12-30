const without_anchor = href => decodeURI( String( href || `` ).split( `#` )[0] )

/**
 * The book's own table of contents, with where each entry starts. One file often holds several chapters.
 * @param {Array} toc - { href, label }
 * @param {Array} spine - The book's files in reading order
 * @returns {Array<{ label: string, index: number, anchor: string|null }>} Numbered sections when the book has no contents
 */
export const chapter_list = ( toc, spine ) => {

    const files = spine.map( ( { href } ) => without_anchor( href ) )
    const index_of = href => {
        const file = without_anchor( href )
        const exact = files.indexOf( file )
        return exact >= 0 ? exact : files.findIndex( candidate => candidate.endsWith( `/${ file }` ) )
    }

    const entries = toc
        .map( ( { href, label } ) => ( { label: label?.trim(), index: index_of( href ), anchor: href?.split( `#` )[1] || null } ) )
        .filter( ( { label, index } ) => label && index >= 0 )

    return entries.length ? entries : spine.map( ( _, index ) => ( { label: `Section ${ index + 1 }`, index, anchor: null } ) )

}

const sentences_of = element => element.sentences || element.items?.flatMap( item => item.sentences ) || []

/**
 * Which entry of the chapter list the reader is in
 * @param {Array} chapters - Result of chapter_list
 * @param {number} chapter_index - The open file
 * @param {Array} elements - Parsed content of that file
 * @param {string} [sentence_id] - The first sentence on the page
 * @returns {number} Position in the list, -1 before its first entry
 */
export const current_entry = ( chapters, chapter_index, elements = [], sentence_id ) => {

    const element_of_sentence = Math.max( 0, elements.findIndex( element => sentences_of( element ).some( ( { id } ) => id === sentence_id ) ) )
    const has_started = ( { index, anchor } ) => {
        if( index !== chapter_index ) return index < chapter_index
        const starts_at = anchor ? elements.findIndex( element => element.anchors?.includes( anchor ) ) : 0
        return starts_at <= element_of_sentence
    }
    return chapters.findLastIndex( has_started )

}

/**
 * How far into the book a page is, measured in text rather than in number of files
 * @param {Array} spine - Files with their `size`
 * @param {number} chapter_index
 * @param {number} chapter_share - 0 to 1
 * @returns {number} 0 to 100
 */
export const book_percent = ( spine, chapter_index, chapter_share ) => {
    const sum = files => files.reduce( ( total, { size = 1 } ) => total + size, 0 )
    const total = sum( spine )
    if( !total ) return 0
    return Math.round( ( sum( spine.slice( 0, chapter_index ) ) + ( spine[chapter_index]?.size || 0 ) * chapter_share ) / total * 100 )
}

/** Every sentence of a parsed file, each with its paragraph as context */
export const sentences_in = content => ( content?.elements || [] ).flatMap( element => {
    const paragraphs = element.items?.map( item => item.sentences ) || [ element.sentences || [] ]
    return paragraphs.flatMap( sentences => {
        const context = sentences.map( ( { text } ) => text ).join( ` ` )
        return sentences.map( sentence => ( { ...sentence, context } ) )
    } )
} )
