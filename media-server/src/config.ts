import 'dotenv/config'
import { resolve } from 'node:path'

function required(name: string): string {
  const value = process.env[name]?.trim()
  if (!value) throw new Error(`Missing required environment variable: ${name}`)
  return value
}

const rawRoots = required('MEDIA_ALLOWED_ROOTS')
const allowedRoots = rawRoots.split(';').map((root) => root.trim()).filter(Boolean)
if (!allowedRoots.length) throw new Error('MEDIA_ALLOWED_ROOTS must contain at least one directory.')

export const config = {
  supabaseUrl: required('SUPABASE_URL'),
  supabaseAnonKey: required('SUPABASE_ANON_KEY'),
  supabaseServiceRoleKey: required('SUPABASE_SERVICE_ROLE_KEY'),
  mediaServerSecret: required('MEDIA_SERVER_SECRET'),
  tmdbApiKey: process.env.TMDB_API_KEY?.trim() || '',
  ffmpegPath: process.env.FFMPEG_PATH?.trim() || '',
  ffprobePath: process.env.FFPROBE_PATH?.trim() || process.env.FFMPEG_PATH?.trim().replace(/ffmpeg(?=\.exe?$)/i, 'ffprobe') || 'ffprobe',
  port: Number(process.env.MEDIA_SERVER_PORT || 4317),
  host: process.env.MEDIA_SERVER_HOST?.trim() || '127.0.0.1',
  allowedOrigins: (process.env.ALLOWED_ORIGINS || '').split(',').map((origin) => origin.trim()).filter(Boolean),
  allowedRoots: allowedRoots.map((root) => resolve(root)),
  dataDir: resolve(process.env.MEDIA_DATA_DIR || './data'),
}

if (Buffer.byteLength(config.mediaServerSecret) < 32) {
  throw new Error('MEDIA_SERVER_SECRET must contain at least 32 bytes of random data.')
}

if (!Number.isInteger(config.port) || config.port < 1 || config.port > 65535) {
  throw new Error('MEDIA_SERVER_PORT must be a valid TCP port.')
}

export const adminAuthClientOptions = {
  auth: { autoRefreshToken: false, persistSession: false, detectSessionInUrl: false },
}
