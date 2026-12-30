import { useDeferredValue, useEffect, useMemo, useRef, useState } from 'react'
import { Check, ChevronRight, SearchX } from 'lucide-react'
import styled from 'styled-components'
import { classic_book_id } from '../../hooks/use_classic_import.js'
import { use_library_store } from '../../stores/library_store.js'
import GutenbergCard from './GutenbergCard.jsx'
import GutenbergInfoModal from './GutenbergInfoModal.jsx'
import Skeleton from '../atoms/Skeleton.jsx'
import { Button } from '../atoms/Button.jsx'
import LoadError from './LoadError.jsx'

const HeaderRow = styled.div`
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: var(--space-m);
    margin-bottom: var(--space-s);
`

const SectionTitle = styled.h2`
    font-size: 1.25rem;
`

const Count = styled.span`
    color: var(--text-muted);
    font-size: 0.875rem;
`

const Filters = styled.div`
    margin-bottom: var(--space-m);
`

const SearchInput = styled.input`
    width: 100%;
    min-height: 2.5rem;
    padding: var(--space-s) var(--space-m);
    border: 1px solid var(--border);
    border-radius: var(--radius-m);
    background: var(--field-bg);
    color: var(--text);
    font: inherit;
    font-size: 0.95rem;

    &::placeholder { color: var(--text-muted); }
    &:focus-visible { border-color: var(--accent); }
`

const PillToggle = styled.button`
    background: none;
    border: none;
    color: var(--text-muted);
    font-size: 0.82em;
    cursor: pointer;
    min-height: 2.75rem;
    padding: var(--space-xs) 0;
    margin-top: var(--space-s);
    display: flex;
    align-items: center;
    gap: var(--space-xs);

    &:hover { color: var(--text); }
`

const Arrow = styled( ChevronRight )`
    width: 1rem;
    height: 1rem;
    transition: transform 0.2s var(--ease-out);
    transform: rotate( ${ p => p.$open ? `90deg` : `0deg` } );
`

const PillList = styled.div`
    display: flex;
    flex-wrap: wrap;
    /* Row gap keeps the pills' invisible 4px extensions from overlapping */
    gap: var(--space-s);
    margin-top: var(--space-xs);
`

// Active filter: tint, border and a check mark, so the state never rests on colour alone
const Pill = styled.button`
    position: relative;
    display: inline-flex;
    align-items: center;
    gap: 0.3em;
    min-height: 2.25rem;
    background: ${ p => p.$active ? `var(--accent-light)` : `var(--bg-hover)` };
    color: ${ p => p.$active ? `var(--text)` : `var(--text-muted)` };
    border: 1px solid ${ p => p.$active ? `var(--accent)` : `transparent` };
    border-radius: 999px;
    padding: var(--space-xs) var(--space-m);
    font-size: 0.8rem;
    cursor: pointer;
    transition: background var(--duration-press) ease, color var(--duration-press) ease;
    white-space: nowrap;

    svg { width: 0.875rem; height: 0.875rem; }

    /* 36px face + 4px above and below = a 44px target */
    &::before {
        content: '';
        position: absolute;
        inset: -0.25rem 0;
    }

    &:hover { background: ${ p => p.$active ? `var(--accent-light)` : `var(--border)` }; }
`

const NoResults = styled.div`
    display: flex;
    flex-direction: column;
    align-items: center;
    gap: var(--space-s);
    color: var(--text-muted);
    text-align: center;
    padding: var(--space-2xl) 0;

    > svg { width: 1.5rem; height: 1.5rem; color: var(--link); }
`

const Grid = styled.div`
    display: grid;
    grid-template-columns: repeat(auto-fill, minmax(200px, 1fr));
    gap: var(--space-s);

    @media (min-width: 600px) { gap: var(--space-l); }

    @media (min-width: 768px) {
        grid-template-columns: repeat(auto-fill, minmax(220px, 1fr));
    }
`

// Loading placeholders shaped like the cards they stand in for
const SkeletonCard = styled( Skeleton )`
    height: 7.75rem;
    border-radius: var(--radius-m);

    @media (min-width: 600px) { height: 23.75rem; }
`

const PAGE_SIZE = 24

// Strip "Category: " prefix from bookshelf names
const clean_shelf = name => name.replace( /^Category:\s*/i, `` )

/**
 * Browsable section of free classics from Project Gutenberg
 * @param {Object} props
 * @param {{ books: Array, loading: boolean, error: string|null, retry: Function }} props.catalogue - From use_gutenberg
 * @param {Function} props.on_read - Opens a catalogue entry
 * @param {number|null} props.importing_id - The classic being downloaded
 * @param {React.ReactNode} [props.action] - Shown beside the heading instead of the number of books
 */
