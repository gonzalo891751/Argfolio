import { jsonResponse, type SyncEnv } from './sync'

export function extractBearerToken(authorizationHeader: string | null): string | null {
    if (!authorizationHeader) return null
    const [scheme, token] = authorizationHeader.trim().split(/\s+/, 2)
    if (!scheme || !token) return null
    if (scheme.toLowerCase() !== 'bearer') return null
    const normalized = token.trim()
    return normalized.length > 0 ? normalized : null
}

/**
 * Every endpoint that reads or writes personal data goes through this check.
 * Returns the 401 response to send, or null when the request may continue.
 */
export function rejectWithoutSyncToken(request: Request, env: SyncEnv): Response | null {
    const expectedToken = (env.ARGFOLIO_SYNC_TOKEN ?? '').trim()
    if (expectedToken.length === 0) {
        return jsonResponse({
            error: 'Unauthorized',
            details: 'Sync token not configured.',
            hint: 'Set ARGFOLIO_SYNC_TOKEN in Cloudflare Pages secrets.',
        }, 401)
    }

    if (extractBearerToken(request.headers.get('Authorization')) !== expectedToken) {
        return jsonResponse({
            error: 'Unauthorized',
            details: 'Missing or invalid bearer token.',
            hint: 'Send Authorization: Bearer <ARGFOLIO_SYNC_TOKEN>.',
        }, 401)
    }

    return null
}
