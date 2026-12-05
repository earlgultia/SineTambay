import { useCallback, useEffect, useState, type FormEvent } from 'react'
import { Link, Navigate } from 'react-router-dom'
import { Activity, Check, HardDrive, Plus, RefreshCw, ScanSearch, Server, ShieldAlert, TriangleAlert } from 'lucide-react'
import { useAuth } from '../auth/AuthProvider'
import './admin.css'

const serverUrl = import.meta.env.VITE_MEDIA_SERVER_URL?.replace(/\/$/, '') || ''

interface Health { status: string; database: string; activeScan: boolean; checkedAt: string }
interface Source { id: string; name: string; status: string; fileCount: number; lastScanAt: string | null; lastError: string | null }
interface ScanReport { sourceId: string; status: string; totalFiles?: number; added?: number; updated?: number; unchanged?: number; offline?: number; duplicateCandidates?: number; duplicateDetails?: { title: string; mediaType: 'movie' | 'episode'; copies: number; files: string[] }[]; metadataReview?: { title: string; mediaType: 'movie' | 'show'; year: number | null }[]; message?: string }

async function apiRequest<T>(path: string, token: string, options: RequestInit = {}): Promise<T> {
  if (!serverUrl) throw new Error('Set VITE_MEDIA_SERVER_URL in frontend/.env to connect the media server.')
  let response: Response
  try {
    response = await fetch(`${serverUrl}${path}`, {
      ...options,
      headers: { authorization: `Bearer ${token}`, ...(options.body ? { 'content-type': 'application/json' } : {}), ...options.headers },
    })
  } catch (cause) {
    if (cause instanceof TypeError) throw new Error(`Cannot reach the media server at ${serverUrl}. Create media-server/.env with the server credentials, then run npm run dev in media-server.`)
    throw cause
  }
  if (response.status === 204) return undefined as T
  const body = await response.json() as { error?: string } & T
  if (!response.ok) throw new Error(body.error || `Media server request failed (${response.status}).`)
  return body
}

