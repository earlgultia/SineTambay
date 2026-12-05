import { useCallback, useEffect, useState } from 'react'
import { Link, Navigate } from 'react-router-dom'
import { ArrowRight, Film, HardDrive, RefreshCw, ShieldAlert, Tv, UserCheck, Users } from 'lucide-react'
import { useAuth } from '../auth/AuthProvider'
import { supabase } from '../lib/supabase'
import { mediaServerConnectionMessage, mediaServerUrl } from '../lib/media-server'
import './admin.css'

interface DashboardSource { id: string; name: string; status: string; fileCount: number; lastScanAt: string | null; lastError: string | null }
interface Scan { sourceId: string; status: string; startedAt: string; finishedAt?: string; totalFiles?: number; added?: number; updated?: number; message?: string }
interface DashboardData { counts: { pendingUsers: number; activeUsers: number; movies: number; shows: number; episodes: number; sources: number; offlineSources: number }; sources: DashboardSource[]; recentScans: Scan[]; activeScanSourceId: string | null; mediaServerError?: string }

export default function AdminDashboard() {
  const { profile, session } = useAuth()
  const [data, setData] = useState<DashboardData | null>(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const refresh = useCallback(async () => {
    if (!session) return
    setError('')
    try {
      if (!supabase) throw new Error('Connect the Supabase project in frontend/.env first.')
      const [pending, active, movies, shows, episodes] = await Promise.all([
        supabase.from('profiles').select('id', { count: 'exact', head: true }).eq('account_status', 'pending'),
        supabase.from('profiles').select('id', { count: 'exact', head: true }).eq('account_status', 'active'),
        supabase.from('media_items').select('id', { count: 'exact', head: true }).eq('media_type', 'movie'),
        supabase.from('media_items').select('id', { count: 'exact', head: true }).eq('media_type', 'show'),
        supabase.from('media_items').select('id', { count: 'exact', head: true }).eq('media_type', 'episode'),
      ])
      const failedQuery = [pending, active, movies, shows, episodes].find((result) => result.error)
      if (failedQuery?.error) throw failedQuery.error
      const base: DashboardData = { counts: { pendingUsers: pending.count ?? 0, activeUsers: active.count ?? 0, movies: movies.count ?? 0, shows: shows.count ?? 0, episodes: episodes.count ?? 0, sources: 0, offlineSources: 0 }, sources: [], recentScans: [], activeScanSourceId: null }
      if (!mediaServerUrl) setData({ ...base, mediaServerError: mediaServerConnectionMessage() })
      else try {
        setData(base)
        const response = await fetch(`${mediaServerUrl}/api/admin/dashboard`, { headers: { authorization: `Bearer ${session.access_token}` } })
        const serverData = await response.json() as DashboardData & { error?: string }
        if (!response.ok) throw new Error(serverData.error || 'The media server did not accept the dashboard request.')
        setData((current) => current ? { ...current, counts: { ...current.counts, sources: serverData.counts.sources, offlineSources: serverData.counts.offlineSources }, sources: serverData.sources, recentScans: serverData.recentScans, activeScanSourceId: serverData.activeScanSourceId } : current)
      } catch (cause) {
        const connectionMessage = cause instanceof TypeError ? mediaServerConnectionMessage() : cause instanceof Error ? cause.message : mediaServerConnectionMessage()
        setData((current) => current ? { ...current, mediaServerError: `${connectionMessage} Account and catalog totals are still available.` } : current)
      }
    } catch (cause) { setError(cause instanceof Error ? cause.message : 'Could not load the admin dashboard.') }
    finally { setLoading(false) }
  }, [session?.access_token])

  useEffect(() => { void refresh() }, [refresh])
  useEffect(() => { const timer = window.setInterval(() => void refresh(), 30_000); return () => window.clearInterval(timer) }, [refresh])
  if (!profile || profile.role !== 'superadmin') return <Navigate to="/home" replace />

  const metrics = data ? [
    { label: 'Needs approval', value: data.counts.pendingUsers, detail: 'Pending accounts', icon: UserCheck, to: '/admin/users', tone: 'gold' },
    { label: 'Active members', value: data.counts.activeUsers, detail: 'Approved accounts', icon: Users, to: '/admin/users', tone: 'green' },
    { label: 'Movies', value: data.counts.movies, detail: 'In your catalog', icon: Film, to: '/movies', tone: 'blue' },
    { label: 'TV series', value: data.counts.shows, detail: `${data.counts.episodes} episodes`, icon: Tv, to: '/shows', tone: 'violet' },
    { label: 'Media sources', value: data.counts.sources, detail: data.counts.offlineSources ? `${data.counts.offlineSources} offline` : 'All available', icon: HardDrive, to: '/admin/media-sources', tone: data.counts.offlineSources ? 'red' : 'gold' },
  ] : []

  return <div className="admin-dashboard">
    <div className="admin-page-heading"><div><div className="catalog-eyebrow">ADMINISTRATION</div><h1>Dashboard</h1><p>Account access and library health at a glance.</p></div><button className="button button-outline" disabled={loading} onClick={() => void refresh()}><RefreshCw size={16} /> Refresh</button></div>
    {error && <div className="admin-message error" role="alert"><ShieldAlert size={17} />{error}</div>}
    {data?.mediaServerError && <div className="admin-message error" role="status"><ShieldAlert size={17} />{data.mediaServerError}</div>}
    {loading && !data ? <div className="admin-loading dashboard-loading">Loading dashboard…</div> : <>
      <div className="dashboard-metrics">{metrics.map(({ label, value, detail, icon: Icon, to, tone }) => <Link className="dashboard-metric" to={to} key={label}><span className={`dashboard-metric-icon ${tone}`}><Icon size={19} /></span><span className="dashboard-metric-label">{label}</span><strong>{value.toLocaleString()}</strong><small>{detail}</small></Link>)}</div>
      <div className="dashboard-columns">
        <section className="admin-panel"><div className="admin-panel-heading"><div><span className="admin-section-label">STORAGE</span><h2>Media sources</h2></div><Link className="dashboard-inline-link" to="/admin/media-sources">Manage <ArrowRight size={14} /></Link></div>
          {data?.sources.length ? <div className="dashboard-source-list">{data.sources.map((source) => <article className="dashboard-source" key={source.id}><span className={`source-status status-${source.status}`}>{source.status}</span><div><strong>{source.name}</strong><small>{source.fileCount.toLocaleString()} files{source.lastScanAt ? ` · Scanned ${new Date(source.lastScanAt).toLocaleString()}` : ' · Not scanned'}</small>{source.lastError && <small className="dashboard-error-text">{source.lastError}</small>}</div></article>)}</div> : <div className="dashboard-empty"><HardDrive size={20} /><p>No media sources yet.</p><Link to="/admin/media-sources">Register a folder</Link></div>}
        </section>
        <section className="admin-panel"><div className="admin-panel-heading"><div><span className="admin-section-label">ACTIVITY</span><h2>Recent scans</h2></div><span className={`dashboard-live-dot${data?.activeScanSourceId ? ' is-live' : ''}`} /></div>
          {data?.activeScanSourceId && <p className="dashboard-scan-running">A media scan is running.</p>}
          {data?.recentScans.length ? <div className="dashboard-scan-list">{data.recentScans.map((scan) => <article className="dashboard-scan" key={`${scan.sourceId}:${scan.startedAt}`}><span className={`source-status status-${scan.status}`}>{scan.status}</span><div><strong>{data.sources.find((source) => source.id === scan.sourceId)?.name || 'Media source'}</strong><small>{scan.status === 'complete' ? `${scan.added ?? 0} added · ${scan.updated ?? 0} updated · ${scan.totalFiles ?? 0} total` : scan.message || new Date(scan.startedAt).toLocaleString()}</small></div></article>)}</div> : <div className="dashboard-empty"><RefreshCw size={20} /><p>No scan activity yet.</p><Link to="/admin/media-sources">Start a scan</Link></div>}
        </section>
      </div>
    </>}
  </div>
}
