import { describe, it, expect, vi, beforeEach } from 'vitest'
import { onRequest as accounts } from '../functions/api/accounts'
import { onRequest as movements } from '../functions/api/movements'
import { onRequest as syncMiddleware } from '../functions/api/sync/_middleware'

const TOKEN = 'test-token'

function fakeDb() {
    const statement = {
        bind: () => statement,
        run: vi.fn(async () => ({ success: true })),
        all: vi.fn(async () => ({ results: [{ payload_json: '{"id":"x"}' }] })),
        first: vi.fn(async () => null),
    }
    return { prepare: vi.fn(() => statement), batch: vi.fn(async () => []) }
}

type Handler = (context: never) => Promise<Response>

function call(handler: unknown, method: string, options: { auth?: string; token?: string; body?: unknown } = {}) {
    const db = fakeDb()
    const next = vi.fn(async () => new Response('next'))
    const request = new Request('https://example.test/api/resource?id=x', {
        method,
        headers: options.auth ? { Authorization: options.auth } : {},
        body: options.body ? JSON.stringify(options.body) : undefined,
    })
    const env = {
        DB: db,
        ARGFOLIO_SYNC_WRITE_ENABLED: '1',
        ARGFOLIO_SYNC_TOKEN: 'token' in options ? options.token : TOKEN,
    }
    return (handler as Handler)({ request, env, next } as never).then((response) => ({ response, db, next }))
}

const bodies = {
    accounts: { id: 'x', name: 'Cuenta', kind: 'WALLET', defaultCurrency: 'ARS' },
    movements: { id: 'x', accountId: 'a', datetimeISO: '2026-01-01T00:00:00Z', type: 'DEPOSIT', totalAmount: 1, tradeCurrency: 'ARS' },
}

describe.each([
    ['accounts', accounts],
    ['movements', movements],
] as const)('/api/%s', (name, handler) => {
    beforeEach(() => {
        vi.restoreAllMocks()
    })

    it.each(['GET', 'POST', 'PUT', 'DELETE'])('%s without a valid token answers 401 and never touches the database', async (method) => {
        const body = method === 'POST' || method === 'PUT' ? bodies[name] : undefined
        for (const auth of [undefined, 'Bearer wrong', TOKEN, `Basic ${TOKEN}`]) {
            const { response, db } = await call(handler, method, { auth, body })
            expect(response.status).toBe(401)
            expect(db.prepare).not.toHaveBeenCalled()
            expect(db.batch).not.toHaveBeenCalled()
        }
    })

    it('stays closed when the server has no token configured', async () => {
        for (const auth of [undefined, 'Bearer ', 'Bearer undefined']) {
            const { response, db } = await call(handler, 'GET', { auth, token: undefined })
            expect(response.status).toBe(401)
            expect(db.prepare).not.toHaveBeenCalled()
        }
    })

    it('reads and writes with the token', async () => {
        const read = await call(handler, 'GET', { auth: `Bearer ${TOKEN}` })
        expect(read.response.status).toBe(200)
        expect(await read.response.json()).toEqual({ items: [{ id: 'x' }] })

        const write = await call(handler, 'POST', { auth: `Bearer ${TOKEN}`, body: bodies[name] })
        expect(write.response.status).toBe(200)

        const remove = await call(handler, 'DELETE', { auth: `Bearer ${TOKEN}` })
        expect(remove.response.status).toBe(200)
    })

    it('answers the CORS preflight without a token', async () => {
        const { response } = await call(handler, 'OPTIONS')
        expect(response.status).toBe(204)
    })
})

describe('/api/sync middleware', () => {
    it('keeps requiring the same token', async () => {
        const refused = await call(syncMiddleware, 'GET')
        expect(refused.response.status).toBe(401)
        expect(refused.next).not.toHaveBeenCalled()

        const allowed = await call(syncMiddleware, 'GET', { auth: `Bearer ${TOKEN}` })
        expect(allowed.response.status).toBe(200)
        expect(allowed.next).toHaveBeenCalledOnce()
    })
})
