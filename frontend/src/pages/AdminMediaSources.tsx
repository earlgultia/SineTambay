import { useCallback, useEffect, useState, type FormEvent } from 'react'
import { Link, Navigate } from 'react-router-dom'
import { Activity, ArrowLeft, Check, ChevronRight, Folder, HardDrive, Plus, RefreshCw, ScanSearch, Server, ShieldAlert, TriangleAlert, X } from 'lucide-react'
import { useAuth } from '../auth/AuthProvider'
import { mediaServerConnectionMessage, mediaServerUrl } from '../lib/media-server'
import './admin.css'

interface Health { status: string; database: string; transcodingAvailable: boolean; activeScan: boolean; checkedAt: string }
interface Source { id: string; name: string; status: string; fileCount: number; lastScanAt: string | null; lastError: string | null }
interface ScanReport { sourceId: string; status: string; totalFiles?: number; added?: number; updated?: number; unchanged?: number; offline?: number; duplicateCandidates?: number; duplicateDetails?: { title: string; mediaType: 'movie' | 'episode'; copies: number; files: string[] }[]; metadataReview?: { title: string; mediaType: 'movie' | 'show'; year: number | null }[]; message?: string }
interface BrowseFolder { name: string; path: string }
interface BrowseResult { currentPath: string | null; parentPath: string | null; roots: BrowseFolder[]; folders: BrowseFolder[] }

