import { useMemo, useState } from 'react'
import styled from 'styled-components'
import ComboBox from './ComboBox.jsx'
import { COMMON_LANGUAGES } from '../../modules/prompts.js'
import { is_same_language, language_name } from '../../modules/languages.js'

const Problem = styled.p`
    margin-top: var(--space-xs);
    color: var(--danger);
    font-size: 0.875rem;
`

/**
 * Language picker: common languages, searchable, and any typed language accepted
 * @param {Object} props
 * @param {string} props.value - Currently selected language
 * @param {Function} props.on_change
 * @param {string} [props.book_language] - The language the book is written in, which can't be picked
 * @param {string[]} [props.languages] - What to offer
 * @param {string} [props.id] - For a visible <label htmlFor>
 */
export default function LanguagePicker( { value, on_change, book_language, languages = COMMON_LANGUAGES, id } ) {

    const [ refused, set_refused ] = useState( false )

    // A previously typed custom language stays selectable
    const options = useMemo( () => {
        const offered = languages.filter( language => !is_same_language( book_language, language ) )
        const all = offered.includes( value ) || !value ? offered : [ value, ...offered ]
        return all.map( language => ( { value: language, label: language } ) )
    }, [ value, languages, book_language ] )

    const pick = language => {
        const is_same = is_same_language( book_language, language )
        set_refused( is_same )
        if( !is_same ) on_change( language )
    }

    return <>
        <ComboBox
            id={ id }
            label={ id ? undefined : `Target language` }
            value={ value }
            options={ options }
            on_change={ pick }
            placeholder="Search languages..."
            allow_custom
        />
        { ( refused || is_same_language( book_language, value ) ) && <Problem role="alert">This book is already in { language_name( book_language ) }. Pick the language you are learning.</Problem> }
    </>

}
