import { Ledger } from './ledger.js'

export { Ledger }

// Files are served by Cloudflare itself; only /api/* reaches this code (see run_worker_first)
export default {

    fetch: async ( request, env ) => {
        const { pathname } = new URL( request.url )
        if( pathname === `/api/health` ) return Response.json( { ok: true } )
        if( pathname.startsWith( `/api/` ) ) return Response.json( { error: `not_found` }, { status: 404 } )
        return env.ASSETS.fetch( request )
    }

}
