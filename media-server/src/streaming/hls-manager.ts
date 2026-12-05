import { createHash } from 'node:crypto'
import { mkdir, readFile, rm, stat } from 'node:fs/promises'
import { spawn, type ChildProcess } from 'node:child_process'
import { join } from 'node:path'
import { config } from '../config.js'

export interface HlsSession {
  key: string
  directory: string
  process: ChildProcess | null
  ready: Promise<void>
  lastAccess: number
}

const sessions = new Map<string, HlsSession>()
const HLS_ROOT = join(config.dataDir, 'hls')
const cacheReady = rm(HLS_ROOT, { recursive: true, force: true }).then(() => mkdir(HLS_ROOT, { recursive: true }))
const ffmpegAvailable = !config.ffmpegPath ? Promise.resolve(false) : new Promise<boolean>((resolve) => {
  const probe = spawn(config.ffmpegPath, ['-version'], { stdio: 'ignore', windowsHide: true })
  probe.once('error', () => resolve(false))
  probe.once('exit', (code) => resolve(code === 0))
})

export async function isFfmpegAvailable() { return ffmpegAvailable }

export async function prepareHlsSession(mediaId: string, fingerprint: string, inputPath: string) {
  if (!(await isFfmpegAvailable())) throw new Error('FFmpeg is not available on the media server.')
  await cacheReady
  const key = createHash('sha256').update(`${mediaId}:${fingerprint}`).digest('hex').slice(0, 32)
  const directory = join(HLS_ROOT, key)
  let session = sessions.get(key)
  if (session) {
    session.lastAccess = Date.now()
    await session.ready
    return session
  }

  const running = [...sessions.values()].filter((entry) => entry.process && entry.process.exitCode === null && !entry.process.killed).length
  if (running >= 2) throw new Error('The media server is already transcoding two videos. Try again when one is finished.')
  if (sessions.size >= 3) {
    const idleBefore = Date.now() - 60_000
    const finished = [...sessions.entries()].filter(([, entry]) => (!entry.process || entry.process.exitCode !== null) && entry.lastAccess < idleBefore).sort((a, b) => a[1].lastAccess - b[1].lastAccess)[0]
    if (!finished) throw new Error('The HLS cache is full of active streams. Try again shortly.')
    sessions.delete(finished[0])
    await rm(finished[1].directory, { recursive: true, force: true })
  }
  await mkdir(directory, { recursive: true })
  const playlistPath = join(directory, 'index.m3u8')
  try {
    const existing = await stat(playlistPath)
    if (existing.isFile()) {
      const content = await readFile(playlistPath, 'utf8')
      if (content.includes('#EXT-X-ENDLIST')) {
        session = { key, directory, process: null, ready: Promise.resolve(), lastAccess: Date.now() }
        sessions.set(key, session)
        return session
      }
      await rm(directory, { recursive: true, force: true })
      await mkdir(directory, { recursive: true })
    }
  } catch { /* Start a new transcode when no completed playlist exists. */ }

  const segmentPattern = join(directory, 'seg%06d.ts')
  const process = spawn(config.ffmpegPath, [
    '-hide_banner', '-loglevel', 'error', '-y', '-i', inputPath,
    '-map', '0:v:0', '-map', '0:a:0?', '-sn',
    '-c:v', 'libx264', '-preset', 'veryfast', '-crf', '25', '-pix_fmt', 'yuv420p',
    '-force_key_frames', 'expr:gte(t,n_forced*6)',
    '-c:a', 'aac', '-b:a', '128k', '-ac', '2',
    '-f', 'hls', '-hls_time', '6', '-hls_list_size', '0', '-hls_playlist_type', 'vod',
    '-hls_flags', 'independent_segments+temp_file', '-hls_segment_filename', segmentPattern,
    playlistPath,
  ], { stdio: 'ignore', windowsHide: true })
  const spawnError = new Promise<never>((_resolve, reject) => process.once('error', reject))
  const ready = Promise.race([waitForPlaylist(playlistPath, process), spawnError])
  session = { key, directory, process, ready, lastAccess: Date.now() }
  sessions.set(key, session)
  process.on('exit', (code) => {
    if (code !== 0) console.error(`FFmpeg transcode exited with code ${code ?? 'unknown'}.`)
  })
  try { await ready }
  catch (error) { sessions.delete(key); process.kill(); throw error }
  return session
}

export function touchHlsSession(session: HlsSession) { session.lastAccess = Date.now() }

export function stopAllTranscodes() {
  for (const session of sessions.values()) session.process?.kill()
  sessions.clear()
}

export function hlsPlaylistPath(session: HlsSession) { return join(session.directory, 'index.m3u8') }

export function hlsSegmentPath(session: HlsSession, fileName: string) {
  if (!/^seg\d{6,}\.ts$/.test(fileName)) return null
  return join(session.directory, fileName)
}

export async function readHlsPlaylist(session: HlsSession) {
  touchHlsSession(session)
  return readFile(hlsPlaylistPath(session), 'utf8')
}

export function findHlsSession(mediaId: string, fingerprint: string) {
  const key = createHash('sha256').update(`${mediaId}:${fingerprint}`).digest('hex').slice(0, 32)
  return sessions.get(key) ?? null
}

async function waitForPlaylist(path: string, process: ChildProcess) {
  const timeoutAt = Date.now() + 45_000
  while (Date.now() < timeoutAt) {
    if (process.exitCode !== null) throw new Error(`FFmpeg could not transcode this file (exit ${process.exitCode}).`)
    try {
      const content = await readFile(path, 'utf8')
      if (content.includes('#EXTM3U') && content.includes('#EXTINF')) return
    } catch { /* The playlist appears after FFmpeg writes the first segment. */ }
    await new Promise((resolve) => setTimeout(resolve, 250))
  }
  throw new Error('FFmpeg did not produce a playable segment in time.')
}

setInterval(() => {
  const expiredAt = Date.now() - 2 * 60 * 60 * 1000
  for (const [key, session] of sessions) {
    if (session.lastAccess >= expiredAt || (session.process && session.process.exitCode === null)) continue
    session.process?.kill()
    sessions.delete(key)
    void rm(session.directory, { recursive: true, force: true }).catch((error: unknown) => console.error('Could not clean an expired HLS cache.', error))
  }
}, 5 * 60 * 1000).unref()
