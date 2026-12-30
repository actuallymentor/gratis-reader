import { useState } from 'react'
import styled from 'styled-components'
import { Languages } from 'lucide-react'
import { Button } from '../atoms/Button.jsx'
import Sentence from './Sentence.jsx'
import WordBubble from './WordBubble.jsx'
import { use_sentence_gestures } from '../../hooks/use_sentence_gestures.js'
import { LEVELS } from '../../modules/prompts.js'
import sample from '../../modules/try_it_sample.json'

const Levels = styled.div`
    display: flex;
    flex-wrap: wrap;
    gap: 0.75rem 0.5rem;
    margin: var(--space-l) 0;
`

const Text = styled.p`
    max-width: 65ch;
    min-height: 9rem;
    font-size: 1.125rem;
    line-height: 1.8;
`

/**
 * One paragraph that works as it does in the reader. All of it is saved text, so trying costs nothing.
 * @returns {JSX.Element}
 */
export default function TryIt() {

    const [ level, set_level ] = useState( `a2` )
    const [ selection, set_selection ] = useState( null )
    const [ originals, set_originals ] = useState( [] )
    const sentences = sample.levels[level]

    const toggle_original = id => {
        set_selection( null )
        set_originals( current => current.includes( id ) ? current.filter( other => other !== id ) : [ ...current, id ] )
    }

    const describe = element => element && {
        element,
        sentence_id: element.closest( `[data-sentence-id]` ).dataset.sentenceId,
        word: element.dataset.translationWord,
        word_index: Number( element.dataset.translationWordIndex )
    }

    const gestures = use_sentence_gestures( {
        select_word: element => set_selection( current => current?.element === element && !current.resting ? null : describe( element ) ),
        rest_on_word: element => set_selection( current => current && !current.resting ? current : element ? { ...describe( element ), resting: true } : null ),
        tap_original: toggle_original,
        hold_sentence: toggle_original,
        tap_empty: () => set_selection( null )
    } )

    const choose_level = code => {
        set_level( code )
        set_selection( null )
    }

    return <div data-try-it onKeyDown={ event => event.key === `Escape` && set_selection( null ) }>

        <Levels role="group" aria-label="Level">
            { LEVELS.map( ( { code, label } ) => <Button key={ code } variant={ code === level ? `primary` : `secondary` } aria-pressed={ code === level } onClick={ () => choose_level( code ) }>{ label }</Button> ) }
        </Levels>

        <Text lang="es" { ...gestures }>
            { sentences.map( ( { translated }, index ) => <span key={ index }>
                { index > 0 && ` ` }
                <Sentence
                    sentence_id={ String( index ) }
                    original={ sample.original[index] }
                    translated={ translated }
                    showing_original={ originals.includes( String( index ) ) }
                    selected_word_index={ selection?.sentence_id === String( index ) ? selection.word_index : null }
                />
            </span> ) }
        </Text>

        { selection && <WordBubble anchor={ selection.element } meaning={ sentences[selection.sentence_id].meanings[selection.word.toLowerCase()] || `No meaning found` }>
            { !selection.resting && <Button icon={ <Languages strokeWidth={ 1.5 } /> } onClick={ () => toggle_original( selection.sentence_id ) }>Original</Button> }
        </WordBubble> }

    </div>

}
