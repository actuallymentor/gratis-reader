import { create } from 'zustand'

/**
 * Whether new translations are possible right now. Not persisted: every visit starts hopeful.
 * `stopped` is null or one of: limit_reached, switched_off, not_invited, out_of_credit
 */
export const use_service_store = create( set => ( {
    stopped: null,
    set_stopped: stopped => set( { stopped } ),
    // "Try again" clears the reason; the next request finds out whether it still holds
    try_again: () => set( { stopped: null } ),
    // Changes when saved translations are deleted, so an open page asks for its own again
    cleared_at: 0,
    mark_cleared: () => set( { cleared_at: Date.now() } )
} ) )
