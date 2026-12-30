import { DurableObject } from 'cloudflare:workers'
import { DEFAULT_MODEL } from './open_router.js'

export const MONTHLY_LIMIT_USD = 3
// One reader's paid requests at the same time: enough for two devices, and the most that can go over the limit
const MAX_RUNNING = 10
const RUNNING_MS = 40_000

const month_of = date => date.toISOString().slice( 0, 7 )
const random_code = () => btoa( String.fromCharCode( ...crypto.getRandomValues( new Uint8Array( 16 ) ) ) )
    .replaceAll( `+`, `-` ).replaceAll( `/`, `_` ).replaceAll( `=`, `` )

/**
 * One-way fingerprint for invitation codes and shared translations
 * @param {string} text
 * @returns {Promise<string>} Hex SHA-256
 */
export const fingerprint = async text => {
    const digest = await crypto.subtle.digest( `SHA-256`, new TextEncoder().encode( text ) )
    return [ ...new Uint8Array( digest ) ].map( byte => byte.toString( 16 ).padStart( 2, `0` ) ).join( `` )
}

/**
 * The app's single small database: who may read, what they spent, shared translations and reading places.
 * One object for everyone, so a limit check always sees the latest spend.
 */
export class Ledger extends DurableObject {

    constructor( ctx, env ) {
        super( ctx, env )
        this.sql = ctx.storage.sql
        this.sql.exec( `
            CREATE TABLE IF NOT EXISTS people (
                id INTEGER PRIMARY KEY, name TEXT NOT NULL, code_hash TEXT NOT NULL UNIQUE,
                is_owner INTEGER NOT NULL DEFAULT 0, is_off INTEGER NOT NULL DEFAULT 0,
                start TEXT, joined_at TEXT, last_read_at TEXT
            );
            CREATE TABLE IF NOT EXISTS spend (
                person_id INTEGER NOT NULL, month TEXT NOT NULL,
                usd REAL NOT NULL DEFAULT 0, extra_usd REAL NOT NULL DEFAULT 0,
                PRIMARY KEY ( person_id, month )
            );
            -- Keys are fingerprints of the source sentence and its paragraph: no original text is stored
            CREATE TABLE IF NOT EXISTS shared ( key TEXT PRIMARY KEY, value TEXT NOT NULL ) WITHOUT ROWID;
            CREATE TABLE IF NOT EXISTS places (
                person_id INTEGER NOT NULL, book_id TEXT NOT NULL, place TEXT NOT NULL, read_at TEXT NOT NULL,
                PRIMARY KEY ( person_id, book_id )
            );
            -- One row per paid request that has not been billed yet. In memory it would be lost whenever Cloudflare rests the ledger.
            CREATE TABLE IF NOT EXISTS running ( person_id INTEGER NOT NULL, started INTEGER NOT NULL );
            CREATE TABLE IF NOT EXISTS settings ( key TEXT PRIMARY KEY, value TEXT NOT NULL );
        ` )
    }

    one( query, ...values ) {
        return this.sql.exec( query, ...values ).toArray()[0]
    }

    spend_of( person_id ) {
        return this.one( `SELECT usd, extra_usd FROM spend WHERE person_id = ? AND month = ?`, person_id, month_of( new Date() ) )
            || { usd: 0, extra_usd: 0 }
    }

    // --- Readers ---

    // The owner's own invitation is a deploy secret, so a new installation needs no first account
    claim_owner( code_hash ) {
        const owner = this.one( `SELECT id FROM people WHERE is_owner = 1` )
        if( owner ) this.sql.exec( `UPDATE people SET code_hash = ? WHERE id = ?`, code_hash, owner.id )
        else this.sql.exec( `INSERT INTO people ( name, code_hash, is_owner ) VALUES ( ?, ?, 1 )`, `You`, code_hash )
    }

    /**
     * Looks a reader up by their invitation
     * @returns {Object|null} { id, name, is_owner, is_off, start, left } where `left` is the unspent share of this month, 0 to 1
     */
    reader( code_hash ) {
        const person = this.one( `SELECT * FROM people WHERE code_hash = ?`, code_hash )
        if( !person ) return null
        const { usd, extra_usd } = this.spend_of( person.id )
        const limit = MONTHLY_LIMIT_USD + extra_usd
        return {
            id: person.id,
            name: person.name,
            is_owner: !!person.is_owner,
            is_off: !!person.is_off,
            start: person.start ? JSON.parse( person.start ) : null,
            left: Math.max( 0, 1 - usd / limit )
        }
    }

    join( code_hash ) {
        this.sql.exec( `UPDATE people SET joined_at = COALESCE( joined_at, ? ) WHERE code_hash = ?`, new Date().toISOString(), code_hash )
        return this.reader( code_hash )
    }

