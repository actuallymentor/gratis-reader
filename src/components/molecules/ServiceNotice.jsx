import styled from 'styled-components'
import { CircleAlert, WifiOff } from 'lucide-react'
import { Button } from '../atoms/Button.jsx'

const Line = styled.div`
    display: flex;
    align-items: center;
    justify-content: center;
    flex-wrap: wrap;
    gap: var(--space-xs) var(--space-m);
    padding: var(--space-s) var(--space-m);
    background: var(--warning-tint);
    color: var(--warning-text);
    font-size: 0.875rem;
    line-height: 1.4;

    p { display: flex; align-items: center; gap: var(--space-s); }
    p svg { flex-shrink: 0; width: 1rem; height: 1rem; }
`

const next_month = () => {
    const now = new Date()
    return new Date( Date.UTC( now.getUTCFullYear(), now.getUTCMonth() + 1, 1 ) )
        .toLocaleDateString( `en-GB`, { day: `numeric`, month: `long`, timeZone: `UTC` } )
}

const MESSAGES = {
    offline: () => `You are offline. Pages you already read still work.`,
    failing: () => `The translator is not answering. Trying again by itself.`,
    limit_reached: () => `You used this month's new translations. They start again on ${ next_month() }.`,
    switched_off: () => `Your invitation is switched off. Pages you already read still work.`,
    not_invited: () => `New translations need an invitation. Open your invitation link on this device.`,
    out_of_credit: is_owner => is_owner
        ? `OpenRouter refused the key or is out of credit. Check openrouter.ai, then try again.`
        : `New translations are paused. Ask the person who invited you.`
}

/**
 * One calm line that says why new pages are not being translated
 * @param {Object} props
 * @param {string|null} props.reason - offline, failing, or a reason from the server
 * @param {boolean} [props.is_owner]
 * @param {Function} props.on_try_again
 */
export default function ServiceNotice( { reason, is_owner = false, on_try_again } ) {

    if( !MESSAGES[reason] ) return null
    const Icon = reason === `offline` ? WifiOff : CircleAlert

    return <Line role="status" data-service-notice={ reason }>
        <p><Icon strokeWidth={ 1.5 } aria-hidden="true" />{ MESSAGES[reason]( is_owner ) }</p>
        { reason !== `offline` && <Button onClick={ on_try_again }>Try again</Button> }
    </Line>

}
