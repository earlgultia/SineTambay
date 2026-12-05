import { useCallback, useEffect, useState } from 'react'
import { Navigate } from 'react-router-dom'
import { Activity, Bookmark, CheckCheck, Clock3, RefreshCw, ShieldAlert, Users } from 'lucide-react'
import { useAuth } from '../auth/AuthProvider'
import { supabase } from '../lib/supabase'
import './admin.css'

interface DailyActivity { date: string; updates: number }
interface PopularTitle { title: string; mediaType: string; viewers: number }
interface AnalyticsSummary {
  activeMembers: number
  activeViewers30d: number
  watchlistItems: number
  inProgressItems: number
  completedItems: number
  dailyActivity: DailyActivity[]
  popularTitles: PopularTitle[]
}

export default function AdminAnalytics() {
  const { profile } = useAuth()
  const [summary, setSummary] = useState<AnalyticsSummary | null>(null)
  const [loading, setLoading] = useState(true)
  const [refreshing, setRefreshing] = useState(false)
  const [error, setError] = useState('')

  const refresh = useCallback(async () => {
    if (!supabase) {
      setError('Connect Supabase in frontend/.env to load analytics.')
      setLoading(false)
      return
    }
    setRefreshing(true)
    setError('')
    try {
      const { data, error: rpcError } = await supabase.rpc('admin_analytics_summary')
      if (rpcError) throw rpcError
      setSummary(data as AnalyticsSummary)
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Could not load analytics.')
    } finally {
      setLoading(false)
      setRefreshing(false)
    }
  }, [])

  useEffect(() => { void refresh() }, [refresh])
  useEffect(() => {
    const timer = window.setInterval(() => void refresh(), 60_000)
    return () => window.clearInterval(timer)
  }, [refresh])

  if (!profile || profile.role !== 'superadmin') return <Navigate to="/home" replace />

  const metrics = summary ? [
    { label: 'Active members', value: summary.activeMembers, detail: 'Approved user accounts', icon: Users },
    { label: 'Active viewers', value: summary.activeViewers30d, detail: 'Used the library in 30 days', icon: Activity },
    { label: 'In progress', value: summary.inProgressItems, detail: 'Saved playback positions', icon: Clock3 },
    { label: 'Completed', value: summary.completedItems, detail: 'Completed items recorded', icon: CheckCheck },
    { label: 'Watchlist saves', value: summary.watchlistItems, detail: 'Titles saved by members', icon: Bookmark },
  ] : []
  const maxActivity = Math.max(1, ...(summary?.dailyActivity.map((day) => day.updates) ?? []))

  return <div className="admin-analytics">
    <div className="admin-page-heading">
      <div><div className="catalog-eyebrow">LIBRARY INSIGHTS</div><h1>Analytics</h1><p>Aggregate activity across your private library.</p></div>
      <button className="button button-outline" disabled={refreshing} onClick={() => void refresh()}><RefreshCw size={16} /> Refresh</button>
    </div>
    <p className="analytics-privacy-note">These insights are aggregated. Individual members’ watch histories are not shown.</p>
    {error && <div className="admin-message error" role="alert"><ShieldAlert size={17} />{error}</div>}
    {loading && !summary ? <div className="admin-loading dashboard-loading">Loading analytics…</div> : summary && <>
      <div className="dashboard-metrics analytics-metrics">{metrics.map(({ label, value, detail, icon: Icon }) => <article className="dashboard-metric" key={label}><span className="dashboard-metric-icon violet"><Icon size={19} /></span><span className="dashboard-metric-label">{label}</span><strong>{value.toLocaleString()}</strong><small>{detail}</small></article>)}</div>
      <div className="analytics-panels">
        <section className="admin-panel">
          <div className="admin-panel-heading"><div><span className="admin-section-label">LAST 14 DAYS</span><h2>Playback progress updates</h2></div></div>
          {summary.dailyActivity.length ? <div className="analytics-chart" role="img" aria-label="Daily playback progress updates over the last 14 days">
            {summary.dailyActivity.map((day) => <div className="analytics-bar-column" key={day.date} title={`${day.updates} updates`}>
              <span className="analytics-bar-value">{day.updates || ''}</span>
              <div className="analytics-bar-track"><span style={{ height: `${day.updates ? Math.max(6, day.updates / maxActivity * 100) : 3}%` }} /></div>
              <small>{new Date(`${day.date}T12:00:00`).toLocaleDateString(undefined, { weekday: 'short' })}</small>
            </div>)}
          </div> : <div className="dashboard-empty"><Activity size={20} /><p>No playback updates recorded yet.</p></div>}
        </section>
        <section className="admin-panel">
          <div className="admin-panel-heading"><div><span className="admin-section-label">MEMBER ACTIVITY</span><h2>Most watched titles</h2></div></div>
          {summary.popularTitles.length ? <ol className="analytics-title-list">{summary.popularTitles.map((title, index) => <li key={`${title.mediaType}:${title.title}`}><span className="analytics-rank">{String(index + 1).padStart(2, '0')}</span><div><strong>{title.title}</strong><small>{title.mediaType} · {title.viewers} {title.viewers === 1 ? 'viewer' : 'viewers'}</small></div></li>)}</ol> : <div className="dashboard-empty"><Bookmark size={20} /><p>Popular titles will appear after members start watching.</p></div>}
        </section>
      </div>
    </>}
  </div>
}
