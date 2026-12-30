import { useEffect, useRef, useState } from 'react'
import styled from 'styled-components'
import { ChevronDown } from 'lucide-react'
import { Button } from '../atoms/Button.jsx'
import LevelPicker from './LevelPicker.jsx'
import { LEVELS } from '../../modules/prompts.js'

const Wrapper = styled.div`
    position: relative;
    flex-shrink: 0;
`

const Name = styled.span`
    @media (max-width: 640px) { display: none; }
`

const Panel = styled.div`
    position: absolute;
    top: calc(100% + 0.5rem);
    right: 0;
    z-index: 60;
    width: min(24rem, calc(100vw - 2rem));
    max-height: calc(100dvh - 5rem);
    overflow-y: auto;
    padding: var(--space-s);
    border: 1px solid var(--border);
    border-radius: var(--radius-m);
    background: var(--bg-surface);
    box-shadow: var(--shadow-l);

    /* On a phone the button is not at the edge of the screen; the panel is */
    @media (max-width: 640px) {
        position: fixed;
        top: 3.5rem;
        right: 1rem;
    }
`

/**
 * The current level as a button; opens the five levels without leaving the page
 * @param {Object} props
 * @param {string} props.value
 * @param {Function} props.on_change
 */
export default function LevelMenu( { value, on_change } ) {

    const [ open, set_open ] = useState( false )
    const wrapper_ref = useRef( null )
    const button_ref = useRef( null )
    const { cefr, label } = LEVELS.find( ( { code } ) => code === value )

    useEffect( () => {
        if( !open ) return
        wrapper_ref.current.querySelector( `[aria-checked="true"]` )?.focus()
        const close_outside = event => !wrapper_ref.current?.contains( event.target ) && set_open( false )
        document.addEventListener( `pointerdown`, close_outside )
        return () => document.removeEventListener( `pointerdown`, close_outside )
    }, [ open ] )

    const close = () => {
        set_open( false )
        button_ref.current?.focus()
    }

    return <Wrapper ref={ wrapper_ref } onKeyDown={ event => {
        // Keys in the open menu belong to the menu, not to the pages behind it
        if( open ) event.stopPropagation()
        if( event.key === `Escape` ) close()
    } }
    >
        <Button ref={ button_ref } aria-expanded={ open } aria-label={ `Level: ${ cefr } ${ label }` } onClick={ () => set_open( !open ) }>
            { cefr } <Name>{ label }</Name>
            <ChevronDown strokeWidth={ 1.5 } aria-hidden="true" />
        </Button>
        { open && <Panel data-level-menu onClick={ event => event.target.closest( `[role="radio"]` ) && close() }>
            <LevelPicker value={ value } on_change={ on_change } />
        </Panel> }
    </Wrapper>

}
