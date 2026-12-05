import { lazy, Suspense, useState, type FormEvent, type ReactNode } from 'react'
import { BrowserRouter, Link, Navigate, Route, Routes, useNavigate } from 'react-router-dom'
import { ArrowRight, Clapperboard, Eye, EyeOff, Film, LockKeyhole, Menu, Play, ShieldCheck, Tv, X } from 'lucide-react'
import { useAuth } from './auth/AuthProvider'
import { supabase, supabaseConfigured } from './lib/supabase'
import { CatalogLayout, DetailPage, HomePage, LibraryPage, PersonalShelf, RequireActive, SearchPage } from './pages/Catalog'
import './App.css'

const AdminMediaSources = lazy(() => import('./pages/AdminMediaSources'))
const AdminUsers = lazy(() => import('./pages/AdminUsers'))
const PlaybackSettings = lazy(() => import('./pages/PlaybackSettings'))
const AdminDashboard = lazy(() => import('./pages/AdminDashboard'))
const PageLoading = () => <div className="catalog-loading-screen">Opening your tambayan…</div>

function Brand() {
  return (
    <Link className="brand" to="/" aria-label="SineTambay home">
      <span className="brand-mark"><Clapperboard size={22} strokeWidth={2.2} /></span>
      <span>SINE<span className="gold">TAMBAY</span></span>
    </Link>
  )
}

function Header() {
  const [menuOpen, setMenuOpen] = useState(false)
  const { session, profile, signOut, authError } = useAuth()

  return (
    <header className="site-header">
      <Brand />
      <button className="icon-button mobile-menu" aria-label={menuOpen ? 'Close menu' : 'Open menu'} onClick={() => setMenuOpen(!menuOpen)}>
        {menuOpen ? <X /> : <Menu />}
      </button>
      <nav className={menuOpen ? 'header-nav is-open' : 'header-nav'} aria-label="Main navigation">
        <a href="#discover" onClick={() => setMenuOpen(false)}>Discover</a>
        <a href="#about" onClick={() => setMenuOpen(false)}>About</a>
        {session ? (
          <>
            <span className="nav-user">{profile?.username || session.user.email}</span>
            <button className="button button-outline nav-action" onClick={() => void signOut()}>Sign out</button>
          </>
        ) : (
          <>
            <Link to="/login" onClick={() => setMenuOpen(false)}>Log in</Link>
            <Link className="button button-gold nav-action" to="/register" onClick={() => setMenuOpen(false)}>Join SineTambay</Link>
          </>
        )}
      </nav>
      {authError && <p className="header-error" role="alert">{authError}</p>}
    </header>
  )
}

