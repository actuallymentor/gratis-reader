import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { useNavigate, useParams } from 'react-router-dom'
import toast from 'react-hot-toast'
import styled from 'styled-components'
import { useShallow } from 'zustand/react/shallow'
import { ArrowLeft, ChevronLeft, ChevronRight, FileText, Languages, Menu, MessageCircleQuestion, Sprout } from 'lucide-react'
import { use_book } from '../../hooks/use_book.js'
import { use_glossary } from '../../hooks/use_glossary.js'
import { use_pages } from '../../hooks/use_pages.js'
import { use_reading_window } from '../../hooks/use_reading_window.js'
import { use_sentence_gestures } from '../../hooks/use_sentence_gestures.js'
import { use_translation } from '../../hooks/use_translation.js'
import { book_percent, chapter_list, current_entry, sentences_in } from '../../modules/chapters.js'
import { words_of } from '../../modules/glossary.js'
import { is_same_language } from '../../modules/languages.js'
import { is_unsure, load_place, newer_elsewhere, save_place } from '../../modules/places.js'
import { LEVELS } from '../../modules/prompts.js'
import { use_service_store } from '../../stores/service_store.js'
import { use_settings_store } from '../../stores/settings_store.js'
import { Button, IconButton } from '../atoms/Button.jsx'
import Modal from '../atoms/Modal.jsx'
import { SkeletonParagraph } from '../atoms/Skeleton.jsx'
import ChapterContent from '../molecules/ChapterContent.jsx'
import ComboBox from '../molecules/ComboBox.jsx'
import ExplanationPopover from '../molecules/ExplanationPopover.jsx'
import LanguagePicker from '../molecules/LanguagePicker.jsx'
import LevelMenu from '../molecules/LevelMenu.jsx'
import LevelPicker from '../molecules/LevelPicker.jsx'
import LoadError from '../molecules/LoadError.jsx'
import ServiceNotice from '../molecules/ServiceNotice.jsx'
import SettingsDrawer from '../molecules/SettingsDrawer.jsx'
import WordBubble from '../molecules/WordBubble.jsx'

const NOTHING_IN_VIEW = { sentence_ids: [], words: [], ahead_word_budget: 0 }

// --- Layout: a slim bar, one page of text, a page number ---

const Screen = styled.div`
    display: flex;
    flex-direction: column;
    height: 100dvh;
    overflow: hidden;
    background: var(--bg);
`

const TopBar = styled.header`
    position: relative;
    z-index: 10;
    display: flex;
    align-items: center;
    gap: 0.75rem;
    padding: 0.375rem var(--space-m);
    padding-top: calc(0.375rem + env(safe-area-inset-top));
    background: var(--bg-surface);
    border-bottom: 1px solid var(--border);
`

const ChapterSlot = styled.div`
    flex: 1;
    min-width: 0;
    max-width: 28rem;
    margin: 0 auto;
    overflow-wrap: anywhere;
    text-align: center;
`

const ProgressLine = styled.div`
    position: absolute;
    left: 0;
    bottom: -1px;
    height: 2px;
    background: var(--accent);
    transition: width 300ms ease;
`

// Everything inside measures itself against this box: 100cqw is exactly one page
const Paper = styled.div`
    flex: 1;
    min-height: 0;
    position: relative;
    container-type: size;
`

const Stage = styled.main`
    position: relative;
    height: 100%;
    overflow-x: auto;
    overflow-y: hidden;
    /* A swipe past the last page must not leave the book */
    overscroll-behavior-x: contain;
    scroll-snap-type: x mandatory;
    scrollbar-width: none;
    touch-action: pan-x;

    &::-webkit-scrollbar { display: none; }
`

// Text flows into columns to the right. Column plus gap is one page wide, so every page starts at a multiple of 100cqw.
const Columns = styled.div`
    --column: min(65ch, 100cqw - 3rem);
    height: 100%;
    padding: var(--space-l) calc((100cqw - var(--column)) / 2) var(--space-m);
    column-width: var(--column);
    column-gap: calc(100cqw - var(--column));
    column-fill: auto;
    /* The slider counts pixels at a 16px root; rem keeps the browser's own text size in play */
    font-size: ${ p => p.$font_size / 16 }rem;
    font-family: ${ p => p.$font_family }, system-ui, sans-serif;
    line-height: 1.8;
    letter-spacing: 0.01em;
    overflow-wrap: break-word;
    orphans: 2;
    widows: 2;
`

