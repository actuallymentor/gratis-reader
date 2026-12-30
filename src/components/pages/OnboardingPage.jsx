import { Fragment, useState } from 'react'
import { flushSync } from 'react-dom'
import { useNavigate } from 'react-router-dom'
import styled, { css } from 'styled-components'
import { AlertTriangle, BookOpen, Code, Loader2, Pause, Play } from 'lucide-react'
import { Button, IconButton } from '../atoms/Button.jsx'
import use_attention from '../../hooks/use_attention.js'
import { HeroArt, LevelArt, PeekArt, ShelfArt } from '../molecules/LandingArt.jsx'
import TryIt from '../molecules/TryIt.jsx'
import { join } from '../../modules/api.js'
import { use_settings_store } from '../../stores/settings_store.js'

/* ===============================
// Layout
// =============================== */

const Page = styled.div`
    min-height: 100dvh;
    display: flex;
    flex-direction: column;
`

// Shared content width: header, hero, sections, separators and footer all align to it
const Width = styled.div`
    width: 100%;
    max-width: 72rem;
    margin: 0 auto;
    padding: 0 var(--space-m);

    @media (min-width: 600px) { padding: 0 var(--space-xl); }
`

const Header = styled( Width )`
    display: flex;
    align-items: center;
    justify-content: space-between;
    min-height: 4rem;
`

const Brand = styled.span`
    display: inline-flex;
    align-items: center;
    gap: var(--space-s);
    font-family: var(--font-heading);
    font-size: 1.125rem;

    svg { width: 1.25rem; height: 1.25rem; color: var(--link); }
`

const HeaderLink = styled.a`
    display: inline-flex;
    align-items: center;
    gap: 0.4em;
    min-height: 2.75rem;
    padding: 0 var(--space-xs);
    color: var(--text-muted);
    font-size: 0.9375rem;
    text-decoration: none;

    svg { width: 1rem; height: 1rem; }
    &:hover { color: var(--text); text-decoration: underline; }
`

/* ===============================
// Hero
// =============================== */

// Mobile: centered introduction with a compact inset artwork above it. Desktop: text | artwork.
const Hero = styled( Width )`
    display: grid;
    gap: var(--space-xl);
    padding-top: var(--space-l);
    padding-bottom: var(--space-3xl);

    @media (min-width: 880px) {
        grid-template-columns: minmax( 0, 1fr ) minmax( 0, 1fr );
        align-items: center;
        gap: var(--space-3xl);
        padding-top: var(--space-2xl);
        padding-bottom: 5rem;
    }
`

const HeroText = styled.div`
    display: flex;
    flex-direction: column;
    align-items: center;
    text-align: center;

    @media (min-width: 880px) {
        align-items: flex-start;
        text-align: left;
    }
`

const HeroArtwork = styled.div`
    position: relative;
    order: -1;
    width: 100%;
    max-width: 16rem;
    margin: 0 auto;

    @media (min-width: 880px) {
        order: 0;
        max-width: 30rem;
    }
`

// Quiet corner control that stops every illustration on the page
const MotionToggle = styled.div`
    position: absolute;
    right: 0;
    bottom: 0;

    @media (prefers-reduced-motion: reduce) { display: none; }
`

const Headline = styled.h1`
    font-size: clamp( 2.25rem, 1.4rem + 3.2vw, 3.5rem );
    line-height: 1.12;
    letter-spacing: -0.01em;
    max-width: 14ch;

    @media (min-width: 880px) { max-width: 16ch; }
`

// Marker-style highlight: keeps body text colour, so contrast is unaffected by the accent
const Mark = styled.span`
    background: linear-gradient( transparent 58%, var(--accent-light) 58%, var(--accent-light) 92%, transparent 92% );
    box-decoration-break: clone;
    -webkit-box-decoration-break: clone;
`

const Lede = styled.p`
    margin-top: var(--space-m);
    max-width: 34rem;
    color: var(--text-muted);
    font-size: clamp( 1.0625rem, 1rem + 0.35vw, 1.25rem );
    line-height: 1.5;
`

/* ===============================
// Invitation form
// =============================== */

const Form = styled.form`
    width: 100%;
    max-width: 28rem;
    margin-top: var(--space-xl);
    padding: var(--space-l);
    background: var(--bg-surface);
    border: 1px solid var(--border);
    border-radius: var(--radius-l);
    box-shadow: var(--shadow-l);
    text-align: left;
`

const Label = styled.label`
    display: block;
    margin-bottom: var(--space-xs);
    font-size: 0.9rem;
    font-weight: 500;
`