function LandingPage() {
  const { session, profile } = useAuth()
  const actionPath = !session ? '/register' : profile?.account_status === 'active' ? '/home' : '/account'

  return (
    <>
      <Header />
      <main>
        <section className="hero" id="discover">
          <div className="hero-art" aria-hidden="true">
            <div className="film-frame frame-one" />
            <div className="film-frame frame-two" />
            <div className="film-orb" />
            <div className="hero-sheen" />
          </div>
          <div className="hero-copy">
            <div className="eyebrow"><span className="eyebrow-line" /> YOUR STORIES. YOUR SCREEN.</div>
            <h1>Every story<br />feels like <span className="gold">home.</span></h1>
            <p className="hero-description">A place for movie nights, unforgettable series, and stories worth sharing. Welcome to your own tambayan.</p>
            <div className="hero-actions">
              <Link to={actionPath} className="button button-gold button-large"><Play size={17} fill="currentColor" /> Start your tambayan <ArrowRight size={17} /></Link>
              <a className="text-link" href="#about"><span className="play-ring"><Play size={12} fill="currentColor" /></span> Discover SineTambay</a>
            </div>
            <div className="hero-note"><ShieldCheck size={16} /> Private library. Shared with your people.</div>
          </div>
          <div className="hero-caption"><span>01</span><span className="caption-rule" /> A LITTLE CLOSER TO THE STORIES</div>
        </section>

        <section className="landing-showcase" aria-labelledby="showcase-title">
          <div className="showcase-heading">
            <div className="eyebrow"><span className="eyebrow-line" /> THE NEXT STORY IS YOURS</div>
            <h2 id="showcase-title">Pick a cover.<br /><span className="muted-heading">Settle in.</span></h2>
            <p>Movie nights, series marathons, and stories to come back to.</p>
          </div>
          <div className="poster-row" aria-label="Sample movie cover artwork">
            <article className="poster-card poster-night">
              <div className="poster-art"><img src="https://image.tmdb.org/t/p/w500/bptfVGEQuv6vDTIMVCHjJ9Dz8PX.jpg" alt="Fight Club movie poster" loading="lazy" decoding="async" /></div>
              <p>Fight Club <span>1999 · THRILLER</span></p>
            </article>
            <article className="poster-card poster-sea">
              <div className="poster-art"><img src="https://image.tmdb.org/t/p/w500/gEU2QniE6E77NI6lCU6MxlNBvIx.jpg" alt="Interstellar movie poster" loading="lazy" decoding="async" /></div>
              <p>Interstellar <span>2014 · SCI-FI</span></p>
            </article>
            <article className="poster-card poster-road">
              <div className="poster-art"><img src="https://image.tmdb.org/t/p/w500/qJ2tW6WMUDux911r6m7haRef0WH.jpg" alt="The Dark Knight movie poster" loading="lazy" decoding="async" /></div>
              <p>The Dark Knight <span>2008 · ACTION</span></p>
            </article>
            <article className="poster-card poster-stars">
              <div className="poster-art"><img src="https://image.tmdb.org/t/p/w500/f89U3ADr1oiB1s9GkdPOEpXUk5H.jpg" alt="The Matrix movie poster" loading="lazy" decoding="async" /></div>
              <p>The Matrix <span>1999 · SCI-FI</span></p>
            </article>
          </div>
          <div className="tmdb-credit">
            <img src="https://www.themoviedb.org/assets/2/v4/logos/v2/blue_square_2-d537fb228cf3ded904ef09b136fe3fec72548ebc1fea3fbbd1ad9e36364db38b.svg" alt="TMDB" loading="lazy" />
            <p>Movie posters via TMDB. This product uses the TMDB API but is not endorsed or certified by TMDB.</p>
          </div>
        </section>

        <section className="lifetime-offer" aria-labelledby="lifetime-title">
          <div>
            <div className="eyebrow"><span className="eyebrow-line" /> ONE-TIME ACCESS</div>
            <h2 id="lifetime-title">For only <span>₱50</span>, you can have lifetime access.</h2>
          </div>
          <Link to={actionPath} className="button button-gold button-large">Get lifetime access <ArrowRight size={17} /></Link>
        </section>

        <section className="intro-section" id="about">
          <div className="intro-heading">
            <div className="eyebrow">MADE FOR THE MOMENTS IN BETWEEN</div>
            <h2>Press play.<br /><span className="muted-heading">Stay a while.</span></h2>
          </div>
          <div className="intro-copy">
            <p>SineTambay is a private streaming home for your personal movie and TV collection. Sign in, get approved by your administrator, and enjoy your library from the screens you already love.</p>
            <div className="feature-list">
              <div><Film size={19} /><span><b>Your own collection</b><small>A personal library, organized in one place.</small></span></div>
              <div><Tv size={19} /><span><b>Made for every screen</b><small>Responsive layouts for phones, laptops, and TVs.</small></span></div>
              <div><LockKeyhole size={19} /><span><b>Access with approval</b><small>Your administrator controls who can join.</small></span></div>
            </div>
          </div>
        </section>
        <footer className="site-footer"><Brand /><span>TAMBAYAN NG WALANG KATAPUSANG KWENTO.</span><span>© {new Date().getFullYear()} SineTambay</span></footer>
      </main>
    </>
  )
}

type AuthMode = 'login' | 'register' | 'reset' | 'update'