const SnapPoint = styled.span`
    position: absolute;
    top: 0;
    width: 100cqw;
    height: 100%;
    pointer-events: none;
    scroll-snap-align: start;
    scroll-snap-stop: always;
`

const Message = styled.div`
    max-width: 65ch;
    margin: 0 auto;
    padding: var(--space-xl) var(--space-l);
`

const NoText = styled( Message )`
    display: flex;
    flex-direction: column;
    align-items: center;
    gap: var(--space-m);
    color: var(--text-muted);
    text-align: center;

    > svg { width: 1.5rem; height: 1.5rem; color: var(--accent); }
`

const PageBar = styled.footer`
    display: flex;
    align-items: center;
    justify-content: center;
    gap: var(--space-m);
    padding: 0.375rem var(--space-m) calc(0.375rem + env(safe-area-inset-bottom));
    color: var(--text-muted);
    font-size: 0.875rem;
    font-variant-numeric: tabular-nums;

    span { min-width: 8rem; text-align: center; }
`

// --- First opening ---

const Field = styled.div`
    /* All five levels and the button fit a phone without scrolling */
    margin-bottom: 0.75rem;

    > label, > strong {
        display: block;
        margin-bottom: var(--space-xs);
        font-size: 0.9rem;
        font-weight: 500;
    }
`

const Hint = styled.p`
    color: var(--text-muted);
    font-size: 0.8125rem;
    line-height: 1.35;
`

const ModalActions = styled.div`
    display: flex;
    flex-wrap: wrap;
    justify-content: space-between;
    gap: var(--space-s);
    margin-top: 0.75rem;
`

const with_member = ( set, member ) => new Set( [ ...set, member ] )
const without_member = ( set, member ) => new Set( [ ...set ].filter( candidate => candidate !== member ) )

const use_is_online = () => {
    const [ is_online, set_is_online ] = useState( navigator.onLine )
    useEffect( () => {
        const update = () => set_is_online( navigator.onLine )
        window.addEventListener( `online`, update )
        window.addEventListener( `offline`, update )
        return () => {
            window.removeEventListener( `online`, update )
            window.removeEventListener( `offline`, update )
        }
    }, [] )
    return is_online
}

/**
 * The reader: one translated page at a time
 * @returns {JSX.Element|null}
 */
