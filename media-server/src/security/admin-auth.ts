import type { NextFunction, Request, Response } from 'express'
import { authClient, database } from '../supabase.js'

declare global {
  namespace Express {
    interface Request { adminUserId?: string }
  }
}

export async function requireSuperadmin(request: Request, response: Response, next: NextFunction) {
  const authorization = request.header('authorization')
  const match = authorization?.match(/^Bearer\s+(.+)$/i)
  if (!match) return response.status(401).json({ error: 'Sign in with an administrator account to continue.' })

  const { data: authData, error: authError } = await authClient.auth.getUser(match[1])
  if (authError || !authData.user) return response.status(401).json({ error: 'Your session is invalid or expired.' })

  const { data: profile, error: profileError } = await database.from('profiles')
    .select('role, account_status').eq('id', authData.user.id).maybeSingle()
  if (profileError) return response.status(503).json({ error: 'Could not verify administrator permissions.' })
  if (!profile || profile.role !== 'superadmin' || profile.account_status !== 'active') {
    return response.status(403).json({ error: 'An active superadmin account is required.' })
  }

  request.adminUserId = authData.user.id
  return next()
}