async function apiRequest<T>(path: string, token: string, options: RequestInit = {}): Promise<T> {
  if (!mediaServerUrl) throw new Error(mediaServerConnectionMessage())
  let response: Response
  try {
    response = await fetch(`${mediaServerUrl}${path}`, {
      ...options,
      headers: { authorization: `Bearer ${token}`, ...(options.body ? { 'content-type': 'application/json' } : {}), ...options.headers },
    })
  } catch (cause) {
    if (cause instanceof TypeError) throw new Error(mediaServerConnectionMessage())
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
  const [browseOpen, setBrowseOpen] = useState(false)
  const [browseLoading, setBrowseLoading] = useState(false)
  const [browseResult, setBrowseResult] = useState<BrowseResult | null>(null)
  const [browseError, setBrowseError] = useState('')
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')

  const refresh = useCallback(async () => {
    if (!session) return
    setError('')
    try {
      if (!mediaServerUrl) throw new Error(mediaServerConnectionMessage())
      const [healthResponse, sourceResponse] = await Promise.all([
        fetch(`${mediaServerUrl}/api/health`).then(async (response) => {
          if (!response.ok) throw new Error('Media server health check failed.')
          return response.json() as Promise<Health>
        }),
        apiRequest<{ sources: Source[] }>('/api/admin/sources', session.access_token),
      ])
      setHealth(healthResponse)
      setSources(sourceResponse.sources)
    } catch (cause) { setError(cause instanceof TypeError ? mediaServerConnectionMessage() : cause instanceof Error ? cause.message : 'Could not contact the media server.') }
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

  async function loadBrowseDirectory(path?: string) {
    if (!session) return
    setBrowseLoading(true); setBrowseError('')
    try {
      const query = path ? `?directory=${encodeURIComponent(path)}` : ''
      setBrowseResult(await apiRequest<BrowseResult>(`/api/admin/browse${query}`, session.access_token))
    } catch (cause) { setBrowseError(cause instanceof Error ? cause.message : 'Could not browse media folders.') }
    finally { setBrowseLoading(false) }
  }

  function chooseBrowseFolder(folder: BrowseFolder) {
    setDirectory(folder.path)
    setSourceName((current) => current || folder.name)
    setError('')
    setNotice('Folder selected. Click “Register folder” below, then click “Scan” beside the registered folder. It will appear in Movies after scanning finishes.')
    setBrowseOpen(false)
  }

  return <div className="admin-sources-page">
    <div className="admin-page-heading"><div><div className="catalog-eyebrow">ADMINISTRATION</div><h1>Media Sources</h1><p>Register local folders and scan them into your private catalog.</p></div><button className="button button-outline" disabled={loading} onClick={() => void refresh()}><RefreshCw size={16} /> Refresh</button></div>
    {(error || notice) && <div className={`admin-message ${error ? 'error' : 'success'}`} role={error ? 'alert' : 'status'}>{error ? <TriangleAlert size={17} /> : <Check size={17} />}{error || notice}</div>}
    {scanReport?.status === 'complete' && <div className="scan-summary" aria-label="Last scan summary"><strong>{scanReport.totalFiles ?? 0} media files</strong><span>{scanReport.unchanged ?? 0} unchanged</span><span>{scanReport.duplicateCandidates ?? 0} duplicate candidates</span></div>}
    {scanReport?.status === 'complete' && Boolean(scanReport.duplicateDetails?.length) && <details className="duplicate-report"><summary>Review possible duplicates ({scanReport.duplicateCandidates} extra copies)</summary><p>Matches use normalized titles, season and episode numbers, release years, and equal file sizes. Review these before removing any files.</p><div className="duplicate-list">{scanReport.duplicateDetails?.map((group) => <article className="duplicate-row" key={`${group.mediaType}:${group.title}:${group.files.join('|')}`}><div><strong>{group.title}</strong><span>{group.mediaType === 'episode' ? 'Episode' : 'Movie'} · {group.copies} files</span></div><ul>{group.files.map((file) => <li key={file}>{file}</li>)}</ul></article>)}</div>{(scanReport.duplicateCandidates ?? 0) > (scanReport.duplicateDetails?.reduce((sum, group) => sum + group.copies - 1, 0) ?? 0) && <small>Showing the first 100 matching groups.</small>}</details>}
    {scanReport?.status === 'complete' && Boolean(scanReport.metadataReview?.length) && <details className="duplicate-report metadata-review"><summary>Titles needing metadata review ({scanReport.metadataReview?.length})</summary><p>No single exact TMDB title match was found. The scanner left the file title and artwork unchanged to avoid attaching incorrect metadata.</p><div className="duplicate-list">{scanReport.metadataReview?.map((entry, index) => <article className="metadata-review-row" key={`${entry.mediaType}:${entry.title}:${index}`}><strong>{entry.title}</strong><span>{entry.mediaType === 'show' ? 'TV series' : 'Movie'}{entry.year ? ` · ${entry.year}` : ''}</span></article>)}</div>{(scanReport.metadataReview?.length ?? 0) >= 200 && <small>Showing the first 200 titles.</small>}</details>}
    <section className="server-status-card"><div className="server-status-icon"><Server size={23} /></div><div className="server-status-copy"><span className="admin-section-label">MEDIA SERVER CHECKS</span><h2>{health?.status === 'online' ? 'Server online' : loading ? 'Checking connection…' : 'Not connected'}</h2><p>{health?.checkedAt ? `Last checked ${new Date(health.checkedAt).toLocaleTimeString()}.` : 'The API, Supabase connection, and transcoder are checked separately.'}</p><div className="server-check-list"><span className={`server-check ${health?.status === 'online' ? 'is-good' : ''}`}>API {health?.status === 'online' ? 'online' : 'offline'}</span><span className={`server-check ${health?.database === 'connected' ? 'is-good' : ''}`}>Database {health?.database === 'connected' ? 'connected' : 'unavailable'}</span><span className={`server-check ${health?.transcodingAvailable ? 'is-good' : ''}`}>HLS transcoder {health?.transcodingAvailable ? 'ready' : 'unavailable'}</span><span className={`server-check ${health?.activeScan ? 'is-working' : ''}`}>Scanner {health?.activeScan ? 'scanning' : 'idle'}</span></div></div><span className={`server-pulse ${health?.status === 'online' && health.database === 'connected' ? 'online' : ''}`} /></section>
    <div className="admin-source-columns">
      <section className="admin-panel"><div className="admin-panel-heading"><div><span className="admin-section-label">STORAGE</span><h2>Registered folders</h2></div><span className="source-count">{sources.length}</span></div>
        {loading ? <div className="admin-loading">Loading sources…</div> : sources.length ? <div className="admin-source-list">{sources.map((source) => <article className="admin-source-card" key={source.id}><div className="source-drive-icon"><HardDrive size={20} /></div><div className="source-card-info"><h3>{source.name}</h3><p>{source.fileCount.toLocaleString()} video files{source.lastScanAt ? ` · Scanned ${new Date(source.lastScanAt).toLocaleString()}` : ' · Never scanned'}</p>{source.lastError && <small><ShieldAlert size={13} /> {source.lastError}</small>}</div><span className={`source-status status-${source.status}`}>{source.status}</span><button className="button button-outline source-scan-button" disabled={scanRunning || !health || health.database !== 'connected'} onClick={() => void scanSource(source.id)}><ScanSearch size={16} />{scanRunning ? 'Scanning…' : 'Scan'}</button></article>)}</div> : <div className="admin-empty"><HardDrive size={24} /><h3>No folders registered</h3><p>Add a folder on the media server computer, then scan it to add its titles to the catalog.</p></div>}
      </section>
      <section className="admin-panel register-panel"><div className="admin-panel-heading"><div><span className="admin-section-label">ADD STORAGE</span><h2>Register a folder</h2></div><span className="register-icon"><Plus size={17} /></span></div>
        <form className="source-register-form" onSubmit={(event) => void registerSource(event)}>
          <label>Display name<input value={sourceName} onChange={(event) => setSourceName(event.target.value)} placeholder="e.g. Movies Drive" minLength={2} maxLength={80} required /></label>
          <label>Folder path on the server<div className="source-folder-input"><input value={directory} onChange={(event) => setDirectory(event.target.value)} placeholder="Choose a folder on the media server" autoCapitalize="off" autoCorrect="off" spellCheck={false} required /><button className="button button-outline" type="button" onClick={() => { setBrowseOpen(true); void loadBrowseDirectory() }}><Folder size={15} /> Browse</button></div></label>
          <p className="source-path-note">Choosing a folder only selects it. Register the folder, then click Scan beside it to index videos into your library. Only folders beneath `MEDIA_ALLOWED_ROOTS` are shown.</p>
          <button className="button button-gold" type="submit" disabled={saving || !health || health.database !== 'connected'}><Plus size={17} />{saving ? 'Registering…' : 'Register folder'}</button>
        </form>
      </section>
    </div>
    {browseOpen && <div className="folder-picker-backdrop" role="presentation" onMouseDown={(event) => { if (event.target === event.currentTarget) setBrowseOpen(false) }}><section className="folder-picker" role="dialog" aria-modal="true" aria-labelledby="folder-picker-title"><div className="folder-picker-heading"><div><span className="admin-section-label">MEDIA SERVER</span><h2 id="folder-picker-title">Choose a folder</h2></div><button className="player-close" aria-label="Close folder picker" onClick={() => setBrowseOpen(false)}><X size={20} /></button></div><p className="folder-picker-help">Select the folder on the computer where the media server runs. The external drive must be connected there.</p>{browseResult?.currentPath && <div className="folder-current-path">{browseResult.currentPath}</div>}{browseError && <div className="admin-message error" role="alert"><TriangleAlert size={16} />{browseError}</div>}{browseLoading ? <div className="admin-loading folder-picker-list">Loading folders…</div> : browseResult && <div className="folder-picker-list">{browseResult.currentPath && browseResult.parentPath && <button className="folder-picker-entry folder-up" onClick={() => void loadBrowseDirectory(browseResult.parentPath!)}><ArrowLeft size={17} /><span>Up one folder</span></button>}{browseResult.currentPath ? browseResult.folders.map((folder) => <button className="folder-picker-entry" key={folder.path} onClick={() => void loadBrowseDirectory(folder.path)}><Folder size={17} /><span>{folder.name}</span><ChevronRight size={15} /></button>) : browseResult.roots.map((folder) => <button className="folder-picker-entry" key={folder.path} onClick={() => void loadBrowseDirectory(folder.path)}><HardDrive size={17} /><span>{folder.name}</span><ChevronRight size={15} /></button>)}{browseResult.currentPath && !browseResult.folders.length && <p className="folder-picker-empty">No subfolders here. You can use this folder.</p>}{!browseResult.currentPath && !browseResult.roots.length && <p className="folder-picker-empty">No configured media roots are available. Connect the drive and set `MEDIA_ALLOWED_ROOTS` in media-server/.env.</p>}</div>}<div className="folder-picker-actions"><button className="button button-outline" onClick={() => setBrowseOpen(false)}>Cancel</button><button className="button button-gold" disabled={!browseResult?.currentPath || browseLoading} onClick={() => browseResult?.currentPath && chooseBrowseFolder({ path: browseResult.currentPath, name: browseResult.currentPath.split(/[\\/]/).filter(Boolean).pop() || browseResult.currentPath })}>Use this folder</button></div></section></div>}
    <div className="admin-help-note"><Activity size={17} /><p>Source folders are checked every 30 seconds. If a drive disconnects, its titles become unavailable until the drive is restored and scanned. Video files stay on the local drive.</p><Link to="/home">Back to library</Link></div>
  </div>
}
