import styled from 'styled-components'
import { Check } from 'lucide-react'
import { LEVELS } from '../../modules/prompts.js'

const Rows = styled.div`
    display: grid;
    gap: 0.375rem;
`

// Selected: accent tint and border, no dark rim and no large solid fill
const Level = styled.button`
    position: relative;
    padding: 0.3125rem 2.25rem 0.3125rem 0.75rem;
    border: 1px solid ${ p => p.$selected ? `var(--accent)` : `var(--border)` };
    border-radius: var(--radius-m);
    background: ${ p => p.$selected ? `var(--accent-light)` : `var(--bg-surface)` };
    color: var(--text);
    font-size: 0.8125rem;
    line-height: 1.3;
    text-align: left;
    transition: background var(--duration-press) ease, border-color var(--duration-press) ease;

    @media (hover: hover) {
        &:hover { border-color: var(--accent); }
    }
`

// Selected: a check, so the state never rests on colour alone
const Mark = styled( Check )`
    position: absolute;
    top: 0.5rem;
    right: 0.75rem;
    width: 1rem;
    height: 1rem;
    color: var(--link);
`

const Label = styled.span`
    font-size: 0.9375rem;
    font-weight: 600;
`

const Muted = styled.span`
    color: var(--text-muted);
`

const Line = styled.span`
    display: block;
`

const Example = styled( Line )`
    font-style: italic;
`

/**
 * Proficiency level picker: one row per level, each with a description and the same sentence at that level
 * @param {Object} props
 * @param {string} props.value - Current level code
 * @param {Function} props.on_change
 */
export default function LevelPicker( { value, on_change } ) {

    // Arrow keys move between levels like native radios
    const on_key_down = ( e, index ) => {
        const step = { ArrowRight: 1, ArrowDown: 1, ArrowLeft: -1, ArrowUp: -1 }[e.key]
        if( !step ) return
        e.preventDefault()
        const next = LEVELS[( index + step + LEVELS.length ) % LEVELS.length]
        on_change( next.code )
        e.currentTarget.parentElement.children[LEVELS.indexOf( next )]?.focus()
    }

    return <Rows role="radiogroup" aria-label="Proficiency level">
        { LEVELS.map( ( level, index ) =>
            <Level
                key={ level.code }
                type="button"
                role="radio"
                aria-checked={ level.code === value }
                tabIndex={ level.code === value ? 0 : -1 }
                $selected={ level.code === value }
                onClick={ () => on_change( level.code ) }
                onKeyDown={ e => on_key_down( e, index ) }
            >
                { level.code === value && <Mark strokeWidth={ 2 } aria-hidden="true" /> }
                <Line><Label>{ level.label }</Label> <Muted>{ level.cefr }</Muted></Line>
                <Line><Muted>{ level.description }</Muted></Line>
                <Example>“{ level.example }”</Example>
            </Level>
        ) }
    </Rows>

}
