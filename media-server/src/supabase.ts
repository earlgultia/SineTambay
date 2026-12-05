import { createClient } from '@supabase/supabase-js'
import { config, adminAuthClientOptions } from './config.js'

export const authClient = createClient(config.supabaseUrl, config.supabaseAnonKey, adminAuthClientOptions)
export const database = createClient(config.supabaseUrl, config.supabaseServiceRoleKey, adminAuthClientOptions)
