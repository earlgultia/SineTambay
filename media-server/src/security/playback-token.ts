import { createHmac, timingSafeEqual } from 'node:crypto'
import { config } from '../config.js'

// Long enough for a feature-length film; the user's active status is rechecked
// for every Range request, so deactivation still revokes playback immediately.
const TOKEN_LIFETIME_SECONDS = 4 * 60 * 60

export interface PlaybackClaims { sub: string; mediaId: string; exp: number }

function signature(payload: string) {
  return createHmac('sha256', config.mediaServerSecret).update(payload).digest('base64url')
}

export function issuePlaybackToken(userId: string, mediaId: string) {
  const claims: PlaybackClaims = { sub: userId, mediaId, exp: Math.floor(Date.now() / 1000) + TOKEN_LIFETIME_SECONDS }
  const payload = Buffer.from(JSON.stringify(claims)).toString('base64url')
  return { token: `${payload}.${signature(payload)}`, expiresAt: new Date(claims.exp * 1000).toISOString() }
}

export function verifyPlaybackToken(token: string): PlaybackClaims | null {
  const [payload, suppliedSignature, extra] = token.split('.')
  if (!payload || !suppliedSignature || extra) return null
  const expected = Buffer.from(signature(payload), 'base64url')
  const supplied = Buffer.from(suppliedSignature, 'base64url')
  if (expected.length !== supplied.length || !timingSafeEqual(expected, supplied)) return null
  try {
    const claims = JSON.parse(Buffer.from(payload, 'base64url').toString('utf8')) as Partial<PlaybackClaims>
    if (typeof claims.sub !== 'string' || typeof claims.mediaId !== 'string' || typeof claims.exp !== 'number') return null
    if (claims.exp <= Math.floor(Date.now() / 1000)) return null
    return claims as PlaybackClaims
  } catch { return null }
}
