import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from 'react'
import type { Session } from '@supabase/supabase-js'
import { supabase, supabaseConfigured } from '../lib/supabase'

export type AccountStatus = 'pending' | 'active' | 'inactive'
export type UserRole = 'user' | 'superadmin'

export interface Profile {
  id: string
  username: string | null
  email: string | null
  role: UserRole
  account_status: AccountStatus
  preferences: Record<string, unknown>
}

interface AuthContextValue {
  session: Session | null
  profile: Profile | null
  loading: boolean
  authError: string
  refreshProfile: (session?: Session | null) => Promise<void>
  signOut: () => Promise<boolean>
}

const AuthContext = createContext<AuthContextValue | null>(null)

async function loadProfile(session: Session | null): Promise<Profile | null> {
  if (!session || !supabase) return null
  const { data, error } = await supabase
    .from('profiles')
    .select('id, username, email, role, account_status, preferences')
    .eq('id', session.user.id)
    .single()

  if (error) throw error
  return data as Profile
}

export function AuthProvider({ children }: { children: ReactNode }) {
  const [session, setSession] = useState<Session | null>(null)
  const [profile, setProfile] = useState<Profile | null>(null)
  const [loading, setLoading] = useState(supabaseConfigured)
  const [authError, setAuthError] = useState('')

  const refreshProfile = useCallback(async (nextSession: Session | null = session) => {
    if (!nextSession) {
      setProfile(null)
      return
    }
    const nextProfile = await loadProfile(nextSession)
    setProfile(nextProfile)
  }, [session])

  useEffect(() => {
    if (!supabase) return
    let active = true

    const applySession = async (nextSession: Session | null, waitForProfile = true) => {
      if (!active) return
      setSession(nextSession)
      setAuthError('')
      if (waitForProfile) setLoading(true)
      if (!nextSession) {
        setProfile(null)
        setLoading(false)
        return
      }
      try {
        const nextProfile = await loadProfile(nextSession)
        if (active) setProfile(nextProfile)
      } catch (error) {
        if (active) {
          setProfile(null)
          setAuthError(error instanceof Error ? error.message : 'Unable to load your account profile.')
        }
      } finally {
        if (active) setLoading(false)
      }
    }

    void supabase.auth.getSession().then(({ data, error }) => {
      if (error) {
        setAuthError(error.message)
        setLoading(false)
        return
      }
      void applySession(data.session)
    })

    const { data: { subscription } } = supabase.auth.onAuthStateChange((event, nextSession) => {
      const waitForProfile = event !== 'TOKEN_REFRESHED'
      void applySession(nextSession, waitForProfile)
    })

    return () => {
      active = false
      subscription.unsubscribe()
    }
  }, [])

  const signOut = useCallback(async () => {
    if (!supabase) return false
    const { error } = await supabase.auth.signOut()
    if (error) {
      setAuthError(error.message)
      return false
    }
    setAuthError('')
    return true
  }, [])

  const value = useMemo(() => ({
    session,
    profile,
    loading,
    authError,
    refreshProfile,
    signOut,
  }), [session, profile, loading, authError, refreshProfile, signOut])

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>
}

export function useAuth() {
  const context = useContext(AuthContext)
  if (!context) throw new Error('useAuth must be used within AuthProvider')
  return context
}
