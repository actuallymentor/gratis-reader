import { create } from 'zustand'
import { persist } from 'zustand/middleware'
import { apply_theme } from '../modules/theme.js'

/**
 * Global app settings, persisted to localStorage
 */
export const use_settings_store = create(
    persist(
        ( set ) => ( {

            // Who is signed in: { name, is_owner, left } or null. The session itself is a cookie scripts can't
            // see, so this copy is what lets saved books open offline.
            me: null,
            turbo_mode: false,

            // Display
            font_size: 18,
            font_family: `Nunito`,
            // Follows the device until the reader picks a theme
            theme: `system`,

            // Language
            last_language: `Spanish`,
            last_level: `a2`,

            // Actions
            set_me: ( me ) => set( { me } ),
            set_turbo_mode: ( turbo_mode ) => set( { turbo_mode } ),
            set_font_size: ( font_size ) => set( { font_size } ),
            set_font_family: ( font_family ) => set( { font_family } ),
            set_theme: ( theme ) => {
                apply_theme( theme )
                set( { theme } )
            },
            set_last_language: ( last_language ) => set( { last_language } ),
            set_last_level: ( last_level ) => set( { last_level } ),

        } ),
        {
            name: `settings-storage`,
            version: 3,
            migrate: ( { api_key, ...state } ) => ( {
                ...state,
                // Keep a stored theme: "light" may be a deliberate choice. Only missing values follow the device.
                theme: state.theme || `system`,
                // Readers from before invitations used their own key. They keep their books; new translations need an invitation.
                me: state.me || ( api_key ? { name: ``, is_owner: false } : null )
            } ),
            partialize: ( state ) => ( {
                me: state.me,
                turbo_mode: state.turbo_mode,
                font_size: state.font_size,
                font_family: state.font_family,
                theme: state.theme,
                last_language: state.last_language,
                last_level: state.last_level,
            } )
        }
    )
)
