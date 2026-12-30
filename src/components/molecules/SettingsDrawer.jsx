import { useState, useEffect, useRef } from 'react'
import styled from 'styled-components'
import { useShallow } from 'zustand/react/shallow'
import { useNavigate } from 'react-router-dom'
import { Download, LogOut, Trash2, Users } from 'lucide-react'
import Modal from '../atoms/Modal.jsx'
import SwitchRow from '../atoms/SwitchRow.jsx'
import { Button } from '../atoms/Button.jsx'
import HelpButton from './HelpButton.jsx'
import { use_confirm } from './ConfirmModal.jsx'
import { THEMES } from '../../modules/theme.js'
import { use_settings_store } from '../../stores/settings_store.js'
import LanguagePicker from './LanguagePicker.jsx'
import LevelPicker from './LevelPicker.jsx'
import toast from 'react-hot-toast'
import { leave } from '../../modules/api.js'
import { clear_translations } from '../../modules/cache.js'
import { language_name } from '../../modules/languages.js'
import { use_service_store } from '../../stores/service_store.js'
import { force_pwa_update } from '../../modules/pwa_update.js'

const Section = styled.section`
    margin-bottom: var(--space-l);
`

const LabelRow = styled.div`
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: var(--space-s);
    min-height: 2rem;
    margin-bottom: var(--space-xs);
`

const Label = styled.label`
    font-size: 0.9rem;
    font-weight: 500;
    color: var(--text);
`

const SliderRow = styled.div`
    display: flex;
    align-items: center;
    gap: var(--space-m);
`

const Slider = styled.input`
    flex: 1;
    accent-color: var(--accent);
`

const SliderValue = styled.span`
    font-size: 0.9rem;
    min-width: 2.5rem;
    text-align: right;
    color: var(--text);
`

const Select = styled.select`
    width: 100%;
    min-height: 2.5rem;
    padding: var(--space-s) var(--space-m);
    border: 1px solid var(--border);
    border-radius: var(--radius-m);
    background: var(--field-bg);
    color: var(--text);
    font: inherit;
    font-size: 0.95rem;
`

// Segmented control: tinted selection, no dark rim
const Segmented = styled.div`
    display: grid;
    grid-template-columns: repeat(4, 1fr);
    padding: 0.2rem;
    border: 1px solid var(--border);
    border-radius: 999px;
    background: var(--field-bg);
`

const Segment = styled.button`
    position: relative;
    min-height: 2rem;
    padding: 0 var(--space-s);
    border: none;
    border-radius: 999px;
    background: ${ p => p.$active ? `var(--accent-light)` : `transparent` };
    box-shadow: ${ p => p.$active ? `inset 0 0 0 1px var(--accent)` : `none` };
    color: ${ p => p.$active ? `var(--text)` : `var(--text-muted)` };
    font: inherit;
    font-size: 0.85rem;
    font-weight: ${ p => p.$active ? 600 : 400 };
    transition: background var(--duration-press) ease, color var(--duration-press) ease;

    &:hover { color: var(--text); }

    /* Its own selection shadow would otherwise replace the global focus halo */
    &:focus-visible { box-shadow: 0 0 0 5px var(--focus-halo); }

    /* 32px face, 44px target: segments touch sideways, so only extend vertically */
    &::before {
        content: '';
        position: absolute;
        inset: -0.375rem 0;
    }
`

const HelpText = styled.p`
    color: var(--text-muted);
    font-size: 0.85rem;
    line-height: 1.45;
    margin-top: var(--space-xs);
`

const ButtonRow = styled.div`
    display: flex;
    flex-wrap: wrap;
    gap: var(--space-s);
`

const Divider = styled.hr`
    border: none;
    border-top: 1px solid var(--border);
    margin: var(--space-l) 0;
`

const TurboDialog = styled.dialog`
    width: calc(100% - 2rem);
    max-width: 26rem;
    margin: auto;
    padding: var(--space-l);
    border: 1px solid var(--border);
    border-radius: var(--radius-l);
    background: var(--bg-surface);
    color: var(--text);
    box-shadow: var(--shadow-l);

    &::backdrop { background: var(--overlay); }
    &[open] { animation: turbo-in 500ms var(--ease-out); }
    @keyframes turbo-in { from { opacity: 0; transform: translateY(8px); } }

    p { margin: var(--space-m) 0; color: var(--text-muted); line-height: 1.5; }
`

const TurboTitle = styled.h2`
    font-size: 1.5rem;
`

const VersionLine = styled.p`
    color: var(--text-muted);
    font-size: 0.75rem;
    margin-top: var(--space-l);
    text-align: center;
`