export default function AdminMediaSources() {
  const { profile, session } = useAuth()
  const [health, setHealth] = useState<Health | null>(null)
  const [sources, setSources] = useState<Source[]>([])
  const [loading, setLoading] = useState(true)
  const [saving, setSaving] = useState(false)
  const [scanRunning, setScanRunning] = useState(false)
  const [scanReport, setScanReport] = useState<ScanReport | null>(null)
  const [sourceName, setSourceName] = useState('')
  const [directory, setDirectory] = useState('')
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')

  const refresh = useCallback(async () => {
    if (!session) return
    setError('')
    try {
      if (!serverUrl) throw new Error('Set VITE_MEDIA_SERVER_URL in frontend/.env to connect the media server.')
      const [healthResponse, sourceResponse] = await Promise.all([
        fetch(`${serverUrl}/api/health`).then(async (response) => {
          if (!response.ok) throw new Error('Media server health check failed.')
          return response.json() as Promise<Health>
        }),
        apiRequest<{ sources: Source[] }>('/api/admin/sources', session.access_token),
      ])
      setHealth(healthResponse)
      setSources(sourceResponse.sources)
    } catch (cause) { setError(cause instanceof TypeError ? `Cannot reach the media server at ${serverUrl || 'the configured address'}. Start it with npm run dev in media-server after creating media-server/.env with your Supabase service-role key.` : cause instanceof Error ? cause.message : 'Could not contact the media server.') }
    finally { setLoading(false) }
  }, [session?.access_token])

  useEffect(() => { void refresh() }, [refresh])

  useEffect(() => {
    if (!session) return
    const timer = window.setInterval(() => void refresh(), 30_000)
    return () => window.clearInterval(timer)
  }, [refresh, session?.access_token])

  useEffect(() => {
    if (!scanRunning || !session) return
    const timer = window.setInterval(() => {
      void apiRequest<{ activeSourceId: string | null; scans: ScanReport[] }>('/api/admin/scans', session.access_token)
        .then((result) => {
          if (!result.activeSourceId) {
            setScanRunning(false)
            const latest = result.scans[0]
            if (latest) setScanReport(latest)
            if (latest?.status === 'error' && latest.message) setError(latest.message)
            else if (latest?.status === 'complete') setNotice(`Scan finished: ${latest.added ?? 0} added, ${latest.updated ?? 0} updated, ${latest.offline ?? 0} offline, ${latest.duplicateCandidates ?? 0} duplicate candidates.`)
            void refresh()
          }
        })
        .catch((cause: unknown) => { setScanRunning(false); setError(cause instanceof Error ? cause.message : 'Could not read scan status.') })
    }, 2000)
    return () => window.clearInterval(timer)
  }, [scanRunning, session?.access_token, refresh])

  if (!profile || profile.role !== 'superadmin') return <Navigate to="/home" replace />

  async function registerSource(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (!session) return
    setSaving(true); setError(''); setNotice('')
    try {
      await apiRequest('/api/admin/sources', session.access_token, {
        method: 'POST', body: JSON.stringify({ name: sourceName.trim(), directory: directory.trim() }),
      })
      setSourceName(''); setDirectory(''); setNotice('Media source registered. Run a scan to index its files.')
      await refresh()
    } catch (cause) { setError(cause instanceof Error ? cause.message : 'Could not register this source.') }
    finally { setSaving(false) }
  }

  async function scanSource(sourceId: string) {
    if (!session) return
    setError(''); setNotice(''); setScanReport(null)
    try {
      await apiRequest(`/api/admin/sources/${sourceId}/scan`, session.access_token, { method: 'POST' })
      setScanRunning(true); setNotice('Scan started. This page will refresh when indexing is complete.')
      await refresh()
    } catch (cause) { setError(cause instanceof Error ? cause.message : 'Could not start the scan.') }
  }

  return <div className="admin-sources-page">
    <div className="admin-page-heading"><div><div className="catalog-eyebrow">ADMINISTRATION</div><h1>Media Sources</h1><p>Register local folders and scan them into your private catalog.</p></div><button className="button button-outline" disabled={loading} onClick={() => void refresh()}><RefreshCw size={16} /> Refresh</button></div>
    {(error || notice) && <div className={`admin-message ${error ? 'error' : 'success'}`} role={error ? 'alert' : 'status'}>{error ? <TriangleAlert size={17} /> : <Check size={17} />}{error || notice}</div>}
    {scanReport?.status === 'complete' && <div className="scan-summary" aria-label="Last scan summary"><strong>{scanReport.totalFiles ?? 0} media files</strong><span>{scanReport.unchanged ?? 0} unchanged</span><span>{scanReport.duplicateCandidates ?? 0} duplicate candidates</span></div>}
    {scanReport?.status === 'complete' && Boolean(scanReport.duplicateDetails?.length) && <details className="duplicate-report"><summary>Review possible duplicates ({scanReport.duplicateCandidates} extra copies)</summary><p>Matches use normalized titles, season and episode numbers, release years, and equal file sizes. Review these before removing any files.</p><div className="duplicate-list">{scanReport.duplicateDetails?.map((group) => <article className="duplicate-row" key={`${group.mediaType}:${group.title}:${group.files.join('|')}`}><div><strong>{group.title}</strong><span>{group.mediaType === 'episode' ? 'Episode' : 'Movie'} · {group.copies} files</span></div><ul>{group.files.map((file) => <li key={file}>{file}</li>)}</ul></article>)}</div>{(scanReport.duplicateCandidates ?? 0) > (scanReport.duplicateDetails?.reduce((sum, group) => sum + group.copies - 1, 0) ?? 0) && <small>Showing the first 100 matching groups.</small>}</details>}
    {scanReport?.status === 'complete' && Boolean(scanReport.metadataReview?.length) && <details className="duplicate-report metadata-review"><summary>Titles needing metadata review ({scanReport.metadataReview?.length})</summary><p>No single exact TMDB title match was found. The scanner left the file title and artwork unchanged to avoid attaching incorrect metadata.</p><div className="duplicate-list">{scanReport.metadataReview?.map((entry, index) => <article className="metadata-review-row" key={`${entry.mediaType}:${entry.title}:${index}`}><strong>{entry.title}</strong><span>{entry.mediaType === 'show' ? 'TV series' : 'Movie'}{entry.year ? ` · ${entry.year}` : ''}</span></article>)}</div>{(scanReport.metadataReview?.length ?? 0) >= 200 && <small>Showing the first 200 titles.</small>}</details>}
    <section className="server-status-card"><div className="server-status-icon"><Server size={23} /></div><div className="server-status-copy"><span className="admin-section-label">LOCAL MEDIA SERVER</span><h2>{health?.status === 'online' ? 'Connected' : loading ? 'Checking connection…' : 'Not connected'}</h2><p>{health?.database === 'connected' ? 'Supabase database is reachable.' : 'Check that the server is running and migration 004 has been applied.'}</p></div><span className={`server-pulse ${health?.database === 'connected' ? 'online' : ''}`} /></section>
    <div className="admin-source-columns">
      <section className="admin-panel"><div className="admin-panel-heading"><div><span className="admin-section-label">STORAGE</span><h2>Registered folders</h2></div><span className="source-count">{sources.length}</span></div>
        {loading ? <div className="admin-loading">Loading sources…</div> : sources.length ? <div className="admin-source-list">{sources.map((source) => <article className="admin-source-card" key={source.id}><div className="source-drive-icon"><HardDrive size={20} /></div><div className="source-card-info"><h3>{source.name}</h3><p>{source.fileCount.toLocaleString()} video files{source.lastScanAt ? ` · Scanned ${new Date(source.lastScanAt).toLocaleString()}` : ' · Never scanned'}</p>{source.lastError && <small><ShieldAlert size={13} /> {source.lastError}</small>}</div><span className={`source-status status-${source.status}`}>{source.status}</span><button className="button button-outline source-scan-button" disabled={scanRunning || !health || health.database !== 'connected'} onClick={() => void scanSource(source.id)}><ScanSearch size={16} />{scanRunning ? 'Scanning…' : 'Scan'}</button></article>)}</div> : <div className="admin-empty"><HardDrive size={24} /><h3>No folders registered</h3><p>Add a folder on the media server computer, then scan it to add its titles to the catalog.</p></div>}
      </section>
      <section className="admin-panel register-panel"><div className="admin-panel-heading"><div><span className="admin-section-label">ADD STORAGE</span><h2>Register a folder</h2></div><span className="register-icon"><Plus size={17} /></span></div>
        <form className="source-register-form" onSubmit={(event) => void registerSource(event)}>
          <label>Display name<input value={sourceName} onChange={(event) => setSourceName(event.target.value)} placeholder="e.g. Movies Drive" minLength={2} maxLength={80} required /></label>
          <label>Folder path on the server<input value={directory} onChange={(event) => setDirectory(event.target.value)} placeholder="D:\\Media\\Movies" autoCapitalize="off" autoCorrect="off" spellCheck={false} required /></label>
          <p className="source-path-note">Enter a folder path on the computer running SineTambay Media Server. The path stays on that computer and must be under one of its configured allowed roots.</p>
          <button className="button button-gold" type="submit" disabled={saving || !health || health.database !== 'connected'}><Plus size={17} />{saving ? 'Registering…' : 'Register folder'}</button>
        </form>
      </section>
    </div>
    <div className="admin-help-note"><Activity size={17} /><p>Source folders are checked every 30 seconds. If a drive disconnects, its titles become unavailable until the drive is restored and scanned. Video files stay on the local drive.</p><Link to="/home">Back to library</Link></div>
  </div>
}
