import { Component, lazy, Suspense, useEffect, useState } from 'react'
import { Routes as RouterRoutes, Route, Navigate, useLocation, useNavigate, useParams } from 'react-router-dom'
import styled from 'styled-components'
import toast from 'react-hot-toast'

import LibraryPage from '../components/pages/LibraryPage.jsx'

// The library is the landing page; the reader (with epub parsing and markdown) and onboarding load on demand
const OnboardingPage = lazy( () => import( `../components/pages/OnboardingPage.jsx` ) )
const WelcomePage = lazy( () => import( `../components/pages/WelcomePage.jsx` ) )
const PeoplePage = lazy( () => import( `../components/pages/PeoplePage.jsx` ) )

// The reader chunk is fetched while the browser is idle after the first paint. Once loaded it
// renders directly: suspending a route on navigation costs far more than the download itself.
const load_reader = () => import( `../components/pages/ReaderPage.jsx` )
let reader_module = null
const prefetch_reader = () => load_reader().then( module => {
    reader_module = module
} ).catch( () => {} )
const LazyReaderPage = lazy( load_reader )

// Every book gets a fresh reader: chapter index, content and caches never leak between books
const BookReader = () => {
    const { book_id } = useParams()
    // Chosen once: switching from the lazy wrapper to the loaded module mid-read would remount the reader
    const [ Reader ] = useState( () => reader_module?.default || LazyReaderPage )
    return <Reader key={ book_id } />
}

// A lazy chunk that fails to download (stale deploy, flaky network) is recovered by reloading once;
// React caches the rejected import, so re-rendering alone would never retry it.
const RELOAD_FLAG = `chunk_reload_attempted`
class ChunkErrorBoundary extends Component {
    state = { failed: false }
    static getDerivedStateFromError() {
        return { failed: true }
    }
    componentDidCatch( error ) {
        if( sessionStorage.getItem( RELOAD_FLAG ) ) return
        sessionStorage.setItem( RELOAD_FLAG, `1` )
        window.location.reload()
        void error
    }
    render() {
        if( !this.state.failed ) return this.props.children
        return <AuthLoadingContainer>
            <AuthLoadingPanel>
                <AuthLoadingText>Could not load this page. <a href={ window.location.href }>Try again</a></AuthLoadingText>
            </AuthLoadingPanel>
        </AuthLoadingContainer>
    }
}
import { fetch_me, join } from '../modules/api.js'
import { use_confirm } from '../components/molecules/ConfirmModal.jsx'
import { use_settings_store } from '../stores/settings_store.js'

const AuthLoadingContainer = styled.div`
    min-height: 100dvh;
    display: flex;
    align-items: center;
    justify-content: center;
    padding: var(--space-xl);
`

const AuthLoadingPanel = styled.div`
    width: 100%;
    max-width: 360px;
    padding: var(--space-xl);
    background: var(--bg-surface);
    border: 1px solid var(--border);
    border-radius: var(--radius-l);
    box-shadow: var(--shadow-m);
    text-align: center;
`

const Spinner = styled.div`
    width: 36px;
    height: 36px;
    margin: 0 auto var(--space-m);
    border: 3px solid var(--border);
    border-top-color: var(--accent);
    border-radius: 50%;
    animation: spin 0.8s linear infinite;

    @keyframes spin {
        to { transform: rotate(360deg); }
    }
`

const AuthLoadingText = styled.p`
    color: var(--text-muted);
`

// Invitations sit behind the #, which browsers never send to a server or into its logs
const invitation_in = hash => new URLSearchParams( hash.replace( /^#/, `` ) ).get( `invite` )?.trim() || null

const JOIN_ERRORS = {
    not_invited: `This invitation no longer works. Ask for a new link.`,
    switched_off: `This invitation is switched off.`
}

const Joining = () => <AuthLoadingContainer>
    <AuthLoadingPanel role="status" aria-live="polite" aria-busy="true">
        <Spinner aria-hidden="true" />
        <AuthLoadingText>Opening your invitation…</AuthLoadingText>
    </AuthLoadingPanel>
</AuthLoadingContainer>

export default function Routes() {

    // Warm the reader once the library (or the welcome page) has painted
    useEffect( () => {
        const schedule = window.requestIdleCallback || ( callback => setTimeout( callback, 1_000 ) )
        schedule( prefetch_reader )
    }, [] )

    const { hash } = useLocation()
    const navigate = useNavigate()
    const me = use_settings_store( state => state.me )
    const set_me = use_settings_store( state => state.set_me )
    const invitation = invitation_in( hash )
    const [ confirm_element, confirm ] = use_confirm()

    // Refresh what the server knows about this reader. When it can't say, saved books stay open.
    useEffect( () => {
        if( me && !invitation ) fetch_me().then( set_me ).catch( () => {} )
        // Once per visit: `me` changing is the result, not a reason to ask again
    }, [] )

    useEffect( () => {

        if( !invitation ) return
        let cancelled = false

        const open = async () => {
            const joined = await join( invitation )
            if( cancelled || !joined.signed_in_as ) return joined
            const switches = await confirm( {
                title: `Open this invitation?`,
                body: <p>You are signed in as { joined.signed_in_as }. This link is for someone else. If you open it, you read as that person here and need your own link to come back.</p>,
                confirm_label: `Open it`
            } )
            return switches ? join( invitation, { replace: true } ) : null
        }

        open().then( joined => {
            if( cancelled ) return
            if( !joined ) return navigate( `/library`, { replace: true } )
            // A second device of the same person already has a library: only the first opening shows the gift
            set_me( joined )
            navigate( joined.start && !me ? `/welcome` : `/library`, { replace: true } )
        } ).catch( error => {
            if( cancelled ) return
            toast.error( JOIN_ERRORS[error.code] || `Could not open the invitation. Check your connection and open the link again.` )
            navigate( me ? `/library` : `/`, { replace: true } )
        } )

        return () => {
            cancelled = true
        }
    }, [ invitation ] )

    if( invitation ) return <><Joining />{ confirm_element }</>

    const signed_in = page => me ? page : <Navigate to="/" replace />

    return <ChunkErrorBoundary><Suspense fallback={ null }><RouterRoutes>

        <Route path="/" element={ me ? <Navigate to="/library" replace /> : <OnboardingPage /> } />
        <Route path="/library" element={ signed_in( <LibraryPage /> ) } />
        <Route path="/welcome" element={ signed_in( <WelcomePage /> ) } />
        <Route path="/read/:book_id" element={ signed_in( <BookReader /> ) } />
        <Route path="/people" element={ me?.is_owner ? <PeoplePage /> : <Navigate to="/" replace /> } />

        { /* Unknown addresses go home */ }
        <Route path="*" element={ <Navigate to="/" replace /> } />

    </RouterRoutes></Suspense></ChunkErrorBoundary>

}