const Input = styled.input`
    width: 100%;
    min-height: 2.75rem;
    padding: var(--space-s) var(--space-m);
    border: 1px solid ${ p => p.$invalid ? `var(--danger)` : `var(--border)` };
    border-radius: var(--radius-m);
    background: var(--field-bg);
    color: var(--text);
    font: inherit;
    font-size: 0.95rem;
    transition: border-color var(--duration-press) ease;

    &:focus-visible { border-color: ${ p => p.$invalid ? `var(--danger)` : `var(--accent)` }; }
    &::placeholder { color: var(--text-muted); }
`

const FieldError = styled.p`
    display: flex;
    align-items: flex-start;
    gap: var(--space-xs);
    margin-top: var(--space-s);
    padding: var(--space-s) var(--space-m);
    border-radius: var(--radius-m);
    background: var(--danger-tint);
    color: var(--danger);
    font-size: 0.85rem;
    line-height: 1.4;

    svg { width: 1rem; height: 1rem; flex-shrink: 0; margin-top: 0.1rem; }
`

const FormFooter = styled.div`
    display: flex;
    align-items: center;
    justify-content: space-between;
    flex-wrap: wrap;
    gap: var(--space-m);
    margin-top: var(--space-m);
`

const HelpText = styled.p`
    flex: 1 1 12rem;
    font-size: 0.85rem;
    color: var(--text-muted);
    line-height: 1.5;
`

const Spinner = styled( Loader2 )`
    animation: spin 1s linear infinite;
`

/* ===============================
// Feature sections
// =============================== */

// Thin rule across the full content width
const Rule = styled.hr`
    border: 0;
    border-top: 1px solid var(--border);
`

// Desktop alternates text and artwork sides; mobile stacks text first, artwork after
const Section = styled.section`
    display: grid;
    gap: var(--space-l);
    padding: var(--space-3xl) 0;
    align-items: center;

    @media (min-width: 880px) {
        grid-template-columns: minmax( 0, 1fr ) minmax( 0, 1fr );
        gap: var(--space-3xl);
        padding: 5rem 0;

        ${ p => p.$flip && css`& > :first-child { order: 2; }` }
    }
`

const TryItSection = styled.section`
    padding: var(--space-3xl) 0;
`

const SectionText = styled.div`
    max-width: 30rem;
`

const SectionArt = styled.div`
    width: 100%;
    max-width: 22rem;

    @media (min-width: 880px) {
        max-width: 26rem;
        justify-self: center;
    }
`

const SectionTitle = styled.h2`
    font-size: clamp( 1.5rem, 1.1rem + 1.4vw, 2.125rem );
    line-height: 1.2;
`

const SectionBody = styled.p`
    margin-top: var(--space-m);
    color: var(--text-muted);
    line-height: 1.6;
    max-width: 65ch;
`

const Footer = styled( Width )`
    display: flex;
    align-items: center;
    justify-content: space-between;
    flex-wrap: wrap;
    gap: var(--space-s) var(--space-l);
    margin-top: auto;
    padding-top: var(--space-l);
    padding-bottom: var(--space-l);
    color: var(--text-muted);
    font-size: 0.875rem;
`

const SECTIONS = [
    {
        title: `Rewritten, not just translated`,
        body: `Each sentence is rewritten for your level, from first words to fluent. Simpler vocabulary and grammar while you learn, the full texture once you are ready for it.`,
        Art: LevelArt,
    },
    {
        title: `Tap a word, hold a sentence`,
        body: `Tap a word for its meaning. Hold a sentence to see the original. Hold the original to have the translation explained.`,
        Art: PeekArt,
    },
    {
        title: `Your own shelf`,
        body: `Add any EPUB or open one of 1,857 free classics. Your books stay on this device; only the text you read is sent to be translated. Readers share translations, stored without the original text.`,
        Art: ShelfArt,
    },
]

// People paste the whole link, or only the code at its end
const read_code = pasted => ( pasted.match( /invite=([^&\s]+)/ )?.[1] || pasted ).trim()

const JOIN_ERRORS = {
    not_invited: `We don't know this invitation. Check that you pasted all of it, or ask for a new one.`,
    switched_off: `This invitation is switched off. Ask the person who sent it to switch it on again.`
}
// Only an answer from the server has a status
const explain_error = ( { code, status } ) => JOIN_ERRORS[code]
    || ( status ? `Something went wrong on our side. Try again in a minute.` : `No connection. Check your internet and try again.` )

// A per-viewer convenience: storage may be unavailable, so every access is guarded
const MOTION_PAUSED_KEY = `landing-artwork-paused`
const read_motion_paused = () => {
    try {
        return localStorage.getItem( MOTION_PAUSED_KEY ) === `1`
    } catch {
        return false
    }
}
const save_motion_paused = paused => {
    try {
        localStorage.setItem( MOTION_PAUSED_KEY, paused ? `1` : `0` )
    } catch {
        // Not remembered, still applied for this visit
    }
}