export default function ReaderPage() {

    const { book_id } = useParams()
    const navigate = useNavigate()
    const is_online = use_is_online()

    const [ reading_window, set_reading_window ] = useState( NOTHING_IN_VIEW )
    const {
        book_meta, chapters: toc, spine, current_chapter, current_chapter_content, ahead_chapters_content,
        go_to_chapter, first_text_chapter, loading, chapter_loading, chapter_error, retry_chapter,
        source_language, update_source_language, resolve_asset
    } = use_book( book_id, reading_window.ahead_word_budget )

    const { font_size, font_family, last_language, last_level, set_last_language, set_last_level, turbo_mode, me } = use_settings_store( useShallow( state => state ) )
    const { stopped, cleared_at } = use_service_store( useShallow( ( { stopped, cleared_at } ) => ( { stopped, cleared_at } ) ) )

    // Language and level belong to the book; the settings only remember the last choice for the next one
    const [ reading, set_reading ] = useState( null )
    const [ choosing, set_choosing ] = useState( false )
    const { language = null, level = null } = reading || {}

    const [ start, set_start ] = useState( null )
    const [ settings_open, set_settings_open ] = useState( false )
    const [ selection, set_selection ] = useState( null )
    const [ rested_word, set_rested_word ] = useState( null )
    const [ originals, set_originals ] = useState( () => new Set() )
    const [ explained_id, set_explained_id ] = useState( null )
    const [ rewriting, set_rewriting ] = useState( false )
    const [ saving, set_saving ] = useState( null )

    const stage_ref = useRef( null )
    const columns_ref = useRef( null )
    const overlay_open = settings_open || choosing || !!explained_id

    // The last known spot in the text, `reopened` until the page shows it, or null in a book that is new here
    const spot_ref = useRef( null )

    // --- Opening the book where it was left ---

    useEffect( () => {

        if( loading || !book_meta || !spine.length || reading || choosing ) return
        let cancelled = false

        const open_at_place = async () => {
            const place = await load_place( book_id ).catch( () => undefined )
            const has_place = Number.isInteger( place?.chapter_index )
            const chapter = has_place ? place.chapter_index : await first_text_chapter()
            if( cancelled ) return
            set_start( has_place ? place : null )
            spot_ref.current = has_place ? `reopened` : null
            go_to_chapter( chapter )
            // An invitation already chose the language, so it has a place without a chapter
            if( place ) set_reading( { language: place.language || last_language, level: place.level || last_level } )
            else set_choosing( true )
        }

        open_at_place()
        return () => {
            cancelled = true
        }

    // The last language and level are only a starting point: changing them must not reopen the book
    }, [ loading, book_meta, spine, book_id, reading, choosing, first_text_chapter, go_to_chapter ] )

    useEffect( () => {
        if( loading || book_meta ) return
        toast.error( `That book is no longer in your library` )
        navigate( `/library`, { replace: true } )
    }, [ loading, book_meta, navigate ] )

    // --- Translating what is on the page ---

    const chapter_sentences = useMemo( () => sentences_in( current_chapter_content ), [ current_chapter_content ] )
    const all_sentences = useMemo(
        () => [ ...chapter_sentences, ...ahead_chapters_content.flatMap( sentences_in ) ],
        [ chapter_sentences, ahead_chapters_content ]
    )

    // What was in view in another chapter or language must not be translated in this one
    const window_key = JSON.stringify( [ book_id, current_chapter, source_language, language, level ] )
    const in_view = reading_window.content_key === window_key ? reading_window : NOTHING_IN_VIEW

    // "Save this chapter" was asked for one language and level; trying another must not pay for the chapter again
    const saving_key = JSON.stringify( [ source_language, language, level, cleared_at ] )
    const saving_now = saving?.key === saving_key ? saving : null

    const { translations, eased, failing, translate_again, try_again } = use_translation( {
        all_sentences,
        eligible_sentence_ids: in_view.sentence_ids,
        background: saving_now?.sentences,
        target_language: language,
        level,
        source_language,
        is_online
    } )
    const glossary = use_glossary( { source_language, target_language: language, is_online } )

    const trouble = !is_online ? `offline` : stopped || ( failing ? `failing` : null )
    const sentence_by_id = useMemo( () => new Map( all_sentences.map( sentence => [ sentence.id, sentence ] ) ), [ all_sentences ] )

    // --- Pages ---

    const is_ready = !!reading && !!current_chapter_content?.elements?.length
    const content_key = is_ready ? `${ book_id }:${ current_chapter }` : null

    const open_at = useCallback( ( chapter, target ) => {
        if( chapter < 0 || chapter >= spine.length ) return
        set_start( target )
        go_to_chapter( chapter )
    }, [ spine, go_to_chapter ] )

    const { page, pages, place, turn, go_to } = use_pages( {
        stage_ref, columns_ref, content_key, start,
        reflow_keys: [ translations, originals, font_size, font_family ],
        on_past_end: () => open_at( current_chapter + 1, null ),
        on_past_start: () => open_at( current_chapter - 1, { page: `last` } )
    } )

    // A chapter without text has no pages of its own, but turning still has to work
    const turn_page = useCallback( direction => {
        if( is_ready ) return turn( direction )
        if( !chapter_loading ) open_at( current_chapter + direction, direction < 0 ? { page: `last` } : null )
    }, [ is_ready, turn, chapter_loading, open_at, current_chapter ] )

    use_reading_window( {
        content_key: window_key,
        enabled: is_ready,
        stage_ref,
        all_sentences,
        translations,
        text_size: `${ font_size } ${ font_family }`,
        on_change: set_reading_window
    } )

    const chapters = useMemo( () => chapter_list( toc, spine ), [ toc, spine ] )
    const chapter_options = useMemo( () => chapters.map( ( { label }, index ) => ( { value: String( index ), label } ) ), [ chapters ] )
    const chapter_entry = current_entry( chapters, current_chapter, current_chapter_content?.elements, place?.sentence_id )
    const chapter_label = chapters[chapter_entry]?.label || book_meta?.title || ``
    const percent = book_percent( spine, current_chapter, is_ready ? ( page + 1 ) / pages : 0 )

    const choose_chapter = value => {
        const { index, anchor } = chapters[Number( value )]
        const target = anchor ? { anchor } : null
        if( index === current_chapter ) go_to( target )
        else open_at( index, target )
    }

    // Remember the place. While a chapter loads, `place` still belongs to the previous one.
    useEffect( () => {
        if( !is_ready || !place ) return
        const { sentence_id, sentence_part, page: picture_page } = place
        if( sentence_id && Number( sentence_id.split( `:` )[1] ) !== current_chapter ) return
        // Only moving counts as reading. An old place that just opened must not get today's date and win from another device.
        const spot = JSON.stringify( [ current_chapter, sentence_id, sentence_part, picture_page, language, level ] )
        const before = spot_ref.current
        spot_ref.current = spot
        if( before === `reopened` || before === spot ) return
        save_place( { book_id, chapter_index: current_chapter, chapter_label, sentence_id, sentence_part, page: picture_page, percent, language, level, ...before ? {} : { unread: true } } ).catch( () => {} )
    }, [ is_ready, book_id, current_chapter, chapter_label, place, percent, language, level ] )

    // Back in an app that stayed open: go to where another device got in the meantime
    useEffect( () => {
        if( !is_ready ) return
        let cancelled = false
        const catch_up = async () => {
            if( document.hidden ) return
            const newer = await newer_elsewhere( book_id, () => !cancelled )
            if( !newer ) return
            spot_ref.current = `reopened`
            set_reading( { language: newer.language || language, level: newer.level || level } )
            if( newer.chapter_index === current_chapter ) go_to( newer )
            else open_at( newer.chapter_index, newer )
        }
        // The server was too slow, or out of reach, when the book opened
        if( is_unsure( book_id ) ) catch_up()
        document.addEventListener( `visibilitychange`, catch_up )
        window.addEventListener( `online`, catch_up )
        return () => {
            cancelled = true
            document.removeEventListener( `visibilitychange`, catch_up )
            window.removeEventListener( `online`, catch_up )
        }
    }, [ is_ready, book_id, current_chapter, language, level, go_to, open_at ] )

    // --- Touching the text ---

    const close_bubble = useCallback( () => {
        set_selection( null )
        set_rested_word( null )
    }, [] )

    // Whatever was open belongs to the page it was opened on
    useEffect( close_bubble, [ page, current_chapter, language, level, close_bubble ] )
    useEffect( () => set_originals( new Set() ), [ current_chapter, language, level ] )

    const describe_word = element => {
        const { sentenceId: sentence_id } = element.closest( `[data-sentence-id]` ).dataset
        const { translationWord: word, translationWordIndex: word_index } = element.dataset
        return { sentence_id, word, word_index: Number( word_index ), element }
    }
    const look_up = ( { sentence_id, word }, whole_sentence ) => {
        const sentence = { translated: translations[sentence_id], original: sentence_by_id.get( sentence_id )?.text }
        glossary.lookup( [ word ], sentence, true )
        // The next word you tap is usually in the same sentence
        if( whole_sentence ) glossary.lookup( words_of( sentence.translated ), sentence )
    }

    const show_original = sentence_id => {
        close_bubble()
        set_originals( current => with_member( current, sentence_id ) )
    }
    const show_translation = sentence_id => set_originals( current => without_member( current, sentence_id ) )
    const explain = sentence_id => {
        close_bubble()
        set_explained_id( sentence_id )
    }

    const gestures = use_sentence_gestures( {
        select_word: element => {
            const word = describe_word( element )
            set_rested_word( null )
            if( selection?.element === element ) return set_selection( null )
            set_selection( word )
            look_up( word, true )
        },
        rest_on_word: element => {
            const word = element && !selection ? describe_word( element ) : null
            set_rested_word( word )
            if( word ) look_up( word, false )
        },
        tap_original: show_translation,
        // Hold a translation to see the original; hold the original to have it explained
        hold_sentence: sentence_id => {
            if( !translations[sentence_id] ) return
            if( originals.has( sentence_id ) ) explain( sentence_id )
            else show_original( sentence_id )
        },
        tap_empty: direction => {
            if( selection ) return close_bubble()
            if( direction ) turn_page( direction )
        }
    } )

    // Turbo Mode: have the meanings ready before they are tapped
    useEffect( () => {
        if( !glossary ) return
        if( !turbo_mode || trouble || overlay_open ) return glossary.warm( [] )
        const by_sentence = {}
        in_view.words.filter( word => word.context ).forEach( word => ( by_sentence[word.sentence_id] ||= [] ).push( word ) )
        glossary.warm( Object.entries( by_sentence ).map( ( [ sentence_id, words ] ) => ( {
            words: words.map( ( { text } ) => text ), translated: words[0].context, original: sentence_by_id.get( sentence_id )?.text
        } ) ) )
    }, [ glossary, turbo_mode, trouble, overlay_open, in_view.words, sentence_by_id ] )

    // --- One sentence, easier ---

    const easier_level = LEVELS[LEVELS.findIndex( ( { code } ) => code === level ) - 1]

    const rewrite = async ( sentence_id, options ) => {
        set_rewriting( true )
        const translated = await translate_again( sentence_by_id.get( sentence_id ), options )
        set_rewriting( false )
        if( !translated ) toast.error( `That did not work. The sentence stays as it was.` )
        else close_bubble()
        return translated
    }

    // --- Keys ---

    useEffect( () => {
        const press_key = event => {
            if( overlay_open || event.altKey || event.ctrlKey || event.metaKey ) return
            // Typing in the chapter search, or using a button, is not turning a page
            if( event.target.closest( `input, textarea, select, dialog` ) ) return
            if( event.key === ` ` && event.target.closest( `button, a, [role="button"]` ) ) return
            if( event.key === `Escape` ) {
                selection?.element.focus()
                return close_bubble()
            }
            const direction = { ArrowRight: 1, PageDown: 1, ' ': event.shiftKey ? -1 : 1, ArrowLeft: -1, PageUp: -1 }[event.key]
            if( !direction ) return
            event.preventDefault()
            turn_page( direction )
        }
        window.addEventListener( `keydown`, press_key )
        return () => window.removeEventListener( `keydown`, press_key )
    }, [ overlay_open, selection, turn_page, close_bubble ] )

    // --- Rendering ---

    if( !loading && !book_meta ) return null

    const change_reading = change => {
        const next = { language: language || last_language, level: level || last_level, ...change }
        set_last_language( next.language )
        set_last_level( next.level )
        if( reading ) set_reading( next )
    }

    const start_reading = () => {
        set_choosing( false )
        set_reading( { language: last_language, level: last_level } )
    }

    const bubble_word = overlay_open ? null : selection || rested_word
    const bubble_state = bubble_word && glossary?.state_of( bubble_word.word, translations[bubble_word.sentence_id] || `` )
    const no_meaning = trouble ? `Not saved on this device` : `No meaning found`
    const explained = explained_id && sentence_by_id.get( explained_id )
    const saved_count = chapter_sentences.filter( ( { id } ) => translations[id] ).length

    return <Screen>

        <TopBar>
            <IconButton label="Back to library" icon={ <ArrowLeft strokeWidth={ 1.5 } /> } onClick={ () => navigate( `/library` ) } />
            <ChapterSlot>
                { !loading && <ComboBox
                    label="Chapter"
                    value={ String( Math.max( 0, chapter_entry ) ) }
                    options={ chapter_options }
                    on_change={ choose_chapter }
                    placeholder="Search chapters…"
                    quiet
                /> }
            </ChapterSlot>
            { reading && <LevelMenu value={ level } on_change={ next => change_reading( { level: next } ) } /> }
            <IconButton label="Settings" icon={ <Menu strokeWidth={ 1.5 } /> } onClick={ () => set_settings_open( true ) } />
            <ProgressLine role="progressbar" aria-label="Book progress" aria-valuenow={ percent } aria-valuemin={ 0 } aria-valuemax={ 100 } style={ { width: `${ percent }%` } } />
        </TopBar>

        <Paper>
            { is_ready && <Stage ref={ stage_ref } { ...gestures }>
                <Columns ref={ columns_ref } $font_size={ font_size } $font_family={ font_family }>
                    <ChapterContent
                        elements={ current_chapter_content.elements }
                        translations={ translations }
                        selection={ selection }
                        originals={ originals }
                        waiting={ !trouble }
                        resolve_asset={ resolve_asset }
                    />
                </Columns>
                { Array.from( { length: pages }, ( _, index ) => <SnapPoint key={ index } aria-hidden="true" style={ { left: `${ index * 100 }cqw` } } /> ) }
            </Stage> }

            { ( loading || chapter_loading || !reading && !chapter_error ) && <Message aria-busy="true">
                <SkeletonParagraph lines={ 4 } />
                <SkeletonParagraph lines={ 5 } />
                <SkeletonParagraph lines={ 3 } />
            </Message> }

            { chapter_error && <Message>
                <LoadError title="Couldn't load this chapter" error={ `${ chapter_error }. Try again, or go to another chapter.` } on_retry={ retry_chapter } />
            </Message> }

            { reading && current_chapter_content?.elements?.length === 0 && <NoText>
                <FileText strokeWidth={ 1.5 } aria-hidden="true" />
                <p>There is no text in this part of the book.</p>
            </NoText> }
        </Paper>

        { reading && <ServiceNotice reason={ trouble } is_owner={ me?.is_owner } on_try_again={ try_again } /> }

        <PageBar>
            <IconButton label="Previous page" icon={ <ChevronLeft strokeWidth={ 1.5 } /> } onClick={ () => turn_page( -1 ) } disabled={ current_chapter === 0 && page === 0 } />
            <span>{ is_ready ? `Page ${ page + 1 } of ${ pages }` : `` }</span>
            <IconButton label="Next page" icon={ <ChevronRight strokeWidth={ 1.5 } /> } onClick={ () => turn_page( 1 ) } disabled={ current_chapter >= spine.length - 1 && page >= pages - 1 } />
        </PageBar>

        { bubble_word && <WordBubble
            key={ `${ bubble_word.sentence_id }:${ bubble_word.word_index }` }
            anchor={ bubble_word.element }
            meaning={ bubble_state?.meaning || ( bubble_state?.loading ? `…` : no_meaning ) }
        >
            { selection && <>
                <Button icon={ <Languages strokeWidth={ 1.5 } /> } onClick={ () => show_original( selection.sentence_id ) }>Original</Button>
                { eased[selection.sentence_id] && <Button icon={ <Sprout strokeWidth={ 1.5 } /> } disabled={ rewriting } onClick={ () => rewrite( selection.sentence_id ) }>
                    { rewriting ? `Rewriting…` : `My level` }
                </Button> }
                { !eased[selection.sentence_id] && easier_level && <Button icon={ <Sprout strokeWidth={ 1.5 } /> } disabled={ rewriting || !!trouble } onClick={ () => rewrite( selection.sentence_id, { at: easier_level.code } ) }>
                    { rewriting ? `Rewriting…` : `Easier` }
                </Button> }
                <Button icon={ <MessageCircleQuestion strokeWidth={ 1.5 } /> } onClick={ () => explain( selection.sentence_id ) }>Explain</Button>
            </> }
        </WordBubble> }

        { choosing && <Modal title="Choose a language" width="30rem">
            <Field>
                <label htmlFor="first-open-language">Language you are learning</label>
                <LanguagePicker id="first-open-language" value={ last_language } on_change={ set_last_language } book_language={ source_language } />
            </Field>
            <Field>
                <strong>Your level</strong>
                <LevelPicker value={ last_level } on_change={ set_last_level } />
            </Field>
            <Hint>Tap a word for its meaning. Hold a sentence to see the original.</Hint>
            <ModalActions>
                <Button variant="quiet" icon={ <ArrowLeft strokeWidth={ 1.5 } /> } onClick={ () => navigate( `/library` ) }>Back to library</Button>
                <Button variant="primary" data-autofocus disabled={ is_same_language( source_language, last_language ) } onClick={ start_reading }>Start reading</Button>
            </ModalActions>
        </Modal> }

        <SettingsDrawer
            is_open={ settings_open }
            on_close={ () => set_settings_open( false ) }
            book={ reading && {
                language, level, source_language, update_source_language, change_reading,
                saved_count, sentence_count: chapter_sentences.length, can_save: !trouble,
                is_saving: saving_now?.chapter === current_chapter && saved_count < chapter_sentences.length && !trouble,
                save_chapter: () => set_saving( { key: saving_key, chapter: current_chapter, sentences: chapter_sentences } )
            } }
        />

        { explained && <ExplanationPopover
            sentence={ explained }
            translated={ translations[explained_id] }
            source_language={ source_language }
            target_language={ language }
            level={ level }
            glossary={ glossary }
            on_translate_again={ () => translate_again( explained, { fresh: true, at: eased[explained_id] || level } ) }
            on_close={ () => set_explained_id( null ) }
        /> }

    </Screen>

}