export default function GutenbergSection( { catalogue, on_read, importing_id, action } ) {

    const { books: catalog, loading, error, retry } = catalogue
    const library_books = use_library_store( state => state.books )
    const [ info_book, set_info_book ] = useState( null )
    const [ search, set_search ] = useState( `` )
    // Keep typing responsive: the grid re-filters with the deferred value
    const deferred_search = useDeferredValue( search )
    const [ active_shelf, set_active_shelf ] = useState( null )
    const [ shelves_open, set_shelves_open ] = useState( false )

    // Deduplicated, sorted list of all bookshelves across the catalog
    const all_shelves = useMemo( () => {
        const shelf_set = new Set()
        for( const book of catalog ) {
            for( const shelf of book.bookshelves || [] ) shelf_set.add( clean_shelf( shelf ) )
        }
        return [ ...shelf_set ].sort()
    }, [ catalog ] )

    // Lower-case search fields once per catalogue instead of per keystroke
    const searchable_catalog = useMemo( () => catalog.map( book => ( {
        book,
        title: book.title?.toLowerCase() || ``,
        author: book.authors?.[0]?.name?.toLowerCase() || ``,
        summary: book.summaries?.[0]?.toLowerCase() || ``,
        shelves: ( book.bookshelves || [] ).map( clean_shelf )
    } ) ), [ catalog ] )

    // Filter by active bookshelf first, then rank by search query
    const filtered_catalog = useMemo( () => {

        // Start with bookshelf filter
        const base = active_shelf
            ? searchable_catalog.filter( entry => entry.shelves.includes( active_shelf ) )
            : searchable_catalog

        const q = deferred_search.toLowerCase().trim()
        if( !q ) return base.map( entry => entry.book )

        const title_matches = []
        const author_matches = []
        const summary_matches = []

        for( const { book, title, author, summary } of base ) {
            if( title.includes( q ) ) title_matches.push( book )
            else if( author.includes( q ) ) author_matches.push( book )
            else if( summary.includes( q ) ) summary_matches.push( book )
        }

        return [ ...title_matches, ...author_matches, ...summary_matches ]
    }, [ searchable_catalog, deferred_search, active_shelf ] )

    // Gutenberg ids already in the user's library
    const imported_ids = useMemo(
        () => new Set( library_books.map( b => b.id ) ),
        [ library_books ]
    )

    // The full list would be 1,857 cards. Draw the first few, and more as the end comes near.
    const [ drawn, set_drawn ] = useState( PAGE_SIZE )
    const end_ref = useRef( null )
    const has_more = drawn < filtered_catalog.length

    useEffect( () => set_drawn( PAGE_SIZE ), [ deferred_search, active_shelf ] )

    // Runs again after every batch: an end that is still in view then reports itself again
    useEffect( () => {
        if( !has_more ) return
        const observer = new IntersectionObserver( ( [ end ] ) => {
            if( end.isIntersecting ) set_drawn( current => current + PAGE_SIZE )
        }, { rootMargin: `800px` } )
        observer.observe( end_ref.current )
        return () => observer.disconnect()
    }, [ has_more, drawn ] )

    const header = <HeaderRow>
        <SectionTitle>Classics</SectionTitle>
        { action || catalog.length > 0 && <Count>{ catalog.length.toLocaleString( `en-US` ) } free books</Count> }
    </HeaderRow>

    if( loading ) {
        return <section>
            { header }
            <Grid aria-busy="true" aria-label="Loading the classics">
                { Array.from( { length: 6 } ).map( ( _, i ) =>
                    <SkeletonCard key={ i } />
                ) }
            </Grid>
        </section>
    }

    if( error && !catalog.length ) return <section>
        { header }
        <LoadError title="Couldn't load the classics" error={ error } on_retry={ retry } />
    </section>

    return <section>

        { header }

        <Filters>
            <SearchInput
                type="search"
                aria-label="Search the classics"
                placeholder="Search by title, author or keyword…"
                value={ search }
                onChange={ e => set_search( e.target.value ) }
            />
            { all_shelves.length > 0 && <>
                <PillToggle aria-expanded={ shelves_open } onClick={ () => set_shelves_open( !shelves_open ) }>
                    <Arrow $open={ shelves_open } strokeWidth={ 1.5 } aria-hidden="true" />
                    Browse by category{ active_shelf ? `: ${ active_shelf }` : `` }
                </PillToggle>
                { shelves_open && <PillList>
                    { all_shelves.map( shelf =>
                        <Pill
                            key={ shelf }
                            $active={ active_shelf === shelf }
                            aria-pressed={ active_shelf === shelf }
                            onClick={ () => set_active_shelf( active_shelf === shelf ? null : shelf ) }
                        >
                            { active_shelf === shelf && <Check strokeWidth={ 1.5 } aria-hidden="true" /> }
                            { shelf }
                        </Pill>
                    ) }
                </PillList> }
            </> }
        </Filters>

        { filtered_catalog.length === 0 && ( search || active_shelf ) && <NoResults>
            <SearchX strokeWidth={ 1.5 } aria-hidden="true" />
            <p>No books matching { search ? `"${ search }"` : `` }{ search && active_shelf ? ` in ` : `` }{ active_shelf || `` }</p>
            <Button onClick={ () => {
                set_search( `` )
                set_active_shelf( null )
            } }
            >
                Clear search
            </Button>
        </NoResults> }

        { filtered_catalog.length > 0 && <Grid>
            { filtered_catalog.slice( 0, drawn ).map( book =>
                <GutenbergCard
                    key={ book.id }
                    book={ book }
                    on_info={ set_info_book }
                    on_read={ on_read }
                    is_importing={ importing_id === book.id }
                    is_imported={ imported_ids.has( classic_book_id( book.id ) ) }
                />
            ) }
        </Grid> }
        { has_more && <div ref={ end_ref } aria-hidden="true" /> }

        { info_book && <GutenbergInfoModal
            book={ info_book }
            on_close={ () => set_info_book( null ) }
        /> }

    </section>

}
