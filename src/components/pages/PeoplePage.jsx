import { useCallback, useEffect, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import styled from 'styled-components'
import toast from 'react-hot-toast'
import { ArrowLeft, Plus } from 'lucide-react'
import ProgressBar from '../atoms/ProgressBar.jsx'
import Skeleton from '../atoms/Skeleton.jsx'
import { Button, IconButton } from '../atoms/Button.jsx'
import { use_confirm } from '../molecules/ConfirmModal.jsx'
import InviteModal, { LinkModal } from '../molecules/InviteModal.jsx'
import LoadError from '../molecules/LoadError.jsx'
import { change_person, choose_model, fetch_people } from '../../modules/api.js'

const Page = styled.div`
    min-height: 100dvh;
`

const Header = styled.header`
    display: flex;
    align-items: center;
    gap: 0.75rem;
    padding: var(--space-s) var(--space-m);
    border-bottom: 1px solid var(--border);
    background: var(--bg-surface);

    h1 { font-size: 1.3em; }

    @media (min-width: 768px) { padding: var(--space-m) var(--space-xl); }
`

const Content = styled.main`
    display: grid;
    gap: var(--space-xl);
    max-width: 47.5rem;
    margin: 0 auto;
    padding: var(--space-l) var(--space-m) var(--space-2xl);
`

const Row = styled.div`
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: var(--space-m);
`

const People = styled.ul`
    margin-top: var(--space-m);
    list-style: none;
`

const Person = styled.li`
    display: grid;
    gap: var(--space-s);
    padding: var(--space-m) 0;
    border-top: 1px solid var(--border);
`

const Name = styled.h2`
    font-family: inherit;
    font-size: 1rem;
    font-weight: 600;
    overflow-wrap: anywhere;
`

const Muted = styled.p`
    color: var(--text-muted);
    font-size: 0.875rem;
`

const Money = styled.span`
    white-space: nowrap;
    font-variant-numeric: tabular-nums;
`

const Actions = styled.div`
    display: flex;
    flex-wrap: wrap;
    /* Wide enough apart that the buttons' larger tap areas never overlap */
    gap: 0.75rem;
    margin-top: var(--space-xs);
`

const Models = styled.fieldset`
    border: none;

    legend {
        font-family: var(--font-heading);
        font-size: 1.25rem;
    }
`

const Model = styled.label`
    display: flex;
    align-items: center;
    gap: var(--space-s);
    min-height: 2.75rem;
    border-top: 1px solid var(--border);
    cursor: pointer;

    &:first-of-type { margin-top: var(--space-m); }

    input {
        width: 1.125rem;
        height: 1.125rem;
        accent-color: var(--strong);
    }

    span { flex: 1; }
`

// Measured by translating all of Frankenstein once
const MODEL_INFO = {
    'openai/gpt-6-luna': { name: `GPT-6 Luna`, price: `$0.13` },
    'google/gemini-3.8-flash': { name: `Gemini 3.8 Flash`, price: `$2.59` },
    'anthropic/claude-sonnet-5.6': { name: `Claude Sonnet 5.6`, price: `$3.59` }
}

const NEARLY_SPENT = 0.8
const DAY_MS = 24 * 60 * 60 * 1000

// "$0.00" would say that someone who did read cost nothing
const dollars = amount => amount > 0 && amount < 0.01 ? `under $0.01` : `$${ amount.toFixed( 2 ) }`
const whole_dollars = amount => Number.isInteger( amount ) ? `$${ amount }` : dollars( amount )

// The server counts months in UTC
const month_name = () => new Date().toLocaleDateString( `en-US`, { month: `long`, timeZone: `UTC` } )

const midnight = date => new Date( date ).setHours( 0, 0, 0, 0 )
const describe_activity = ( { is_owner, is_off, joined_at, last_read_at } ) => {
    if( is_off ) return `Switched off`
    if( !joined_at && !is_owner ) return `Invited, not opened yet`
    if( !last_read_at ) return `Nothing read yet`
    // Rounded: a day is an hour shorter or longer when the clock changes
    const days = Math.round( ( midnight( Date.now() ) - midnight( last_read_at ) ) / DAY_MS )
    if( days <= 0 ) return `Read today`
    return days === 1 ? `Read yesterday` : `Read ${ days } days ago`
}

const explain_failure = () => navigator.onLine === false
    ? `You are offline. Connect to the internet and try again.`
    : `Check your connection and try again.`

/**
 * The owner's page: who can read, what they spent this month, and which model translates
 */
export default function PeoplePage() {

    const navigate = useNavigate()
    const [ confirm_element, confirm ] = use_confirm()
    const [ data, set_data ] = useState( null )
    const [ error, set_error ] = useState( null )
    const [ inviting, set_inviting ] = useState( false )
    // { name, code } of a link that was just made
    const [ new_link, set_new_link ] = useState( null )
    // One change at a time: a second tap on "Give $3 extra" would give six
    const [ busy, set_busy ] = useState( false )

    const load_people = useCallback( async () => {
        set_error( null )
        try {
            set_data( await fetch_people() )
        } catch {
            set_error( explain_failure() )
        }
    }, [] )

    useEffect( () => {
        load_people()
    }, [ load_people ] )

    // Runs one change, then shows what the server made of it
    const apply_change = async change => {
        set_busy( true )
        try {
            const result = await change()
            await load_people()
            return result
        } catch {
            toast.error( `That did not work. ${ explain_failure() }` )
        } finally {
            set_busy( false )
        }
    }

    const make_new_link = async ( { id, name } ) => {
        const confirmed = await confirm( {
            title: `Make a new link for ${ name }?`,
            body: <p>The old link stops working and { name } is signed out on every device, until they open the new link.</p>,
            confirm_label: `Make new link`,
            danger: false
        } )
        if( !confirmed ) return
        const result = await apply_change( () => change_person( id, `new_link` ) )
        if( result ) set_new_link( { name, code: result.code } )
    }

    const [ choosing_model, set_choosing_model ] = useState( false )
    const pick_model = async model => {
        const { model: previous } = data
        set_choosing_model( true )
        set_data( current => ( { ...current, model } ) )
        try {
            await choose_model( model )
        } catch {
            set_data( current => ( { ...current, model: previous } ) )
            toast.error( `The model was not changed. ${ explain_failure() }` )
        }
        set_choosing_model( false )
    }

    const total = data?.people.reduce( ( sum, { spent } ) => sum + spent, 0 )

    return <Page>

        <Header>
            <IconButton label="Back to library" icon={ <ArrowLeft strokeWidth={ 1.5 } /> } onClick={ () => navigate( `/library` ) } />
            <h1>People</h1>
        </Header>

        <Content>

            <LoadError title="Couldn't load your people" error={ error } on_retry={ load_people } />

            { !data && !error && <div role="status" aria-label="Loading">
                <Skeleton height="2rem" />
                { [ 0, 1, 2 ].map( row => <Skeleton key={ row } height="5rem" style={ { marginTop: `1rem` } } /> ) }
            </div> }

            { data && <>

                <section>

                    <Row>
                        <p>{ month_name() }: { dollars( total ) }</p>
                        <Button icon={ <Plus strokeWidth={ 1.5 } /> } onClick={ () => set_inviting( true ) }>Invite</Button>
                    </Row>

                    <People>
                        { data.people.map( person => <Person key={ person.id }>

                            <Row>
                                <div>
                                    <Name>{ person.name }</Name>
                                    <Muted>{ describe_activity( person ) }</Muted>
                                </div>
                                <Money>{ dollars( person.spent ) } of { whole_dollars( person.limit ) }</Money>
                            </Row>

                            <ProgressBar percent={ person.spent / person.limit * 100 } label={ `Spent by ${ person.name }` } />

                            <Actions>
                                { !person.is_off && person.spent > person.limit * NEARLY_SPENT && <Button disabled={ busy } onClick={ () => apply_change( () => change_person( person.id, `give_extra` ) ) }>
                                    Give $3 extra
                                </Button> }
                                { !person.is_owner && !person.is_off && <Button disabled={ busy } onClick={ () => make_new_link( person ) }>New link</Button> }
                                { !person.is_owner && <Button disabled={ busy } onClick={ () => apply_change( () => change_person( person.id, person.is_off ? `switch_on` : `switch_off` ) ) }>
                                    { person.is_off ? `Switch on` : `Switch off` }
                                </Button> }
                            </Actions>

                        </Person> ) }
                    </People>

                </section>

                <Models>
                    <legend>Model for everyone</legend>
                    <Muted>What it costs to translate all of Frankenstein</Muted>
                    { data.models.map( model => <Model key={ model }>
                        <input type="radio" name="model" checked={ model === data.model } disabled={ choosing_model } onChange={ () => pick_model( model ) } />
                        <span>{ MODEL_INFO[model]?.name || model }</span>
                        { MODEL_INFO[model] && <Muted>about { MODEL_INFO[model].price }</Muted> }
                    </Model> ) }
                </Models>

            </> }

        </Content>

        { confirm_element }

        { inviting && <InviteModal
            on_close={ () => set_inviting( false ) }
            on_invited={ invitation => {
                set_inviting( false )
                set_new_link( invitation )
                load_people()
            } }
        /> }

        { new_link && <LinkModal { ...new_link } on_close={ () => set_new_link( null ) } /> }

    </Page>

}
