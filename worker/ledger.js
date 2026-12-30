import { DurableObject } from 'cloudflare:workers'

/** The app's single small database: one object, strictly consistent. */
export class Ledger extends DurableObject {}