function AuthPage({ mode }: { mode: AuthMode }) {
  const navigate = useNavigate()
  const { session, profile, refreshProfile } = useAuth()
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [showPassword, setShowPassword] = useState(false)
  const [username, setUsername] = useState('')
  const [notice, setNotice] = useState('')
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)

  if (session && mode !== 'reset' && mode !== 'update') {
    const destination = profile?.account_status === 'active' && profile.role === 'superadmin' ? '/admin' : profile?.account_status === 'active' ? '/home' : '/account'
    return <Navigate to={destination} replace />
  }
  if (!supabaseConfigured) {
    return <AuthFrame><SetupNotice /></AuthFrame>
  }

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    setError('')
    setNotice('')
    setBusy(true)

    try {
      if (!supabase) throw new Error('Supabase is not configured.')
      if (mode === 'register') {
        const { data, error: authError } = await supabase.auth.signUp({
          email,
          password,
          options: { data: { username: username.trim() } },
        })
        if (authError) throw authError
        if (data.session) {
          await refreshProfile(data.session)
          navigate('/account', { replace: true })
        } else {
          setNotice('Check your email to confirm your account. After confirmation, your account will be waiting for administrator approval.')
        }
      } else if (mode === 'login') {
        const { data, error: authError } = await supabase.auth.signInWithPassword({ email, password })
        if (authError) throw authError
        await refreshProfile(data.session)
        navigate('/account', { replace: true })
      } else if (mode === 'reset') {
        const { error: authError } = await supabase.auth.resetPasswordForEmail(email, {
          redirectTo: `${window.location.origin}/reset-password`,
        })
        if (authError) throw authError
        setNotice('If an account exists for that email, a password reset link is on its way.')
      } else {
        const { error: authError } = await supabase.auth.updateUser({ password })
        if (authError) throw authError
        navigate('/account', { replace: true })
      }
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : 'Something went wrong. Please try again.')
    } finally {
      setBusy(false)
    }
  }

  const title = mode === 'register' ? 'Make yourself at home.' : mode === 'reset' || mode === 'update' ? 'A fresh start.' : 'Welcome back.'
  const subtitle = mode === 'register'
    ? 'Create your account. Your administrator will approve access to the library.'
    : mode === 'reset' ? 'We’ll send a secure password reset link to your inbox.'
      : mode === 'update' ? 'Choose a new password for your SineTambay account.' : 'Sign in to pick up where your next story begins.'

  return (
    <AuthFrame>
      <div className="auth-kicker"><span className="eyebrow-line" /> YOUR STORIES ARE WAITING</div>
      <h1 className="auth-title">{title}</h1>
      <p className="auth-subtitle">{subtitle}</p>
      {notice && <div className="notice success-notice" role="status">{notice}</div>}
      {error && <div className="notice error-notice" role="alert">{error}</div>}
      <form className="auth-form" onSubmit={(event) => void submit(event)}>
        {mode === 'register' && (
          <label>
            <span>Display name</span>
            <input autoComplete="nickname" value={username} onChange={(event) => setUsername(event.target.value)} minLength={2} maxLength={40} required />
          </label>
        )}
        <label>
          <span>Email address</span>
          <input type="email" autoComplete="email" value={email} onChange={(event) => setEmail(event.target.value)} required />
        </label>
        {mode !== 'reset' && (
          <label>
            <span>{mode === 'update' ? 'New password' : 'Password'}</span>
            <div className="password-input-wrap"><input type={showPassword ? 'text' : 'password'} autoComplete={mode === 'login' ? 'current-password' : 'new-password'} value={password} onChange={(event) => setPassword(event.target.value)} minLength={8} required /><button className="password-toggle" type="button" aria-label={showPassword ? 'Hide password' : 'Show password'} aria-pressed={showPassword} onClick={() => setShowPassword((visible) => !visible)}>{showPassword ? <EyeOff size={19} /> : <Eye size={19} />}</button></div>
            {mode === 'register' && <small>Use at least 8 characters.</small>}
          </label>
        )}
        <button className="button button-gold submit-button" type="submit" disabled={busy}>
          {busy ? 'Please wait…' : mode === 'register' ? 'Create account' : mode === 'reset' ? 'Send reset link' : mode === 'update' ? 'Update password' : 'Sign in'}
          {!busy && <ArrowRight size={17} />}
        </button>
      </form>
      {mode === 'login' && <Link className="forgot-link" to="/forgot-password">Forgot password?</Link>}
      <div className="auth-switch">
        {mode === 'register' ? <>Already have an account? <Link to="/login">Sign in</Link></> : mode === 'reset' || mode === 'update' ? <>Remembered it? <Link to="/login">Back to sign in</Link></> : <>New to SineTambay? <Link to="/register">Create an account</Link></>}
      </div>
    </AuthFrame>
  )
}

function AuthFrame({ children }: { children: ReactNode }) {
  return (
    <main className="auth-layout">
      <div className="auth-art" aria-hidden="true"><div className="auth-art-orbit" /><div className="auth-art-label">A HOME FOR EVERY STORY</div></div>
      <section className="auth-panel">
        <Link className="back-home back-home-top" to="/">← Back to home</Link>
        <Brand />
        <div className="auth-content">{children}</div>
      </section>
    </main>
  )
}

function SetupNotice() {
  return (
    <div className="setup-notice">
      <div className="notice-icon"><LockKeyhole size={21} /></div>
      <h1 className="auth-title">Almost ready.</h1>
      <p className="auth-subtitle">Connect your Supabase project to enable secure sign-in. Follow the setup steps in the project README.</p>
      <Link to="/" className="button button-outline">Return home</Link>
    </div>
  )
}