const FONT_OPTIONS = [
    `Nunito`,
    `Georgia`,
    `Merriweather`,
    `system-ui`
]

const FORCE_UPDATE_BUSY_RESET_MS = 2_000
const BOOK_LANGUAGES = [ `English`, `French`, `German`, `Spanish`, `Italian`, `Portuguese`, `Dutch`, `Russian`, `Albanian` ]
const APP_VERSION = import.meta.env.VITE_COMMIT_HASH || `unknown`

/**
 * Settings drawer — slides in from the right
 * @param {Object} props
 * @param {boolean} props.is_open
 * @param {Function} props.on_close
 * @param {Object} [props.book] - The open book: { language, level, source_language, update_source_language, change_reading, saved_count, sentence_count, can_save, is_saving, save_chapter }
 */
export default function SettingsDrawer( { is_open, on_close, book = null } ) {

    const {
        me, set_me,
        font_size, set_font_size,
        font_family, set_font_family,
        theme, set_theme,
        turbo_mode, set_turbo_mode
    } = use_settings_store( useShallow( state => state ) )
    const mark_cleared = use_service_store( state => state.mark_cleared )
    const navigate = useNavigate()
    const [ confirm_element, confirm ] = use_confirm()

    const [ forcing_update, set_forcing_update ] = useState( false )
    const force_update_reset_timer_ref = useRef( null )
    const turbo_dialog_ref = useRef( null )

    useEffect( () => () => {
        if( force_update_reset_timer_ref.current ) clearTimeout( force_update_reset_timer_ref.current )
    }, [] )

    useEffect( () => {
        if( is_open ) return
        if( !force_update_reset_timer_ref.current ) return

        clearTimeout( force_update_reset_timer_ref.current )
        force_update_reset_timer_ref.current = null
        set_forcing_update( false )
    }, [ is_open ] )

    if( !is_open ) return null

    const handle_clear_cache = async () => {
        const confirmed = await confirm( {
            title: `Delete all saved translations?`,
            body: <p>Every translation, meaning and explanation is deleted from this device. Your books stay. Pages you open again are translated again.</p>,
            acknowledgement: `Delete everything that was translated on this device`,
            confirm_label: `Delete translations`
        } )
        if( !confirmed ) return
        await clear_translations()
        mark_cleared()
        toast.success( `Saved translations deleted` )
    }

    const handle_sign_out = async () => {
        const confirmed = await confirm( {
            title: `Sign out on this device?`,
            body: <p>Your books and saved translations stay here. To read again, open your invitation link.</p>,
            confirm_label: `Sign out`
        } )
        if( !confirmed ) return
        // Offline the cookie stays, but the app forgets who is reading
        await leave().catch( () => {} )
        set_me( null )
    }

    const handle_force_update = async () => {

        set_forcing_update( true )

        try {
            await force_pwa_update()
            toast.success( `Reloading latest app version...` )
            if( force_update_reset_timer_ref.current ) clearTimeout( force_update_reset_timer_ref.current )
            force_update_reset_timer_ref.current = setTimeout( () => {
                set_forcing_update( false )
                force_update_reset_timer_ref.current = null
            }, FORCE_UPDATE_BUSY_RESET_MS )
        } catch {
            toast.error( `Could not force app update` )
            set_forcing_update( false )
        }

    }

    return <Modal title="Settings" variant="drawer" on_close={ on_close }>

        { book && <>
            <Section>
                <LabelRow><Label htmlFor="settings-language">Language you are learning</Label></LabelRow>
                <LanguagePicker id="settings-language" value={ book.language } on_change={ language => book.change_reading( { language } ) } book_language={ book.source_language } />
            </Section>

            <Section>
                <LabelRow><Label as="span">Your level</Label></LabelRow>
                <LevelPicker value={ book.level } on_change={ level => book.change_reading( { level } ) } />
            </Section>

            <Section>
                <LabelRow><Label htmlFor="settings-book-language">Language of the book</Label></LabelRow>
                <LanguagePicker id="settings-book-language" value={ language_name( book.source_language ) } on_change={ book.update_source_language } book_language={ book.language } languages={ BOOK_LANGUAGES } />
            </Section>

            <Section>
                <LabelRow><Label as="span">Read offline</Label></LabelRow>
                <Button icon={ <Download strokeWidth={ 1.5 } /> } onClick={ book.save_chapter } disabled={ !book.can_save || book.is_saving || book.saved_count === book.sentence_count }>
                    { book.saved_count === book.sentence_count
                        ? `This chapter is saved`
                        : book.is_saving ? `Saving ${ book.saved_count } of ${ book.sentence_count } sentences…` : `Save this chapter` }
                </Button>
                <HelpText>Translates the rest of the chapter now, so you can read it without internet. Meanings you have not tapped yet still need internet.</HelpText>
            </Section>

            <Divider />
        </> }

        { /* Display Settings */ }
        <Section>
            <LabelRow><Label htmlFor="settings-font-size">Font size</Label></LabelRow>
            <SliderRow>
                <Slider
                    id="settings-font-size"
                    type="range"
                    min="12"
                    max="32"
                    value={ font_size }
                    onChange={ ( e ) => set_font_size( Number( e.target.value ) ) }
                />
                <SliderValue>{ font_size }px</SliderValue>
            </SliderRow>
        </Section>

        <Section>
            <LabelRow><Label htmlFor="settings-font-family">Font family</Label></LabelRow>
            <Select id="settings-font-family" value={ font_family } onChange={ ( e ) => set_font_family( e.target.value ) }>
                { FONT_OPTIONS.map( font =>
                    <option key={ font } value={ font }>{ font }</option>
                ) }
            </Select>
        </Section>

        <Section>
            <LabelRow><Label as="span" id="settings-theme-label">Theme</Label></LabelRow>
            <Segmented role="group" aria-labelledby="settings-theme-label">
                { THEMES.map( t =>
                    <Segment
                        key={ t }
                        type="button"
                        $active={ theme === t }
                        aria-pressed={ theme === t }
                        onClick={ () => set_theme( t ) }
                    >
                        { t.charAt( 0 ).toUpperCase() + t.slice( 1 ) }
                    </Segment>
                ) }
            </Segmented>
            <HelpText>System follows your device's light or dark mode.</HelpText>
        </Section>

        <Divider />

        { /* Background Lookups */ }
        <Section>
            <LabelRow>
                <Label as="span" id="turbo-mode-label">Turbo Mode</Label>
                <HelpButton title="What Turbo Mode does" topic="Turbo Mode">
                    <p>Normally a word is looked up when you tap it. Turbo Mode looks up the words on screen, plus twice as many ahead, in the background, so tapped words show their meaning instantly.</p>
                    <p>It sends more requests, including for words you never tap, so your monthly translations run out sooner. Turning it on asks you to confirm.</p>
                </HelpButton>
            </LabelRow>
            <SwitchRow
                checked={ turbo_mode }
                labelledby="turbo-mode-label"
                describedby="turbo-mode-help"
                on_toggle={ () => {
                    if( turbo_mode ) set_turbo_mode( false )
                    else turbo_dialog_ref.current.showModal()
                } }
            >
                Looks up words before you tap them. Uses up your month faster.
            </SwitchRow>
        </Section>

        { me?.is_owner && <Section>
            <LabelRow><Label as="span">People</Label></LabelRow>
            <Button icon={ <Users strokeWidth={ 1.5 } /> } onClick={ () => navigate( `/people` ) }>Invite and manage people</Button>
        </Section> }

        <Divider />

        <Section>
            <LabelRow><Label as="span">Maintenance</Label></LabelRow>
            <ButtonRow>
                <Button icon={ <Download strokeWidth={ 1.5 } /> } onClick={ handle_force_update } disabled={ forcing_update }>
                    { forcing_update ? `Updating…` : `Update the app` }
                </Button>
                <Button variant="danger" icon={ <Trash2 strokeWidth={ 1.5 } /> } onClick={ handle_clear_cache }>
                    Delete saved translations
                </Button>
                <Button variant="danger" icon={ <LogOut strokeWidth={ 1.5 } /> } onClick={ handle_sign_out }>
                    Sign out
                </Button>
            </ButtonRow>
        </Section>

        <VersionLine>Version: { APP_VERSION }</VersionLine>

        { confirm_element }
        <TurboDialog
            ref={ turbo_dialog_ref }
            aria-labelledby="turbo-confirm-title"
            aria-describedby="turbo-confirm-description"
        >
            <TurboTitle id="turbo-confirm-title">Turn on Turbo Mode?</TurboTitle>
            <p id="turbo-confirm-description">
                It looks up the words on your screen, and twice as many after them, before you tap them.
                Most of them you will never tap, so your monthly translations run out sooner.
            </p>
            <ButtonRow style={ { justifyContent: `flex-end` } }>
                <Button autoFocus onClick={ () => turbo_dialog_ref.current.close() }>Cancel</Button>
                <Button variant="primary" onClick={ () => {
                    set_turbo_mode( true )
                    turbo_dialog_ref.current.close()
                } }
                >Turn on</Button>
            </ButtonRow>
        </TurboDialog>
    </Modal>

}
