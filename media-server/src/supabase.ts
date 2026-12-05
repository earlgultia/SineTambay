import { createClient } from '@supabase/supabase-js'
import { config, adminAuthClientOptions } from './config.js'

export const authClient = createClient(config.supabaseUrl, config.supabaseAnonKey, adminAuthClientOptions)

// Supabase's newer sb_secret_* keys are opaque API keys, not JWTs. The SDK's
// default Authorization: Bearer <key> header makes Supabase try to parse them
// as JWTs, so keep the secret in apikey only for this server-side client.
const secretKeyFetch: typeof fetch = (input, init) => {
  const headers = new Headers(init?.headers)
  headers.delete('authorization')
  headers.set('apikey', config.supabaseServiceRoleKey)
  return fetch(input, { ...init, headers })
}

export const database = createClient(config.supabaseUrl, config.supabaseServiceRoleKey, {
  ...adminAuthClientOptions,
  global: { fetch: secretKeyFetch },
})
