import { useMemo, useState } from 'react'
import styled from 'styled-components'
import toast from 'react-hot-toast'
import { Copy, Share2 } from 'lucide-react'
import Modal from '../atoms/Modal.jsx'
import { Button } from '../atoms/Button.jsx'
import ComboBox from './ComboBox.jsx'
import LanguagePicker from './LanguagePicker.jsx'
import LevelPicker from './LevelPicker.jsx'
import { classic_author } from '../../hooks/use_classic_import.js'
import { use_gutenberg } from '../../hooks/use_gutenberg.js'
import { invite_link, invite_person } from '../../modules/api.js'
import { use_settings_store } from '../../stores/settings_store.js'

const Form = styled.form`
    display: grid;
    gap: var(--space-m);
`

const Label = styled.label`
    display: block;
    margin-bottom: var(--space-xs);
    font-size: 0.9rem;
    font-weight: 500;
`

const Input = styled.input`
    width: 100%;
    min-height: 2.5rem;
    padding: 0.4rem 0.75rem;
    border: 1px solid var(--border);
    border-radius: var(--radius-m);
    background: var(--field-bg);
    color: var(--text);
    font: inherit;
    font-size: 0.95rem;

    &:focus-visible { border-color: var(--accent); }
`

const Actions = styled.div`
    display: flex;
    justify-content: flex-end;
    gap: 0.75rem;
`

const Shared = styled.div`
    display: grid;
    gap: var(--space-m);
`

const NO_BOOK = { value: ``, label: `No book, they choose one themselves` }

/**
 * Asks who to invite, and optionally which classic the invitation opens
 * @param {Object} props
 * @param {Function} props.on_invited - Receives { name, code }
 * @param {Function} props.on_close
 */
export default function InviteModal( { on_invited, on_close } ) {

    const { last_language, last_level } = use_settings_store()
    const { books } = use_gutenberg()
    const [ name, set_name ] = useState( `` )
    const [ gutenberg_id, set_gutenberg_id ] = useState( `` )
    const [ language, set_language ] = useState( last_language )
    const [ level, set_level ] = useState( last_level )
    const [ sending, set_sending ] = useState( false )

    const book_options = useMemo( () => [
        NO_BOOK,
        ...books.map( book => ( { value: book.id, label: `${ book.title } · ${ classic_author( book ) }` } ) )
    ], [ books ] )

    const create_invitation = async event => {

        event.preventDefault()
        if( sending || !name.trim() ) return
        set_sending( true )

        // The server accepts titles up to 200 characters; a few classics are longer
        const book = books.find( ( { id } ) => id === gutenberg_id )
        const start = book && { gutenberg_id, title: book.title.slice( 0, 200 ), language, level }

        try {
            const code = await invite_person( name.trim(), start )
            on_invited( { name: name.trim(), code } )
        } catch {
            toast.error( `Could not make the invitation. Check your connection and try again.` )
            set_sending( false )
        }

    }

    return <Modal title="Invite someone" on_close={ on_close }>
        <Form onSubmit={ create_invitation }>

            <div>
                <Label htmlFor="invite-name">Name</Label>
                <Input id="invite-name" data-autofocus autoComplete="off" maxLength={ 60 } value={ name } onChange={ e => set_name( e.target.value ) } />
            </div>

            <div>
                <Label htmlFor="invite-book">Book to start with</Label>
                <ComboBox id="invite-book" value={ gutenberg_id } options={ book_options } on_change={ set_gutenberg_id } placeholder="Search the classics…" />
            </div>

            { gutenberg_id !== `` && <>
                <div>
                    <Label htmlFor="invite-language">Language</Label>
                    <LanguagePicker id="invite-language" value={ language } on_change={ set_language } />
                </div>
                <div>
                    <Label as="span">Level</Label>
                    <LevelPicker value={ level } on_change={ set_level } />
                </div>
            </> }

            <Actions>
                <Button type="submit" variant="primary" disabled={ sending || !name.trim() }>
                    { sending ? `Making link…` : `Make link` }
                </Button>
            </Actions>

        </Form>
    </Modal>

}

/**
 * Shows a new invitation link. The server keeps no copy, so this is the only time.
 * @param {Object} props
 * @param {string} props.name - Who it is for
 * @param {string} props.code
 * @param {Function} props.on_close
 */
export function LinkModal( { name, code, on_close } ) {

    const link = invite_link( code )

    const copy_link = () => navigator.clipboard.writeText( link )
        .then( () => toast.success( `Link copied` ) )
        .catch( () => toast.error( `Could not copy. Select the link and copy it yourself.` ) )

    // Closing the share sheet without sharing also rejects
    const share_link = () => navigator.share( { url: link } ).catch( () => {} )

    return <Modal title={ `Link for ${ name }` } on_close={ on_close }>
        <Shared>
            <p>Send this to { name }. It works on all their devices. You can only see it now, so copy it before you close this.</p>
            <Input readOnly aria-label="Invitation link" value={ link } onFocus={ e => e.target.select() } />
            <Actions>
                { !!navigator.share && <Button icon={ <Share2 strokeWidth={ 1.5 } /> } onClick={ share_link }>Share</Button> }
                <Button variant="primary" data-autofocus icon={ <Copy strokeWidth={ 1.5 } /> } onClick={ copy_link }>Copy</Button>
            </Actions>
        </Shared>
    </Modal>

}
