import { useCallback, useEffect, useState } from 'react'
import { Navigate } from 'react-router-dom'
import { Check, RefreshCw, Search, ShieldAlert, Users, X } from 'lucide-react'
import { useAuth } from '../auth/AuthProvider'
import { supabase } from '../lib/supabase'
import './admin.css'

type AccountStatus = 'pending' | 'active' | 'inactive'
interface ManagedUser { id: string; username: string | null; email: string | null; role: 'user' | 'superadmin'; account_status: AccountStatus; created_at: string }

export default function AdminUsers() {
  const { profile, session } = useAuth()
  const [users, setUsers] = useState<ManagedUser[]>([])
  const [loading, setLoading] = useState(true)
  const [busyId, setBusyId] = useState('')
  const [searchTerm, setSearchTerm] = useState('')
  const [statusFilter, setStatusFilter] = useState<AccountStatus | 'all'>('all')
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')

  const refresh = useCallback(async () => {
    if (!session) return
    setError('')
    try {
      if (!supabase) throw new Error('Connect the Supabase project in frontend/.env first.')
      const { data, error: queryError } = await supabase.from('profiles').select('id, username, email, role, account_status, created_at').order('created_at', { ascending: false }).limit(500)
      if (queryError) throw queryError
      setUsers((data ?? []) as ManagedUser[])
    } catch (cause) { setError(cause instanceof Error ? cause.message : 'Could not load accounts.') }
    finally { setLoading(false) }
  }, [session?.access_token])

  useEffect(() => { void refresh() }, [refresh])
  if (!profile || profile.role !== 'superadmin') return <Navigate to="/home" replace />

  async function changeStatus(user: ManagedUser, accountStatus: AccountStatus) {
    if (!session) return
    setBusyId(user.id); setError(''); setNotice('')
    try {
      if (!supabase) throw new Error('Connect the Supabase project in frontend/.env first.')
      const { error: updateError } = await supabase.rpc('admin_set_account_status', { target_user_id: user.id, new_status: accountStatus })
      if (updateError) {
        if (updateError.message.includes('admin_set_account_status')) throw new Error('Apply supabase/migrations/005_admin_account_approval_rpc.sql in the Supabase SQL Editor, then refresh this page.')
        throw updateError
      }
      setUsers((current) => current.map((entry) => entry.id === user.id ? { ...entry, account_status: accountStatus } : entry))
      setNotice(`${user.username || user.email || 'Account'} is now ${accountStatus}.`)
    } catch (cause) { setError(cause instanceof Error ? cause.message : 'Could not update this account.') }
    finally { setBusyId('') }
  }

  const members = users.filter((user) => user.role === 'user')
  const pendingCount = members.filter((user) => user.account_status === 'pending').length
  const normalizedSearch = searchTerm.trim().toLocaleLowerCase()
  const visibleUsers = members.filter((user) => {
    const matchesStatus = statusFilter === 'all' || user.account_status === statusFilter
    const matchesSearch = !normalizedSearch || `${user.username ?? ''} ${user.email ?? ''}`.toLocaleLowerCase().includes(normalizedSearch)
    return matchesStatus && matchesSearch
  })

  return <div className="admin-sources-page">
    <div className="admin-page-heading"><div><div className="catalog-eyebrow">ADMINISTRATION</div><h1>Account approvals</h1><p>Approve new members and manage access to your private library.</p></div><button className="button button-outline" disabled={loading} onClick={() => void refresh()}><RefreshCw size={16} /> Refresh</button></div>
    {(error || notice) && <div className={`admin-message ${error ? 'error' : 'success'}`} role={error ? 'alert' : 'status'}>{error ? <ShieldAlert size={17} /> : <Check size={17} />}{error || notice}</div>}
    <section className="server-status-card"><div className="server-status-icon"><Users size={23} /></div><div className="server-status-copy"><span className="admin-section-label">MEMBERS</span><h2>{pendingCount} pending approval</h2><p>{members.length} of up to 500 accounts loaded. Only regular user access can be changed here.</p></div></section>
    <section className="admin-panel">
      <div className="admin-panel-heading admin-users-heading"><div><span className="admin-section-label">ACCOUNT ACCESS</span><h2>Registered users</h2></div><div className="admin-user-controls"><label className="admin-user-search"><Search size={16} /><input value={searchTerm} onChange={(event) => setSearchTerm(event.target.value)} placeholder="Search name or email" aria-label="Search accounts by name or email" /></label><select value={statusFilter} onChange={(event) => setStatusFilter(event.target.value as AccountStatus | 'all')} aria-label="Filter accounts by status"><option value="all">All statuses</option><option value="pending">Pending</option><option value="active">Active</option><option value="inactive">Paused</option></select><span className="source-count" aria-label={`${visibleUsers.length} visible accounts`}>{visibleUsers.length}</span></div></div>
      {loading ? <div className="admin-loading">Loading accounts…</div> : members.length ? visibleUsers.length ? <div className="managed-user-list">{visibleUsers.map((user) => <article className="managed-user-card" key={user.id}><div className="managed-user-avatar">{(user.username || user.email || '?').slice(0, 1).toUpperCase()}</div><div className="managed-user-info"><strong>{user.username || 'Unnamed member'}</strong><span>{user.email || 'No email on profile'}</span><small>Joined {new Date(user.created_at).toLocaleDateString()}</small></div><span className={`source-status status-${user.account_status}`}>{user.account_status}</span><div className="managed-user-actions">{user.account_status !== 'active' && <button className="button button-gold" disabled={busyId === user.id} onClick={() => void changeStatus(user, 'active')}>{user.account_status === 'pending' ? 'Approve' : 'Activate'}</button>}{user.account_status !== 'inactive' && <button className="button button-outline" disabled={busyId === user.id} onClick={() => void changeStatus(user, 'inactive')}>{user.account_status === 'pending' ? <><X size={14} /> Decline</> : 'Deactivate'}</button>}{user.account_status === 'inactive' && <span className="admin-protected-label">Access paused</span>}</div></article>)}</div> : <div className="admin-empty"><Search size={24} /><h3>No matching accounts</h3><p>Try another name, email address, or account status.</p></div> : <div className="admin-empty"><Users size={24} /><h3>No member accounts yet</h3><p>New signups will appear here after they confirm their email address.</p></div>}
    </section>
    <div className="admin-help-note"><ShieldAlert size={17} /><p>Changes affect access to the catalog and streaming. Administrator accounts are protected from changes in this screen.</p></div>
  </div>
}