function AccountPage() {
  const { profile, loading, session, signOut, refreshProfile } = useAuth()
  const [error, setError] = useState('')

  if (loading) return <AuthFrame><p className="auth-subtitle">Checking your account…</p></AuthFrame>
  if (!session) return <Navigate to="/login" replace />
  if (!profile) {
    return <AuthFrame>
      <div className="notice error-notice" role="alert">Your profile could not be loaded. Please try again or contact your administrator.</div>
      <button className="button button-outline" onClick={() => void refreshProfile(session).catch((cause: unknown) => setError(cause instanceof Error ? cause.message : 'Unable to refresh profile.'))}>Retry</button>
      {error && <p className="field-error">{error}</p>}
      <button className="button button-quiet" onClick={() => void signOut()}>Sign out</button>
    </AuthFrame>
  }

  if (profile.account_status === 'active' && profile.role === 'superadmin') {
    return <AuthFrame><div className="account-icon"><ShieldCheck /></div><div className="eyebrow">ADMIN ACCESS</div><h1 className="auth-title">Welcome, {profile.username || 'admin'}.</h1><p className="auth-subtitle">Your SineTambay administrator account is active. Browse indexed titles from your library.</p><Link className="button button-gold" to="/home">Open library <ArrowRight size={17} /></Link><button className="button button-quiet" onClick={() => void signOut()}>Sign out</button></AuthFrame>
  }
  if (profile.account_status === 'active') {
    return <AuthFrame><div className="account-icon"><Film /></div><div className="eyebrow">YOU’RE IN</div><h1 className="auth-title">Welcome, {profile.username || 'tambay'}.</h1><p className="auth-subtitle">Your account is active. Your library is ready when your media server has added titles.</p><Link className="button button-gold" to="/home">Open library <ArrowRight size={17} /></Link><button className="button button-quiet" onClick={() => void signOut()}>Sign out</button></AuthFrame>
  }
  if (profile.account_status === 'inactive') {
    return <AuthFrame><div className="account-icon account-icon-muted"><LockKeyhole /></div><div className="eyebrow">ACCOUNT INACTIVE</div><h1 className="auth-title">Access is paused.</h1><p className="auth-subtitle">This account is currently inactive. Please contact your SineTambay administrator if you think this is a mistake.</p><button className="button button-outline" onClick={() => void signOut()}>Sign out</button></AuthFrame>
  }
  return <AuthFrame><div className="account-icon"><ShieldCheck /></div><div className="eyebrow">ONE QUICK CHECK</div><h1 className="auth-title">You’re on the list.</h1><p className="auth-subtitle">Your account is waiting for administrator approval. We’ll open the library as soon as your access is active.</p><button className="button button-outline" onClick={() => void signOut()}>Sign out</button></AuthFrame>
}

function AppRoutes() {
  return (
    <Routes>
      <Route path="/" element={<LandingPage />} />
      <Route path="/login" element={<AuthPage mode="login" />} />
      <Route path="/register" element={<AuthPage mode="register" />} />
      <Route path="/forgot-password" element={<AuthPage mode="reset" />} />
      <Route path="/reset-password" element={<AuthPage mode="update" />} />
      <Route path="/account" element={<AccountPage />} />
      <Route element={<RequireActive />}>
        <Route element={<CatalogLayout />}>
          <Route path="/home" element={<HomePage />} />
          <Route path="/movies" element={<LibraryPage kind="movie" />} />
          <Route path="/shows" element={<LibraryPage kind="show" />} />
          <Route path="/search" element={<SearchPage />} />
          <Route path="/my-list" element={<PersonalShelf kind="watchlist" />} />
          <Route path="/continue-watching" element={<PersonalShelf kind="continue" />} />
          <Route path="/settings" element={<Suspense fallback={<PageLoading />}><PlaybackSettings /></Suspense>} />
          <Route path="/admin" element={<Suspense fallback={<PageLoading />}><AdminDashboard /></Suspense>} />
          <Route path="/admin/media-sources" element={<Suspense fallback={<PageLoading />}><AdminMediaSources /></Suspense>} />
          <Route path="/admin/users" element={<Suspense fallback={<PageLoading />}><AdminUsers /></Suspense>} />
          <Route path="/item/:id" element={<DetailPage />} />
        </Route>
      </Route>
      <Route path="*" element={<Navigate to="/" replace />} />
    </Routes>
  )
}

export default function App() {
  return <BrowserRouter><AppRoutes /></BrowserRouter>
}
