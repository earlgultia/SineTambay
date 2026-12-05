import { useState } from 'react'
import { Check, Settings } from 'lucide-react'
import { useAuth } from '../auth/AuthProvider'
import { supabase } from '../lib/supabase'
import './settings.css'

export default function PlaybackSettings() {
  const { profile, session, refreshProfile } = useAuth()
  const [subtitles, setSubtitles] = useState(profile?.preferences?.subtitles_enabled === true)
  const [autoplay, setAutoplay] = useState(profile?.preferences?.autoplay_next !== false)
  const [busy, setBusy] = useState(false)
  const [notice, setNotice] = useState('')
  const [error, setError] = useState('')

  async function save() {
    if (!supabase || !session || !profile) return
    setBusy(true); setError(''); setNotice('')
    const { error: saveError } = await supabase.from('profiles').update({
      preferences: { ...profile.preferences, subtitles_enabled: subtitles, autoplay_next: autoplay },
    }).eq('id', session.user.id)
    if (saveError) setError(saveError.message)
    else {
      try { await refreshProfile(session); setNotice('Playback preferences saved.') }
      catch (cause) { setError(cause instanceof Error ? cause.message : 'Preferences saved, but your profile could not be refreshed.') }
    }
    setBusy(false)
  }

  return <div className="playback-settings-page">
    <div className="catalog-heading"><div><div className="catalog-eyebrow">YOUR TAMBAYAN</div><h1>Playback settings</h1><p>Choose how playback behaves on this account.</p></div></div>
    <section className="settings-panel">
      <div className="settings-panel-heading"><span className="settings-icon"><Settings size={20} /></span><div><h2>Watching preferences</h2><p>These settings follow your account across devices.</p></div></div>
      <label className="settings-toggle"><span><strong>Subtitles on by default</strong><small>Show the first indexed subtitle track when a title has one. You can still change it in the player.</small></span><input type="checkbox" checked={subtitles} onChange={(event) => setSubtitles(event.target.checked)} /></label>
      <label className="settings-toggle"><span><strong>Autoplay next episode</strong><small>Continue to the next available episode when an episode ends.</small></span><input type="checkbox" checked={autoplay} onChange={(event) => setAutoplay(event.target.checked)} /></label>
      {error && <p className="settings-feedback error" role="alert">{error}</p>}
      {notice && <p className="settings-feedback success" role="status"><Check size={15} />{notice}</p>}
      <button className="button button-gold settings-save" disabled={busy} onClick={() => void save()}>{busy ? 'Saving…' : 'Save preferences'}</button>
    </section>
  </div>
}