    /** Everything a paid request needs, in one trip: the reader, the model and what is already translated */
    open( code_hash, keys ) {
        const reader = this.reader( code_hash )
        if( !reader || reader.is_off ) return { reader }
        const shared = {}
        keys.forEach( key => {
            const row = this.one( `SELECT value FROM shared WHERE key = ?`, key )
            if( row ) shared[key] = row.value
        } )
        return { reader, model: this.model(), shared }
    }

    /**
     * Asks permission for one paid request. The bill only comes with the answer, so without this
     * many requests at once would all see the same money left.
     * @returns {string|null} Why not: `limit_reached`, `busy`, or null to go ahead
     */
    begin( person_id ) {
        const { usd, extra_usd } = this.spend_of( person_id )
        if( usd >= MONTHLY_LIMIT_USD + extra_usd ) return `limit_reached`
        // Requests that never reported back are forgotten
        this.sql.exec( `DELETE FROM running WHERE started < ?`, Date.now() - RUNNING_MS )
        if( this.one( `SELECT COUNT(*) AS count FROM running WHERE person_id = ?`, person_id ).count >= MAX_RUNNING ) return `busy`
        this.sql.exec( `INSERT INTO running ( person_id, started ) VALUES ( ?, ? )`, person_id, Date.now() )
        return null
    }

    /** Books the cost of one answer and shares its translations. Runs even when the reader has already left. */
    settle( person_id, cost, shared = {} ) {
        this.sql.exec( `DELETE FROM running WHERE rowid = ( SELECT rowid FROM running WHERE person_id = ? ORDER BY started LIMIT 1 )`, person_id )
        const now = new Date()
        this.sql.exec( `
            INSERT INTO spend ( person_id, month, usd ) VALUES ( ?, ?, ? )
            ON CONFLICT DO UPDATE SET usd = usd + excluded.usd
        `, person_id, month_of( now ), cost )
        this.sql.exec( `UPDATE people SET last_read_at = ? WHERE id = ?`, now.toISOString(), person_id )
        Object.entries( shared ).forEach( ( [ key, value ] ) =>
            this.sql.exec( `INSERT OR REPLACE INTO shared ( key, value ) VALUES ( ?, ? )`, key, value )
        )
    }

    // --- Reading places ---

    places( person_id ) {
        return this.sql.exec( `SELECT place FROM places WHERE person_id = ? ORDER BY read_at DESC LIMIT 200`, person_id )
            .toArray().map( row => JSON.parse( row.place ) )
    }

    // The latest reading wins, also when an offline device reports late
    save_place( person_id, place ) {
        this.sql.exec( `
            INSERT INTO places ( person_id, book_id, place, read_at ) VALUES ( ?, ?, ?, ? )
            ON CONFLICT DO UPDATE SET place = excluded.place, read_at = excluded.read_at WHERE excluded.read_at > read_at
        `, person_id, place.book_id, JSON.stringify( place ), place.last_read_at )
    }

    // --- Owner ---

    model() {
        return this.one( `SELECT value FROM settings WHERE key = 'model'` )?.value || DEFAULT_MODEL
    }

    set_model( model ) {
        this.sql.exec( `INSERT OR REPLACE INTO settings ( key, value ) VALUES ( 'model', ? )`, model )
    }

    people() {
        const people = this.sql.exec( `SELECT * FROM people ORDER BY is_owner DESC, name COLLATE NOCASE` ).toArray()
        return people.map( ( { id, name, is_owner, is_off, joined_at, last_read_at } ) => {
            const { usd, extra_usd } = this.spend_of( id )
            return { id, name, is_owner: !!is_owner, is_off: !!is_off, joined_at, last_read_at, spent: usd, limit: MONTHLY_LIMIT_USD + extra_usd }
        } )
    }

    /** @returns {Promise<string>} The invitation code. Only its fingerprint is kept, so it can't be shown again. */
    async invite( name, start ) {
        const code = random_code()
        const code_hash = await fingerprint( code )
        this.sql.exec( `INSERT INTO people ( name, code_hash, start ) VALUES ( ?, ?, ? )`, name, code_hash, start ? JSON.stringify( start ) : null )
        return code
    }

    /** Replaces someone's invitation. Every device using the old one is signed out. */
    async reinvite( id ) {
        const code = random_code()
        const code_hash = await fingerprint( code )
        this.sql.exec( `UPDATE people SET code_hash = ?, joined_at = NULL WHERE id = ? AND is_owner = 0`, code_hash, id )
        return code
    }

    set_off( id, is_off ) {
        this.sql.exec( `UPDATE people SET is_off = ? WHERE id = ? AND is_owner = 0`, is_off ? 1 : 0, id )
    }

    give_extra( id ) {
        this.sql.exec( `
            INSERT INTO spend ( person_id, month, extra_usd ) VALUES ( ?, ?, ? )
            ON CONFLICT DO UPDATE SET extra_usd = extra_usd + excluded.extra_usd
        `, id, month_of( new Date() ), MONTHLY_LIMIT_USD )
    }

}
