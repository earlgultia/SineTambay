import { authClient, database } from '../supabase.js'

export type ActiveUserCheck = { id: string } | { error: 'unauthorized' | 'inactive' | 'unavailable' }

export async function checkActiveUser(accessToken: string): Promise<ActiveUserCheck> {
  const { data: authData, error: authError } = await authClient.auth.getUser(accessToken)
  if (authError || !authData.user) return { error: 'unauthorized' }
  const { data: profile, error: profileError } = await database.from('profiles')
    .select('account_status').eq('id', authData.user.id).maybeSingle()
  if (profileError) return { error: 'unavailable' }
  if (!profile || profile.account_status !== 'active') return { error: 'inactive' }
  return { id: authData.user.id }
}
