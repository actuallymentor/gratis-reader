import { useState } from 'react'
import { Navigate } from 'react-router-dom'
import styled from 'styled-components'
import { Loader2 } from 'lucide-react'
import ClassicCover from '../atoms/ClassicCover.jsx'
import { Button } from '../atoms/Button.jsx'
import { classic_author, classic_book_id, use_classic_import } from '../../hooks/use_classic_import.js'
import { use_gutenberg } from '../../hooks/use_gutenberg.js'
import { load_place, start_book } from '../../modules/places.js'
import { LEVELS } from '../../modules/prompts.js'
import { use_settings_store } from '../../stores/settings_store.js'

const Page = styled.main`
    display: flex;
    flex-direction: column;
    align-items: center;
    justify-content: center;
    gap: var(--space-m);
    min-height: 100dvh;
    max-width: 26rem;
    margin: 0 auto;
    padding: var(--space-xl) var(--space-l);
    text-align: center;

    .spin { animation: spin 1s linear infinite; }
`

const Cover = styled.div`
    width: 9.5rem;
    aspect-ratio: 2 / 3;
    border-radius: var(--radius-s);
    box-shadow: var(--shadow-m);
    overflow: hidden;
`

const Title = styled.h1`
    font-size: 1.625rem;
`

const Muted = styled.p`
    color: var(--text-muted);
`

// Keeps its line while the catalogue loads, so the button never moves
const Author = styled( Muted )`
    min-height: 1.6em;
    margin-top: calc( -1 * var(--space-s) );
`

const StartButton = styled( Button )`
    min-height: 2.75rem;
    padding: 0.4rem 1.5rem;
    margin-top: var(--space-s);
`

/**
 * What an invitation with a book opens: the book someone picked, one button away from its first page
 */
export default function WelcomePage() {

    const { me, set_last_language, set_last_level } = use_settings_store()
    const { books, loading } = use_gutenberg()
    const { import_classic } = use_classic_import()
    const [ opening, set_opening ] = useState( false )

    if( !me?.start ) return <Navigate to="/library" replace />

    const { gutenberg_id, title, language, level } = me.start
    const book = books.find( ( { id } ) => id === gutenberg_id )
    const level_label = LEVELS.find( ( { code } ) => code === level )?.label || level

    const start_reading = async () => {

        set_opening( true )
        const book_id = classic_book_id( gutenberg_id )

        // A link opened on a second device must not send its reader back to the first page
        if( !await load_place( book_id ) ) {
            set_last_language( language )
            set_last_level( level )
            await start_book( book_id, { language, level } )
        }

        await import_classic( book || { id: gutenberg_id, title } )
        set_opening( false )

    }

    return <Page>
        <Muted>{ me.name ? `${ me.name }, someone` : `Someone` } picked a book for you</Muted>
        <Cover><ClassicCover id={ gutenberg_id } title={ title } sizes="152px" /></Cover>
        <Title>{ title }</Title>
        <Author>{ !loading && book && classic_author( book ) }</Author>
        <p>In { language }, at { level_label } level</p>
        <StartButton
            variant="primary"
            disabled={ opening }
            icon={ opening && <Loader2 className="spin" strokeWidth={ 1.5 } aria-hidden="true" /> }
            onClick={ start_reading }
        >
            { opening ? `Opening…` : `Start reading` }
        </StartButton>
        <Muted>Tap a word for its meaning. Hold a sentence to see the original.</Muted>
    </Page>

}