export default function OnboardingPage() {

    const navigate = useNavigate()
    const set_me = use_settings_store( state => state.set_me )
    const [ invitation, set_invitation ] = useState( `` )
    const [ loading, set_loading ] = useState( false )
    const [ error, set_error ] = useState( null )

    const open_invitation = async event => {

        event.preventDefault()
        const code = read_code( invitation )
        if( loading || !code ) return

        set_loading( true )
        set_error( null )

        try {
            const me = await join( code )
            // Signing in makes this page redirect to the library. Let that finish first, or it would undo the next line.
            flushSync( () => set_me( me ) )
            navigate( me.start ? `/welcome` : `/library`, { replace: true } )
        } catch ( failure ) {
            set_error( explain_error( failure ) )
            set_loading( false )
        }

    }

    // Looping artwork gets a pause control, remembered in this browser
    const [ motion_paused, set_motion_paused ] = useState( read_motion_paused )
    const toggle_motion = () => {
        save_motion_paused( !motion_paused )
        set_motion_paused( !motion_paused )
    }

    // Open is the next important action once something is pasted and typing has paused
    const attention = use_attention( !!invitation.trim() && !error && !loading, invitation )

    return <Page>

        <Header as="header">
            <Brand>
                <BookOpen strokeWidth={ 1.5 } aria-hidden="true" />
                Gratis Reader
            </Brand>
            <HeaderLink href="https://github.com/actuallymentor/gratis-reader" target="_blank" rel="noopener noreferrer">
                <Code strokeWidth={ 1.5 } aria-hidden="true" />
                Source
            </HeaderLink>
        </Header>

        <main>

            <Hero>

                <HeroText>

                    <Headline>Read any book in <Mark>the language you&apos;re learning</Mark></Headline>
                    <Lede>Every sentence rewritten for your level. Tap a word for its meaning, hold a sentence for the original.</Lede>

                    <Form onSubmit={ open_invitation } noValidate aria-label="Open your invitation">

                        <Label htmlFor="invitation">Invitation</Label>
                        <Input
                            id="invitation"
                            autoComplete="off"
                            autoCapitalize="none"
                            spellCheck={ false }
                            placeholder="Paste your link or code"
                            value={ invitation }
                            $invalid={ !!error }
                            aria-invalid={ !!error }
                            aria-describedby={ error ? `invitation-error` : `invitation-help` }
                            onChange={ e => {
                                set_invitation( e.target.value )
                                set_error( null )
                            } }
                            disabled={ loading }
                        />
                        { error && <FieldError id="invitation-error" role="alert">
                            <AlertTriangle strokeWidth={ 1.5 } aria-hidden="true" />
                            { error }
                        </FieldError> }

                        <FormFooter>
                            <HelpText id="invitation-help">Gratis Reader is by invitation.</HelpText>
                            <Button type="submit" variant="primary" attention={ attention } disabled={ loading || !invitation.trim() } icon={ loading ? <Spinner strokeWidth={ 1.5 } /> : null }>
                                { loading ? `Opening…` : `Open` }
                            </Button>
                        </FormFooter>

                    </Form>

                </HeroText>

                <HeroArtwork>
                    <HeroArt paused={ motion_paused } />
                    <MotionToggle>
                        <IconButton
                            label={ motion_paused ? `Play animations` : `Pause animations` }
                            icon={ motion_paused ? <Play strokeWidth={ 1.5 } /> : <Pause strokeWidth={ 1.5 } /> }
                            onClick={ toggle_motion }
                        />
                    </MotionToggle>
                </HeroArtwork>

            </Hero>

            <Width>
                <Rule />
                <TryItSection aria-labelledby="try-it">
                    <SectionTitle id="try-it">Try it</SectionTitle>
                    <SectionBody>This is Frankenstein, in Spanish. Tap a word for its meaning, hold a sentence for the original, or pick another level.</SectionBody>
                    <TryIt />
                </TryItSection>
                { SECTIONS.map( ( { title, body, Art }, index ) => <Fragment key={ title }>
                    <Rule />
                    <Section $flip={ index % 2 === 0 } aria-labelledby={ `feature-${ index }` }>
                        <SectionText>
                            <SectionTitle id={ `feature-${ index }` }>{ title }</SectionTitle>
                            <SectionBody>{ body }</SectionBody>
                        </SectionText>
                        <SectionArt><Art paused={ motion_paused } /></SectionArt>
                    </Section>
                </Fragment> ) }
                <Rule />
            </Width>

        </main>

        <Footer as="footer">
            <span>Free and open source, MIT licensed.</span>
        </Footer>

    </Page>

}
