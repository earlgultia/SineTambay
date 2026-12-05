import { useCallback, useEffect, useRef, useState, type FormEvent, type ReactNode, type SyntheticEvent } from 'react'
import { Link, NavLink, Navigate, Outlet, useNavigate, useParams, useSearchParams } from 'react-router-dom'
import type Hls from 'hls.js'
import { Activity, ArrowLeft, BarChart3, Bookmark, Check, Clapperboard, Clock3, Film, HardDrive, Home, LogOut, Play, Search, Settings, ShieldCheck, Tv, Users, X } from 'lucide-react'
import { useAuth } from '../auth/AuthProvider'
import { supabase } from '../lib/supabase'
import './dashboard.css'

export interface MediaItem {
  id: string
  media_type: 'movie' | 'show' | 'episode'
  title: string
  overview: string
  release_year: number | null
  poster_url: string | null
  backdrop_url: string | null
  rating: number | null
  runtime_minutes: number | null
  availability: 'available' | 'offline' | 'unknown'
  show_id: string | null
  season_number: number | null
  episode_number: number | null
  created_at: string
  metadata: Record<string, unknown>
}

const PAGE_SIZE = 24
const mediaServerUrl = import.meta.env.VITE_MEDIA_SERVER_URL?.replace(/\/$/, '') || ''
const selectFields = 'id, media_type, title, overview, release_year, poster_url, backdrop_url, rating, runtime_minutes, availability, show_id, season_number, episode_number, created_at, metadata'

async function loadItems(types: MediaItem['media_type'][], from = 0, to = PAGE_SIZE - 1) {
  if (!supabase) throw new Error('Connect Supabase to browse your catalog.')
  const { data, error } = await supabase.from('media_items').select(selectFields)
    .in('media_type', types).order('created_at', { ascending: false }).range(from, to)
  if (error) throw error
  return (data ?? []) as MediaItem[]
}

