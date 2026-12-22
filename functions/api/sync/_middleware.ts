import { rejectWithoutSyncToken } from '../_lib/auth'
import { optionsResponse, type SyncEnv } from '../_lib/sync'

export const onRequest: PagesFunction<SyncEnv> = async (context) => {
    if (context.request.method === 'OPTIONS') {
        return optionsResponse()
    }

    return rejectWithoutSyncToken(context.request, context.env) ?? context.next()
}
