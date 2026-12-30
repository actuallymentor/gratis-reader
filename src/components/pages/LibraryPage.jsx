import { useEffect, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import styled from 'styled-components'
import toast from 'react-hot-toast'
import { useShallow } from 'zustand/react/shallow'
import { Loader2, Menu, Trash2, WifiOff } from 'lucide-react'
import { use_library_store } from '../../stores/library_store.js'
import { use_gutenberg } from '../../hooks/use_gutenberg.js'
import { classic_author, gutenberg_id_of, use_classic_import } from '../../hooks/use_classic_import.js'
import { get_all_progress } from '../../modules/cache.js'
import { cover_url_for } from '../../modules/cover_urls.js'
import { load_places } from '../../modules/places.js'
import { LEVELS } from '../../modules/prompts.js'
import BookCard from '../molecules/BookCard.jsx'
import FileUploader from '../molecules/FileUploader.jsx'
import GutenbergSection from '../molecules/GutenbergSection.jsx'
import SettingsDrawer from '../molecules/SettingsDrawer.jsx'
import ClassicCover, { CoverTitle } from '../atoms/ClassicCover.jsx'
import ExpandingAction from '../atoms/ExpandingAction.jsx'
import ProgressBar from '../atoms/ProgressBar.jsx'
import Skeleton from '../atoms/Skeleton.jsx'
import { Button, IconButton } from '../atoms/Button.jsx'
import { use_confirm } from '../molecules/ConfirmModal.jsx'

const Page = styled.div`
    min-height: 100dvh;
    background: var(--bg);
`

const Header = styled.header`
    display: flex;
    align-items: center;
    justify-content: space-between;
    padding: var(--space-s) var(--space-m);
    border-bottom: 1px solid var(--border);
    background: var(--bg-surface);

    @media (min-width: 768px) { padding: var(--space-m) var(--space-xl); }
`

const AppTitle = styled.h1`
    font-size: 1.3em;
    color: var(--link);
`

const Content = styled.main`
    display: flex;
    flex-direction: column;
    gap: var(--space-xl);
    max-width: 1200px;
    margin: 0 auto;
    padding: var(--space-m);

    @media (min-width: 768px) { padding: var(--space-xl); }
`

const SectionRow = styled.div`
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: var(--space-m);
    margin-bottom: var(--space-s);
`

const SectionTitle = styled.h2`
    font-size: 1.25rem;
`

const Current = styled.article`
    display: grid;
    grid-template-columns: 7rem 1fr;
    gap: var(--space-m);
    padding: var(--space-m);
    border: 1px solid var(--border);
    border-radius: var(--radius-l);
    background: var(--bg-surface);

    @media (min-width: 768px) {
        grid-template-columns: 9rem 1fr;
        gap: var(--space-l);
    }
`

const CurrentCover = styled.div`
    aspect-ratio: 2 / 3;
    align-self: start;
    border-radius: var(--radius-s);
    overflow: hidden;

    > img {
        width: 100%;
        height: 100%;
        object-fit: cover;
    }
`

const CurrentInfo = styled.div`
    display: flex;
    flex-direction: column;
    gap: var(--space-s);
    min-width: 0;
`

const CurrentTitle = styled.h3`
    font-size: 1.1875rem;
    overflow: hidden;
    display: -webkit-box;
    -webkit-line-clamp: 3;
    -webkit-box-orient: vertical;
`

const CurrentDetail = styled.p`
    color: var(--text-muted);
    font-size: 0.875rem;
    line-height: 1.4;
`

const CurrentActions = styled.div`
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 0.75rem;
    margin-top: var(--space-s);

    .spin { animation: spin 1s linear infinite; }
`

const BookGrid = styled.div`
    display: grid;
    grid-template-columns: repeat(auto-fill, minmax(200px, 1fr));
    gap: var(--space-s);

    @media (min-width: 600px) { gap: var(--space-l); }

    @media (min-width: 768px) {
        grid-template-columns: repeat(auto-fill, minmax(220px, 1fr));
    }
`

const OfflineBanner = styled.div`
    display: flex;
    align-items: center;
    justify-content: center;
    gap: var(--space-xs);
    background: var(--warning-tint);
    color: var(--warning-text);
    padding: var(--space-xs) var(--space-m);
    font-size: 0.85rem;

    svg { width: 1rem; height: 1rem; }
`

const newest_first = ( a = ``, b = `` ) => b.localeCompare( a )

// "Albanian (Gheg, Kosovar)" is too long for a card
const short_language = language => language?.replace( /\s*\(.*\)$/, `` )
const describe = ( { language, level }, { before, after } = {} ) =>
    [ before, short_language( language ), LEVELS.find( ( { code } ) => code === level )?.label, after ].filter( Boolean ).join( ` · ` )

// The server keeps the place of a removed classic, for the reader's other devices. Remember the removal here,
// or it would come straight back as the book to continue.
const REMOVED_KEY = `removed-classics`
const read_removed = () => {
    try {
        return JSON.parse( localStorage.getItem( REMOVED_KEY ) ) || {}
    } catch {
        return {}
    }
}
const remember_removed = book_id => {
    try {
        localStorage.setItem( REMOVED_KEY, JSON.stringify( { ...read_removed(), [book_id]: new Date().toISOString() } ) )
    } catch {
        // Not remembered: the worst case is one book offered again
    }
}

export default function LibraryPage() {

    const navigate = useNavigate()
    const [ confirm_element, confirm ] = use_confirm()
    const { books, loading, load_books, remove_book } = use_library_store( useShallow(
        ( { books, loading, load_books, remove_book } ) => ( { books, loading, load_books, remove_book } )
    ) )
    const catalogue = use_gutenberg()
    const { import_classic, importing_id } = use_classic_import()
    const [ places, set_places ] = useState( null )
    const [ settings_open, set_settings_open ] = useState( false )
    const [ is_offline, set_is_offline ] = useState( !navigator.onLine )

    useEffect( () => {
        load_books()
    }, [ load_books ] )

    // This device's places show at once; those from other devices follow when the server answers
    useEffect( () => {
        let is_current = true
        const show = found => is_current && set_places( found )
        get_all_progress().catch( () => [] )
            .then( local => show( new Map( local.map( place => [ place.book_id, place ] ) ) ) )
            .then( load_places )
            .then( show )
        return () => {
            is_current = false
        }
    }, [] )

    // Online/offline detection
    useEffect( () => {
        const go_online = () => set_is_offline( false )
        const go_offline = () => set_is_offline( true )
        window.addEventListener( `online`, go_online )
        window.addEventListener( `offline`, go_offline )
        return () => {
            window.removeEventListener( `online`, go_online )
            window.removeEventListener( `offline`, go_offline )
        }
    }, [] )

    const confirm_removal = async book => {
        const confirmed = await confirm( {
            title: `Remove “${ book.title }”?`,
            body: <>
                <p>The book file and your reading progress are deleted from this device.</p>
                <p>Its translations stay saved, so you can read them again if you add the book back.</p>
            </>,
            acknowledgement: `I understand the book file is permanently deleted from this device`,
            confirm_label: `Remove book`
        } )
        if( !confirmed ) return
        // First: removing the book redraws the page, which then looks this up
        if( gutenberg_id_of( book.id ) ) remember_removed( book.id )
        await remove_book( book.id )
        toast.success( `Removed "${ book.title }"` )
    }

    // A place becomes the current book when its book is here, or is a classic that can be downloaded again
    const find_book = ( { book_id, last_read_at } ) => {
        const stored = books.find( ( { id } ) => id === book_id )
        if( stored ) return { ...stored, open: () => navigate( `/read/${ book_id }` ) }

        const classic = catalogue.books.find( ( { id } ) => id === gutenberg_id_of( book_id ) )
        if( !classic || read_removed()[book_id] >= last_read_at ) return null
        return { id: book_id, title: classic.title, author: classic_author( classic ), classic, open: () => import_classic( classic ) }
    }

    const is_loading = loading || !places
    const sorted_places = [ ...places?.values() || [] ].sort( ( a, b ) => newest_first( a.last_read_at, b.last_read_at ) )
    const current_place = sorted_places.find( find_book )
    const current = current_place && find_book( current_place )
    const is_opening = !!current?.classic && importing_id === current.classic.id
    const current_cover = current && cover_url_for( current )

    const other_books = books
        .filter( ( { id } ) => id !== current?.id )
        .sort( ( a, b ) => newest_first( places?.get( a.id )?.last_read_at, places?.get( b.id )?.last_read_at ) || newest_first( a.added_at, b.added_at ) )
    const has_books = other_books.length > 0

    const describe_place = ( { id } ) => {
        const place = places.get( id )
        return place && describe( place, { after: `${ Math.round( place.percent || 0 ) }%` } )
    }

    return <Page>

        { is_offline && <OfflineBanner role="status">
            <WifiOff strokeWidth={ 1.5 } aria-hidden="true" />
            Offline · showing your saved library
        </OfflineBanner> }

        <Header>
            <AppTitle>Gratis Reader</AppTitle>
            <IconButton label="Settings" icon={ <Menu strokeWidth={ 1.5 } /> } onClick={ () => set_settings_open( true ) } />
        </Header>

        <Content>

            { is_loading && <Skeleton height="13rem" /> }

            { /* The book being read */ }
            { !is_loading && current && <section aria-labelledby="continue-reading">
                <SectionRow><SectionTitle id="continue-reading">Continue reading</SectionTitle></SectionRow>
                <Current>
                    <CurrentCover>
                        { current.classic && <ClassicCover id={ current.classic.id } title={ current.title } sizes="150px" /> }
                        { !current.classic && ( current_cover ? <img src={ current_cover } alt={ current.title } /> : <CoverTitle>{ current.title }</CoverTitle> ) }
                    </CurrentCover>
                    <CurrentInfo>
                        <CurrentTitle>{ current.title }</CurrentTitle>
                        <CurrentDetail>{ describe( current_place, { before: current_place.chapter_label } ) }</CurrentDetail>
                        <ProgressBar percent={ current_place.percent } label="Book progress" />
                        <CurrentActions>
                            <Button
                                variant="primary"
                                icon={ is_opening && <Loader2 className="spin" strokeWidth={ 1.5 } aria-hidden="true" /> }
                                disabled={ is_opening }
                                onClick={ current.open }
                            >
                                { is_opening ? `Loading…` : `Continue` }
                            </Button>
                            { !current.classic && <ExpandingAction icon={ <Trash2 strokeWidth={ 1.5 } /> } label="Remove" onClick={ () => confirm_removal( current ) } /> }
                        </CurrentActions>
                    </CurrentInfo>
                </Current>
            </section> }

            { /* Everything else in the library */ }
            { !is_loading && has_books && <section aria-labelledby="your-books">
                <SectionRow>
                    <SectionTitle id="your-books">Your books</SectionTitle>
                    <FileUploader />
                </SectionRow>
                <BookGrid>
                    { other_books.map( book =>
                        <BookCard
                            key={ book.id }
                            book={ book }
                            detail={ describe_place( book ) }
                            on_delete={ () => confirm_removal( book ) }
                        />
                    ) }
                </BookGrid>
            </section> }

            { /* With no other books, adding one moves here */ }
            <GutenbergSection
                catalogue={ catalogue }
                on_read={ import_classic }
                importing_id={ importing_id }
                action={ !is_loading && !has_books && <FileUploader /> }
            />

        </Content>

        { confirm_element }

        <SettingsDrawer
            is_open={ settings_open }
            on_close={ () => set_settings_open( false ) }
            show_language={ false }
        />

    </Page>

}