function useItems(loader: () => Promise<MediaItem[]>, deps: unknown[] = []) {
  const [items, setItems] = useState<MediaItem[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const reload = useCallback(() => {
    let current = true
    setLoading(true)
    setError('')
    void loader().then((next) => { if (current) setItems(next) })
      .catch((cause: unknown) => { if (current) setError(cause instanceof Error ? cause.message : 'Unable to load the library.') })
      .finally(() => { if (current) setLoading(false) })
    return () => { current = false }
    // The caller supplies stable primitive dependencies for each request.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, deps)

  useEffect(() => reload(), [reload])
  return { items, loading, error, reload }
}

function CatalogLayout() {
  const { profile, signOut } = useAuth()
  const [mobileNavOpen, setMobileNavOpen] = useState(false)
  const [logoutConfirmOpen, setLogoutConfirmOpen] = useState(false)
  const [logoutBusy, setLogoutBusy] = useState(false)
  const [logoutError, setLogoutError] = useState('')
  const [term, setTerm] = useState('')
  const logoutCancelRef = useRef<HTMLButtonElement>(null)
  const navigate = useNavigate()

  useEffect(() => {
    if (!logoutConfirmOpen) return
    logoutCancelRef.current?.focus()
    const closeOnEscape = (event: KeyboardEvent) => {
      if (event.key === 'Escape' && !logoutBusy) setLogoutConfirmOpen(false)
    }
    window.addEventListener('keydown', closeOnEscape)
    return () => window.removeEventListener('keydown', closeOnEscape)
  }, [logoutConfirmOpen, logoutBusy])

  async function confirmLogout() {
    setLogoutBusy(true)
    setLogoutError('')
    try {
      if (await signOut()) navigate('/login', { replace: true })
      else setLogoutError('We could not sign you out. Please try again.')
    } catch {
      setLogoutError('We could not sign you out. Please try again.')
    } finally {
      setLogoutBusy(false)
    }
  }

  function search(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const value = term.trim()
    if (value) navigate(`/search?q=${encodeURIComponent(value)}`)
  }

  const navItems = [
    { to: '/home', label: 'Home', icon: Home },
    { to: '/movies', label: 'Movies', icon: Film },
    { to: '/shows', label: 'TV Shows', icon: Tv },
    { to: '/my-list', label: 'My List', icon: Bookmark },
    { to: '/continue-watching', label: 'Continue Watching', icon: Clock3 },
    { to: '/settings', label: 'Playback Settings', icon: Settings },
    ...(profile?.role === 'superadmin' ? [{ to: '/admin', label: 'Admin Dashboard', icon: Activity }, { to: '/admin/analytics', label: 'Analytics', icon: BarChart3 }, { to: '/admin/media-sources', label: 'Media Sources', icon: HardDrive }, { to: '/admin/users', label: 'Account Approvals', icon: Users }] : []),
  ]

  return (
    <div className="catalog-app">
      <header className="catalog-header">
        <Link className="brand" to="/home" aria-label="SineTambay home">
          <span className="brand-mark"><Clapperboard size={21} /></span><span>SINE<span className="gold">TAMBAY</span></span>
        </Link>
        <button className="catalog-menu-button" aria-label="Toggle library navigation" aria-expanded={mobileNavOpen} onClick={() => setMobileNavOpen((open) => !open)}>
          <span /><span /><span />
        </button>
        <form className="catalog-search" onSubmit={search} role="search">
          <Search size={18} /><input value={term} onChange={(event) => setTerm(event.target.value)} placeholder="Search your library" aria-label="Search your library" />
        </form>
        <div className="catalog-user"><span className="catalog-avatar">{(profile?.username || profile?.email || 'S').slice(0, 1).toUpperCase()}</span><span>{profile?.username || profile?.email}</span>
          {profile?.role === 'superadmin' && <span className="admin-chip"><ShieldCheck size={13} /> Admin</span>}
          <button className="catalog-signout" onClick={() => { setLogoutError(''); setLogoutConfirmOpen(true) }} aria-label="Sign out"><LogOut size={17} /></button>
        </div>
      </header>
      <div className="catalog-body">
        <aside className={`catalog-sidebar${mobileNavOpen ? ' is-open' : ''}`} aria-label="Library navigation">
          <div className="sidebar-label">YOUR TAMBAYAN</div>
          {navItems.map(({ to, label, icon: Icon }) => <NavLink key={to} to={to} onClick={() => setMobileNavOpen(false)} className={({ isActive }) => `sidebar-link${isActive ? ' active' : ''}`}><Icon size={19} /><span>{label}</span></NavLink>)}
          <div className="sidebar-foot"><span className="sidebar-status-dot" /> Private library</div>
        </aside>
        <main className="catalog-main"><Outlet /></main>
      </div>
      <nav className="catalog-bottom-nav" aria-label="Mobile library navigation">
        {navItems.slice(0, 5).map(({ to, label, icon: Icon }) => <NavLink key={to} to={to} className={({ isActive }) => `bottom-nav-link${isActive ? ' active' : ''}`}><Icon size={19} /><span>{label === 'Continue Watching' ? 'Continue' : label}</span></NavLink>)}
      </nav>
      {logoutConfirmOpen && <div className="logout-confirm-backdrop" onMouseDown={(event) => { if (event.target === event.currentTarget && !logoutBusy) setLogoutConfirmOpen(false) }}>
        <section className="logout-confirm-dialog" role="alertdialog" aria-modal="true" aria-labelledby="logout-dialog-title" aria-describedby="logout-dialog-description">
          <button className="logout-dialog-close" type="button" aria-label="Close logout confirmation" disabled={logoutBusy} onClick={() => setLogoutConfirmOpen(false)}><X size={18} /></button>
          <div className="logout-dialog-icon"><LogOut size={25} /></div>
          <h2 id="logout-dialog-title">Are you sure you want to logout?</h2>
          <p id="logout-dialog-description">You’ll need to sign in again to open your library.</p>
          {logoutError && <p className="logout-dialog-error" role="alert">{logoutError}</p>}
          <div className="logout-dialog-actions">
            <button ref={logoutCancelRef} className="button button-outline" type="button" disabled={logoutBusy} onClick={() => setLogoutConfirmOpen(false)}>No</button>
            <button className="button button-gold" type="button" disabled={logoutBusy} onClick={() => void confirmLogout()}>{logoutBusy ? 'Logging out…' : 'Yes, logout'}</button>
          </div>
        </section>
      </div>}
    </div>
  )
}

export function RequireActive() {
  const { session, profile, loading } = useAuth()
  if (loading) return <div className="catalog-loading-screen">Preparing your tambayan…</div>
  if (!session) return <Navigate to="/login" replace />
  if (!profile || profile.account_status !== 'active') return <Navigate to="/account" replace />
  return <Outlet />
}

function PageHeading({ eyebrow, title, description, children }: { eyebrow?: string; title: string; description?: string; children?: ReactNode }) {
  return <div className="catalog-heading"><div><div className="catalog-eyebrow">{eyebrow || 'SINE TAMBAY'}</div><h1>{title}</h1>{description && <p>{description}</p>}</div>{children}</div>
}

function Availability({ value }: { value: MediaItem['availability'] }) {
  const label = value === 'available' ? 'On server' : value === 'offline' ? 'Server offline' : 'Not indexed'
  return <span className={`availability availability-${value}`}><span />{label}</span>
}

function MediaCard({ item, progress }: { item: MediaItem; progress?: number }) {
  return (
    <Link className="media-card" to={`/item/${item.id}`}>
      <div className="media-poster">
        {item.poster_url ? <img src={item.poster_url} alt={`${item.title} poster`} loading="lazy" decoding="async" /> : <div className="poster-placeholder"><Clapperboard size={31} /><span>{item.title}</span></div>}
        <span className={`media-type-chip ${item.media_type}`}>{item.media_type === 'show' ? 'SERIES' : item.media_type.toUpperCase()}</span>
        {progress !== undefined && <div className="progress-track"><span style={{ width: `${Math.max(3, Math.min(100, progress))}%` }} /></div>}
      </div>
      <div className="media-card-copy"><div><h3>{item.title}</h3><p>{item.release_year || 'Year unknown'}{item.runtime_minutes ? ` · ${item.runtime_minutes} min` : ''}</p></div>
        {item.rating !== null && <span className="media-rating">★ {item.rating.toFixed(1)}</span>}
      </div>
    </Link>
  )
}

function MediaGrid({ items, loading, error, emptyTitle = 'Nothing here yet', emptyDescription = 'When your library has matching titles, they will appear here.' }: { items: MediaItem[]; loading: boolean; error: string; emptyTitle?: string; emptyDescription?: string }) {
  if (loading) return <div className="media-grid" aria-label="Loading titles">{Array.from({ length: 8 }, (_, index) => <div className="media-skeleton" key={index}><div /><span /><small /></div>)}</div>
  if (error) return <div className="catalog-empty error-notice" role="alert"><h2>We could not load this shelf.</h2><p>{error}</p></div>
  if (!items.length) return <div className="catalog-empty"><div className="empty-icon"><Film size={24} /></div><h2>{emptyTitle}</h2><p>{emptyDescription}</p></div>
  return <div className="media-grid">{items.map((item) => <MediaCard key={item.id} item={item} />)}</div>
}

function HomePage() {
  const { profile, session } = useAuth()
  const { items, loading, error } = useItems(() => loadItems(['movie', 'show'], 0, 47))
  const [continueItems, setContinueItems] = useState<MediaItem[]>([])
  const [savedItems, setSavedItems] = useState<MediaItem[]>([])
  const [dashboardCounts, setDashboardCounts] = useState({ movies: 0, shows: 0, continue: 0, saved: 0 })
  const [personalLoading, setPersonalLoading] = useState(true)
  const [personalError, setPersonalError] = useState('')
  useEffect(() => {
    let current = true
    if (!supabase || !session) { setPersonalLoading(false); return () => { current = false } }
    void (async () => {
      try {
        const [movieCount, showCount, progressResult, listResult] = await Promise.all([
          supabase.from('media_items').select('id', { count: 'exact', head: true }).eq('media_type', 'movie'),
          supabase.from('media_items').select('id', { count: 'exact', head: true }).eq('media_type', 'show'),
          supabase.from('watch_progress').select('media_item_id, position_seconds, duration_seconds').eq('user_id', session.user.id).is('completed_at', null).gt('position_seconds', 0).order('updated_at', { ascending: false }).limit(8),
          supabase.from('watchlist').select('media_item_id').eq('user_id', session.user.id).order('created_at', { ascending: false }).limit(8),
        ])
        if (movieCount.error || showCount.error || progressResult.error || listResult.error) throw movieCount.error || showCount.error || progressResult.error || listResult.error
        const progressRows = progressResult.data ?? []
        const savedIds = (listResult.data ?? []).map((row) => row.media_item_id as string)
        const ids = [...new Set([...progressRows.map((row) => row.media_item_id as string), ...savedIds])]
        const { data: media, error: mediaError } = ids.length ? await supabase.from('media_items').select(selectFields).in('id', ids) : { data: [], error: null }
        if (mediaError) throw mediaError
        if (!current) return
        const byId = new Map(((media ?? []) as MediaItem[]).map((entry) => [entry.id, entry]))
        const progressById = new Map(progressRows.map((row) => [row.media_item_id as string, { position: row.position_seconds as number, duration: row.duration_seconds as number | null }]))
        setContinueItems(progressRows.flatMap((row) => {
          const entry = byId.get(row.media_item_id as string)
          if (!entry) return []
          const progress = progressById.get(entry.id)
          return [{ ...entry, metadata: { ...entry.metadata, _progress: progress?.duration ? Math.round(progress.position / progress.duration * 100) : 5 } }]
        }))
        setSavedItems(savedIds.flatMap((savedId) => byId.get(savedId) ? [byId.get(savedId)!] : []))
        setDashboardCounts({ movies: movieCount.count ?? 0, shows: showCount.count ?? 0, continue: progressRows.length, saved: savedIds.length })
      } catch (cause) { if (current) setPersonalError(cause instanceof Error ? cause.message : 'Some dashboard details could not be loaded.') }
      finally { if (current) setPersonalLoading(false) }
    })()
    return () => { current = false }
  }, [session?.user.id])
  const featured = items.find((item) => item.backdrop_url) || items[0]
  const movies = items.filter((item) => item.media_type === 'movie').slice(0, 8)
  const shows = items.filter((item) => item.media_type === 'show').slice(0, 8)

  return <>
    <section className="user-dashboard-heading"><div><div className="catalog-eyebrow">YOUR TAMBAYAN</div><h1>Welcome back, {profile?.username || 'tambay'}.</h1><p>Your library and watch progress, all in one place.</p></div><Link className="button button-outline" to="/movies">Explore library <span aria-hidden="true">→</span></Link></section>
    <div className="user-dashboard-stats"><Link to="/movies"><Film size={18} /><strong>{dashboardCounts.movies.toLocaleString()}</strong><span>Movies</span></Link><Link to="/shows"><Tv size={18} /><strong>{dashboardCounts.shows.toLocaleString()}</strong><span>Series</span></Link><Link to="/continue-watching"><Clock3 size={18} /><strong>{dashboardCounts.continue}</strong><span>In progress</span></Link><Link to="/my-list"><Bookmark size={18} /><strong>{dashboardCounts.saved}</strong><span>Saved</span></Link></div>
    {personalError && <p className="dashboard-inline-error" role="status">{personalError}</p>}
    {continueItems.length > 0 && <Shelf title="Continue watching" items={continueItems} loading={personalLoading} progress />}
    {savedItems.length > 0 && <Shelf title="Your watchlist" items={savedItems} linkTo="/my-list" loading={personalLoading} />}
    {featured && <section className="catalog-feature" style={featured.backdrop_url ? { backgroundImage: `linear-gradient(90deg,#101820 0%,#101820e8 42%,#10182044 100%),url("${featured.backdrop_url}")` } : undefined}>
      <div className="feature-copy"><div className="catalog-eyebrow">FEATURED IN YOUR LIBRARY</div><h1>{featured.title}</h1><p>{featured.overview || 'A story from your personal collection.'}</p><div className="feature-meta">{featured.release_year && <span>{featured.release_year}</span>}{featured.rating !== null && <span>★ {featured.rating.toFixed(1)}</span>}<Availability value={featured.availability} /></div><Link className="button button-outline" to={`/item/${featured.id}`}>More details <span aria-hidden="true">→</span></Link></div>
    </section>}
    {!featured && <div className="home-welcome"><div className="catalog-eyebrow">TAMBAYAN NG WALANG KATAPUSANG KWENTO</div><h1>Your next story<br /><span>starts here.</span></h1><p>Your private library will take shape here as media is added to your SineTambay server.</p></div>}
    {error && !featured && <MediaGrid items={[]} loading={false} error={error} />}
    {loading ? <><Shelf title="Recently added" items={[]} loading /><Shelf title="Movies" items={[]} loading /></> : <>
      {movies.length > 0 && <Shelf title="Movies in your library" items={movies} linkTo="/movies" />}
      {shows.length > 0 && <Shelf title="Series to settle into" items={shows} linkTo="/shows" />}
      {!items.length && !error && <div className="catalog-empty"><div className="empty-icon"><Clapperboard size={24} /></div><h2>Your shelves are ready.</h2><p>Once the media server indexes your collection, your movies and series will appear here.</p></div>}
    </>}
  </>
}

function Shelf({ title, items, loading, linkTo, progress = false }: { title: string; items: MediaItem[]; loading?: boolean; linkTo?: string; progress?: boolean }) {
  if (!loading && items.length === 0) return null
  return <section className="catalog-shelf"><div className="shelf-heading"><h2>{title}</h2>{linkTo && <Link to={linkTo}>View all <span>→</span></Link>}</div>{loading ? <div className="media-grid">{Array.from({ length: 6 }, (_, index) => <div className="media-skeleton" key={index}><div /><span /><small /></div>)}</div> : <div className="media-grid">{items.map((item) => <MediaCard key={item.id} item={item} progress={progress ? Number(item.metadata?._progress) : undefined} />)}</div>}</section>
}

function LibraryPage({ kind }: { kind: 'movie' | 'show' }) {
  const [items, setItems] = useState<MediaItem[]>([])
  const [loading, setLoading] = useState(true)
  const [loadingMore, setLoadingMore] = useState(false)
  const [error, setError] = useState('')
  const [hasMore, setHasMore] = useState(false)
  const [page, setPage] = useState(0)
  const title = kind === 'movie' ? 'Movies' : 'TV Shows'
  useEffect(() => {
    let current = true
    setLoading(true); setError(''); setItems([]); setPage(0)
    void loadItems([kind], 0, PAGE_SIZE - 1).then((result) => {
      if (!current) return
      setItems(result); setHasMore(result.length === PAGE_SIZE)
    }).catch((cause: unknown) => { if (current) setError(cause instanceof Error ? cause.message : 'Unable to load this shelf.') })
      .finally(() => { if (current) setLoading(false) })
    return () => { current = false }
  }, [kind])

  async function loadMore() {
    setLoadingMore(true); setError('')
    try {
      const nextPage = page + 1
      const result = await loadItems([kind], nextPage * PAGE_SIZE, (nextPage + 1) * PAGE_SIZE - 1)
      setItems((current) => [...current, ...result]); setPage(nextPage); setHasMore(result.length === PAGE_SIZE)
    } catch (cause) { setError(cause instanceof Error ? cause.message : 'Unable to load more titles.') }
    finally { setLoadingMore(false) }
  }

  return <><PageHeading eyebrow="YOUR COLLECTION" title={title} description={`Browse the ${title.toLowerCase()} available in your private library.`} /><MediaGrid items={items} loading={loading} error={error && !items.length ? error : ''} emptyTitle={`No ${title.toLowerCase()} yet`} />{error && items.length > 0 && <p className="field-error" role="alert">{error}</p>}{hasMore && !loading && <div className="load-more-wrap"><button className="button button-outline" disabled={loadingMore} onClick={() => void loadMore()}>{loadingMore ? 'Loading…' : 'Load more titles'}</button></div>}</>
}

function SearchPage() {
  const [params] = useSearchParams()
  const term = params.get('q')?.trim() || ''
  const [items, setItems] = useState<MediaItem[]>([])
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState('')
  useEffect(() => {
    let current = true
    const client = supabase
    if (!term || !client) { setItems([]); setLoading(false); setError(''); return () => { current = false } }
    setLoading(true); setError('')
    void (async () => {
      try {
        const { data, error: queryError } = await client.from('media_items').select(selectFields).in('media_type', ['movie', 'show']).ilike('title', `%${term}%`).order('title').limit(PAGE_SIZE)
        if (queryError) throw queryError
        if (current) setItems((data ?? []) as MediaItem[])
      } catch (cause) { if (current) setError(cause instanceof Error ? cause.message : 'Search is unavailable.') }
      finally { if (current) setLoading(false) }
    })()
    return () => { current = false }
  }, [term])
  return <><PageHeading eyebrow="FIND A STORY" title={term ? `Results for “${term}”` : 'Search'} description="Search titles in your private library." /><MediaGrid items={items} loading={loading} error={error} emptyTitle={term ? 'No titles found' : 'Search your library'} emptyDescription={term ? 'Try another title or shorter search.' : 'Enter a movie or series title in the search bar above.'} /></>
}

function PersonalShelf({ kind }: { kind: 'watchlist' | 'continue' }) {
  const { session } = useAuth()
  const loader = async () => {
    if (!supabase || !session) return []
    if (kind === 'watchlist') {
      const { data, error } = await supabase.from('watchlist').select('media_item_id, created_at').eq('user_id', session.user.id).order('created_at', { ascending: false }).limit(PAGE_SIZE)
      if (error) throw error
      const ids = (data ?? []).map((row) => row.media_item_id as string)
      if (!ids.length) return []
      const { data: media, error: mediaError } = await supabase.from('media_items').select(selectFields).in('id', ids)
      if (mediaError) throw mediaError
      const order = new Map(ids.map((id, index) => [id, index]))
      return ((media ?? []) as MediaItem[]).sort((a, b) => (order.get(a.id) ?? 0) - (order.get(b.id) ?? 0))
    }
    const { data, error } = await supabase.from('watch_progress').select('media_item_id, position_seconds, duration_seconds, updated_at').eq('user_id', session.user.id).is('completed_at', null).gt('position_seconds', 0).order('updated_at', { ascending: false }).limit(PAGE_SIZE)
    if (error) throw error
    const progressRows = data ?? []
    const ids = progressRows.map((row) => row.media_item_id as string)
    if (!ids.length) return []
    const { data: media, error: mediaError } = await supabase.from('media_items').select(selectFields).in('id', ids)
    if (mediaError) throw mediaError
    const progressById = new Map(progressRows.map((row) => [row.media_item_id as string, { position: row.position_seconds as number, duration: row.duration_seconds as number | null }]))
    return ((media ?? []) as MediaItem[]).sort((a, b) => ids.indexOf(a.id) - ids.indexOf(b.id)).map((item) => {
      const values = progressById.get(item.id)
      return { ...item, metadata: { ...item.metadata, _progress: values?.duration ? Math.round(values.position / values.duration * 100) : 5 } }
    })
  }
  const { items, loading, error } = useItems(loader, [session?.user.id, kind])
  const title = kind === 'watchlist' ? 'My List' : 'Continue Watching'
  return <><PageHeading eyebrow="YOUR TAMBAYAN" title={title} description={kind === 'watchlist' ? 'The stories you have saved for later.' : 'Pick up where you left off.'} />
    {loading ? <MediaGrid items={[]} loading error="" /> : error ? <MediaGrid items={[]} loading={false} error={error} /> : items.length ? <div className="media-grid">{items.map((item) => <MediaCard key={item.id} item={item} progress={Number(item.metadata?._progress)} />)}</div> : <div className="catalog-empty"><div className="empty-icon">{kind === 'watchlist' ? <Bookmark size={24} /> : <Clock3 size={24} />}</div><h2>{kind === 'watchlist' ? 'Save a story for later.' : 'Your watch journey starts here.'}</h2><p>{kind === 'watchlist' ? 'Use Add to My List on any title to keep it close.' : 'Playback progress will appear here once the local media server is connected.'}</p><Link className="button button-outline" to="/movies">Explore movies</Link></div>}
  </>
}

function WatchlistButton({ itemId }: { itemId: string }) {
  const { session } = useAuth()
  const [saved, setSaved] = useState(false)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  useEffect(() => {
    let current = true
    if (!supabase || !session) return () => { current = false }
    void supabase.from('watchlist').select('media_item_id').eq('user_id', session.user.id).eq('media_item_id', itemId).maybeSingle()
      .then(({ data }) => { if (current) setSaved(Boolean(data)) })
    return () => { current = false }
  }, [itemId, session?.user.id])

  async function toggle() {
    if (!supabase || !session) return
    setBusy(true); setError('')
    const result = saved
      ? await supabase.from('watchlist').delete().eq('user_id', session.user.id).eq('media_item_id', itemId)
      : await supabase.from('watchlist').insert({ user_id: session.user.id, media_item_id: itemId })
    setBusy(false)
    if (result.error) { setError(result.error.message); return }
    setSaved(!saved)
  }
  return <div><button className={`button ${saved ? 'button-gold' : 'button-outline'}`} disabled={busy} onClick={() => void toggle()}>{saved ? <Check size={17} /> : <Bookmark size={17} />}{saved ? 'In My List' : 'Add to My List'}</button>{error && <p className="field-error">{error}</p>}</div>
}

type SubtitleTrack = { label: string; language: string; src: string }
type PlayerAudioTrack = { label: string; language: string }

function PlaybackLauncher({ item, label = 'Play', disabled = false, queue = [] }: { item: MediaItem; label?: string; disabled?: boolean; queue?: MediaItem[] }) {
  const { session, profile } = useAuth()
  const videoRef = useRef<HTMLVideoElement>(null)
  const hlsPlayerRef = useRef<Hls | null>(null)
  const lastSavedSecond = useRef(0)
  const [streamUrl, setStreamUrl] = useState('')
  const [directUrl, setDirectUrl] = useState('')
  const [streamIsHls, setStreamIsHls] = useState(false)
  const [resumeAt, setResumeAt] = useState(0)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [playerError, setPlayerError] = useState('')
  const [activeItem, setActiveItem] = useState(item)
  const [subtitleTracks, setSubtitleTracks] = useState<SubtitleTrack[]>([])
  const [selectedSubtitle, setSelectedSubtitle] = useState('off')
  const [audioTracks, setAudioTracks] = useState<PlayerAudioTrack[]>([])
  const [selectedAudioTrack, setSelectedAudioTrack] = useState(0)
  const [nextEpisode, setNextEpisode] = useState<MediaItem | null>(null)
  const [autoplayNext, setAutoplayNext] = useState(profile?.preferences?.autoplay_next !== false)

  async function loadItem(target: MediaItem) {
    if (!session || !mediaServerUrl) throw new Error('The local media server is not configured in this app.')
    const response = await fetch(`${mediaServerUrl}/api/playback-token`, {
      method: 'POST', headers: { authorization: `Bearer ${session.access_token}`, 'content-type': 'application/json' },
      body: JSON.stringify({ mediaId: target.id }),
    })
    const body = await response.json() as { streamPath?: string; hlsPath?: string; transcodingAvailable?: boolean; subtitleTracks?: SubtitleTrack[]; error?: string }
    if (!response.ok || !body.streamPath) throw new Error(body.error || 'Playback could not be authorized.')
    const { data, error: progressError } = await supabase!.from('watch_progress').select('position_seconds, completed_at').eq('user_id', session.user.id).eq('media_item_id', target.id).maybeSingle()
    if (progressError) throw progressError
    const point = data && !data.completed_at ? Number(data.position_seconds) || 0 : 0
    setActiveItem(target); setResumeAt(point); lastSavedSecond.current = point
    setSubtitleTracks(body.subtitleTracks ?? [])
    setSelectedSubtitle(profile?.preferences?.subtitles_enabled === true && body.subtitleTracks?.length ? '0' : 'off')
    setAudioTracks([]); setSelectedAudioTrack(0)
    setDirectUrl(`${mediaServerUrl}${body.streamPath}`)
    const useHls = Boolean(body.transcodingAvailable && body.hlsPath)
    setStreamIsHls(useHls); setStreamUrl(`${mediaServerUrl}${useHls ? body.hlsPath : body.streamPath}`)
    const index = queue.findIndex((entry) => entry.id === target.id)
    setNextEpisode(index >= 0 ? queue.slice(index + 1).find((entry) => entry.availability === 'available') ?? null : null)
  }

  async function startPlayback() {
    if (!session) return
    if (!mediaServerUrl) { setError('The local media server is not configured in this app.'); return }
    setBusy(true); setError(''); setPlayerError('')
    try {
      await loadItem(item)
    } catch (cause) { setError(cause instanceof Error ? cause.message : 'Playback could not start.') }
    finally { setBusy(false) }
  }

  async function saveProgress(video: HTMLVideoElement, complete = false, force = false) {
    if (!supabase || !session || !Number.isFinite(video.currentTime)) return
    const position = Math.floor(video.currentTime)
    if (!complete && !force && Math.abs(position - lastSavedSecond.current) < 15) return
    const duration = Number.isFinite(video.duration) && video.duration > 0 ? Math.floor(video.duration) : null
    if (!duration && !complete) return
    lastSavedSecond.current = position
    const { error: saveError } = await supabase.from('watch_progress').upsert({
      user_id: session.user.id,
      media_item_id: activeItem.id,
      position_seconds: complete && duration ? duration : position,
      duration_seconds: duration,
      completed_at: complete ? new Date().toISOString() : null,
      updated_at: new Date().toISOString(),
    }, { onConflict: 'user_id,media_item_id' })
    if (saveError) setPlayerError('Playback is continuing, but watch progress could not be saved.')
  }

  function seekToResume(event: SyntheticEvent<HTMLVideoElement>) {
    const video = event.currentTarget
    if (resumeAt > 0 && Number.isFinite(video.duration) && resumeAt < video.duration - 10) video.currentTime = resumeAt
    else if (resumeAt > 0 && video.duration && resumeAt >= video.duration - 10) setResumeAt(0)
  }

  function handleLoadedMetadata(event: SyntheticEvent<HTMLVideoElement>) {
    seekToResume(event)
    Array.from(event.currentTarget.textTracks).forEach((track, index) => { track.mode = selectedSubtitle === String(index) ? 'showing' : 'disabled' })
    const tracks = (event.currentTarget as HTMLVideoElement & { audioTracks?: { length: number; [index: number]: { label: string; language: string; enabled: boolean } } }).audioTracks
    if (!tracks || tracks.length < 2) return
    const available = Array.from({ length: tracks.length }, (_, index) => tracks[index])
    setAudioTracks(available.map((track, index) => ({ label: track.label || `Audio ${index + 1}`, language: track.language || '' })))
    setSelectedAudioTrack(Math.max(0, available.findIndex((track) => track.enabled)))
  }

  function chooseAudioTrack(value: number) {
    setSelectedAudioTrack(value)
    if (hlsPlayerRef.current && value < hlsPlayerRef.current.audioTracks.length) hlsPlayerRef.current.audioTrack = value
    const tracks = (videoRef.current as (HTMLVideoElement & { audioTracks?: { length: number; [index: number]: { enabled: boolean } } }) | null)?.audioTracks
    if (tracks) Array.from({ length: tracks.length }, (_, index) => { tracks[index].enabled = index === value })
  }

  function closePlayer() {
    if (videoRef.current) void saveProgress(videoRef.current, false, true)
    setStreamUrl(''); setDirectUrl(''); setStreamIsHls(false); setResumeAt(0); setPlayerError(''); setSubtitleTracks([]); setSelectedSubtitle('off'); setAudioTracks([]); setNextEpisode(null)
  }

  useEffect(() => {
    if (!streamUrl) return
    function escape(event: KeyboardEvent) { if (event.key === 'Escape') closePlayer() }
    window.addEventListener('keydown', escape)
    return () => window.removeEventListener('keydown', escape)
  }, [streamUrl])

  useEffect(() => {
    const video = videoRef.current
    if (!video || !streamUrl) return
    video.setAttribute('referrerpolicy', 'no-referrer')
    if (!streamIsHls) {
      video.src = streamUrl
      video.load()
      return () => { video.removeAttribute('src'); video.load() }
    }
    if (video.canPlayType('application/vnd.apple.mpegurl')) {
      video.src = streamUrl
      video.load()
      return () => { video.removeAttribute('src'); video.load() }
    }
    let cancelled = false
    let hls: Hls | null = null
    const fallback = (message: string) => {
      setPlayerError(message)
      setAudioTracks([])
      setStreamIsHls(false)
      setStreamUrl(directUrl)
    }
    void import('hls.js').then(({ default: HlsPlayer }) => {
      if (cancelled) return
      if (!HlsPlayer.isSupported()) { fallback('This browser cannot play HLS. Trying direct playback instead.'); return }
      const instance = new HlsPlayer({ enableWorker: true })
      hls = instance
      hlsPlayerRef.current = instance
      instance.on(HlsPlayer.Events.MANIFEST_PARSED, () => { void video.play().catch(() => undefined) })
      instance.on(HlsPlayer.Events.AUDIO_TRACKS_UPDATED, () => {
        const tracks = instance.audioTracks
        setAudioTracks(tracks.map((track, index) => ({ label: track.name?.startsWith('audio_') ? `Audio ${index + 1}` : track.name || `Audio ${index + 1}`, language: track.lang || '' })))
        setSelectedAudioTrack(Math.max(0, instance.audioTrack))
      })
      instance.on(HlsPlayer.Events.AUDIO_TRACK_SWITCHED, (_event, detail) => setSelectedAudioTrack(detail.id))
      instance.on(HlsPlayer.Events.ERROR, (_event, detail) => {
        if (!detail.fatal) return
        fallback('Transcoding could not continue. Trying direct playback instead.')
      })
      instance.loadSource(streamUrl)
      instance.attachMedia(video)
    }).catch(() => fallback('HLS playback could not load. Trying direct playback instead.'))
    return () => { cancelled = true; if (hlsPlayerRef.current === hls) hlsPlayerRef.current = null; hls?.destroy() }
  }, [streamUrl, streamIsHls, directUrl])

  return <>
    <button className="button button-gold" disabled={busy || disabled || item.availability !== 'available'} onClick={() => void startPlayback()}><Play size={17} fill="currentColor" />{busy ? 'Starting…' : item.availability === 'available' && !disabled ? label : 'Unavailable'}</button>
    {error && <p className="field-error playback-error" role="alert">{error}</p>}
    {streamUrl && <div className="player-backdrop" role="presentation" onMouseDown={(event) => { if (event.target === event.currentTarget) closePlayer() }}>
      <section className="player-dialog" role="dialog" aria-modal="true" aria-label={`Playing ${activeItem.title}`}>
        <div className="player-topbar"><div><strong>{activeItem.title}</strong>{resumeAt > 0 && <span>Continue watching</span>}</div><button className="player-close" aria-label="Close player" onClick={closePlayer}><X size={21} /></button></div>
        <video ref={videoRef} key={activeItem.id} className="player-video" controls autoPlay playsInline preload="metadata" crossOrigin="anonymous" poster={activeItem.backdrop_url || activeItem.poster_url || undefined}
          onLoadedMetadata={handleLoadedMetadata}
          onTimeUpdate={(event) => void saveProgress(event.currentTarget)}
          onPause={(event) => { if (!event.currentTarget.ended && event.currentTarget.currentTime > 0) void saveProgress(event.currentTarget, false, true) }}
          onEnded={(event) => { void saveProgress(event.currentTarget, true, true); if (autoplayNext && nextEpisode) window.setTimeout(() => { void loadItem(nextEpisode).catch((cause) => setPlayerError(cause instanceof Error ? cause.message : 'Next episode could not start.')) }, 500) }}
          onError={() => {
            if (streamIsHls && directUrl) {
              setPlayerError('Transcoding could not start. Trying direct playback instead.')
              setStreamIsHls(false); setStreamUrl(directUrl)
            } else setPlayerError('This browser could not play the file format.')
          }}>{subtitleTracks.map((track) => <track key={track.src} kind="subtitles" label={track.label} srcLang={track.language} src={`${mediaServerUrl}${track.src}`} />)}</video>
        <div className="player-options">
          {subtitleTracks.length > 0 && <label>Subtitles <select value={selectedSubtitle} onChange={(event) => { setSelectedSubtitle(event.target.value); const video = videoRef.current; if (!video) return; Array.from(video.textTracks).forEach((track, index) => { track.mode = event.target.value === String(index) ? 'showing' : 'disabled' }) }}><option value="off">Off</option>{subtitleTracks.map((track, index) => <option key={track.src} value={index}>{track.label}</option>)}</select></label>}
          {audioTracks.length > 1 && <label>Audio <select value={selectedAudioTrack} onChange={(event) => chooseAudioTrack(Number(event.target.value))}>{audioTracks.map((track, index) => <option key={`${track.language}:${track.label}:${index}`} value={index}>{track.language ? `${track.label} (${track.language})` : track.label}</option>)}</select></label>}
          {nextEpisode && <label className="player-autoplay"><input type="checkbox" checked={autoplayNext} onChange={(event) => setAutoplayNext(event.target.checked)} /> Autoplay next: {nextEpisode.title}</label>}
        </div>
        {playerError && <p className="player-format-error" role="alert">{playerError}</p>}
        <div className="player-footnote">Video streams directly from your private media server. Your watch progress is saved to your account.</div>
      </section>
    </div>}
  </>
}

function DetailPage() {
  const { id } = useParams()
  const [item, setItem] = useState<MediaItem | null>(null)
  const [episodes, setEpisodes] = useState<MediaItem[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  useEffect(() => {
    let current = true
    const client = supabase
    if (!client || !id) { setLoading(false); return () => { current = false } }
    setLoading(true); setError('')
    void (async () => {
      try {
        const { data, error: queryError } = await client.from('media_items').select(selectFields).eq('id', id).maybeSingle()
        if (queryError) throw queryError
        if (!data) { if (current) setError('This title could not be found in your library.'); return }
        const next = data as MediaItem
        let nextEpisodes: MediaItem[] = []
        if (next.media_type === 'show') {
          const { data: episodeData, error: episodeError } = await client.from('media_items').select(selectFields).eq('show_id', id).eq('media_type', 'episode').order('season_number').order('episode_number')
          if (episodeError) throw episodeError
          nextEpisodes = (episodeData ?? []) as MediaItem[]
        }
        if (current) { setItem(next); setEpisodes(nextEpisodes) }
      } catch (cause) { if (current) setError(cause instanceof Error ? cause.message : 'Unable to load this title.') }
      finally { if (current) setLoading(false) }
    })()
    return () => { current = false }
  }, [id])

  if (loading) return <div className="catalog-loading-screen">Opening title…</div>
  if (error || !item) return <div className="detail-missing"><Link className="text-link" to="/home"><ArrowLeft size={17} /> Back to library</Link><div className="catalog-empty error-notice"><h2>Title unavailable</h2><p>{error || 'This title is no longer available.'}</p></div></div>
  const genres = Array.isArray(item.metadata?.genres) ? item.metadata.genres.filter((genre): genre is string => typeof genre === 'string') : []
  return <>
    <section className="detail-hero" style={item.backdrop_url ? { backgroundImage: `linear-gradient(90deg,#101820 0%,#101820e8 40%,#10182055 100%),url("${item.backdrop_url}")` } : undefined}>
      <Link className="detail-back" to="/home"><ArrowLeft size={18} /> Back to library</Link>
      <div className="detail-layout"><div className="detail-poster">{item.poster_url ? <img src={item.poster_url} alt={`${item.title} poster`} /> : <Clapperboard size={42} />}</div>
        <div className="detail-copy"><div className="catalog-eyebrow">{item.media_type === 'show' ? 'SERIES' : 'FEATURE PRESENTATION'}</div><h1>{item.title}</h1><div className="detail-meta">{item.release_year && <span>{item.release_year}</span>}{item.runtime_minutes && <span>{item.runtime_minutes} min</span>}{item.rating !== null && <span className="media-rating">★ {item.rating.toFixed(1)}</span>}<Availability value={item.availability} /></div>
          <p className="detail-overview">{item.overview || 'No description has been added for this title yet.'}</p>{genres.length > 0 && <div className="genre-pills">{genres.map((genre) => <span key={genre}>{genre}</span>)}</div>}
          <div className="detail-actions">{item.media_type === 'show' ? <PlaybackLauncher item={episodes.find((episode) => episode.availability === 'available') || item} label="Play first episode" disabled={!episodes.some((episode) => episode.availability === 'available')} queue={episodes} /> : <PlaybackLauncher item={item} />}<WatchlistButton itemId={item.id} /></div>
          <div className="stream-note"><span className="availability-dot" />{item.availability === 'available' ? 'Video streams directly from your private media server.' : 'Playback is unavailable while the media source is offline.'}</div>
        </div>
      </div>
    </section>
    {item.media_type === 'show' && <section className="episode-section"><div className="shelf-heading"><h2>Episodes</h2><span>{episodes.length} indexed</span></div>{episodes.length ? <div className="episode-list">{episodes.map((episode) => <article className="episode-row" key={episode.id}><div className="episode-number">S{String(episode.season_number ?? 1).padStart(2, '0')} · E{String(episode.episode_number ?? 1).padStart(2, '0')}</div><div><h3>{episode.title}</h3><p>{episode.overview || 'Episode details have not been added.'}</p></div><Availability value={episode.availability} /><PlaybackLauncher item={episode} label="Play episode" queue={episodes} /></article>)}</div> : <div className="catalog-empty"><h2>No episodes indexed yet</h2><p>Episodes will appear here after the local media server scans this series.</p></div>}</section>}
  </>
}

export { CatalogLayout, HomePage, LibraryPage, SearchPage, PersonalShelf, DetailPage }
