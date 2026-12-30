import DOMPurify from 'dompurify'
import { marked } from 'marked'

// Formatting an explanation may use. No links, images or attributes: the text comes from a
// language model that has read an untrusted book, so it may only ever style itself.
const ALLOWED_TAGS = [
    `h1`, `h2`, `h3`, `h4`, `h5`, `h6`, `p`, `br`, `hr`, `ul`, `ol`, `li`, `strong`, `em`, `del`,
    `code`, `pre`, `blockquote`, `table`, `thead`, `tbody`, `tr`, `th`, `td`
]

/**
 * Renders model-written markdown as HTML that cannot run code or load anything.
 * The final HTML is cleaned, not the markdown: escaping first would still let `javascript:` links through.
 * @param {string} markdown
 * @returns {string} HTML safe for dangerouslySetInnerHTML
 */
export const render_safe_markdown = ( markdown ) =>
    DOMPurify.sanitize( marked.parse( markdown || ``, { breaks: true } ), { ALLOWED_TAGS, ALLOWED_ATTR: [] } )
