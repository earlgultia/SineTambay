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
function probeBinaryAvailable(path: string) {
  if (!path) return Promise.resolve(false)
  return new Promise<boolean>((resolve) => {
    const probe = spawn(path, ['-version'], { stdio: 'ignore', windowsHide: true })
    probe.once('error', () => resolve(false))
    probe.once('exit', (code) => resolve(code === 0))
  })
}
const ffmpegAvailable = Promise.all([probeBinaryAvailable(config.ffmpegPath), probeBinaryAvailable(config.ffprobePath)])
  .then(([ffmpeg, ffprobe]) => ffmpeg && ffprobe)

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

  let audioStreams: ProbeAudioStream[]
  try { audioStreams = await probeAudioStreams(inputPath) }
  catch (error) { throw new Error(`FFprobe could not inspect this file: ${error instanceof Error ? error.message : 'unknown error'}`) }
  const audioMaps = audioStreams.slice(0, 10).map((stream, index) => ({ stream, index }))
  const streamMap = [
    ...audioMaps.map(({ stream, index }) => `a:${index},agroup:audio,default:${index === 0 ? 'yes' : 'no'},name:audio_${index + 1}${stream.language ? `,language:${stream.language}` : ''}`),
    `v:0${audioMaps.length ? ',agroup:audio' : ''},name:video`,
  ].join(' ')
  const args = [
    '-hide_banner', '-loglevel', 'error', '-y', '-i', inputPath,
    ...audioMaps.flatMap(({ index }) => ['-map', `0:a:${index}`]), '-map', '0:v:0', '-sn',
    '-c:v', 'libx264', '-preset', 'veryfast', '-crf', '25', '-pix_fmt', 'yuv420p',
    '-force_key_frames', 'expr:gte(t,n_forced*6)',
    '-c:a', 'aac', '-b:a', '128k', '-ac', '2',
    '-f', 'hls', '-hls_time', '6', '-hls_list_size', '0', '-hls_playlist_type', 'vod',
    '-hls_flags', 'independent_segments+temp_file', '-hls_segment_filename', join(directory, 'seg%v_%06d.ts'),
    '-var_stream_map', streamMap, '-master_pl_name', 'index.m3u8',
    join(directory, 'stream_%v.m3u8'),
  ]
  const process = spawn(config.ffmpegPath, args, { stdio: 'ignore', windowsHide: true })
  const spawnError = new Promise<never>((_resolve, reject) => process.once('error', reject))
  const videoPlaylistPath = join(directory, `stream_${audioMaps.length}.m3u8`)
  const ready = Promise.race([waitForPlaylist(videoPlaylistPath, process), spawnError])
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

export function hlsPlaylistPath(session: HlsSession, fileName = 'index.m3u8') {
  if (!/^(?:index|stream_\d+)\.m3u8$/.test(fileName)) return null
  return join(session.directory, fileName)
}

export function hlsSegmentPath(session: HlsSession, fileName: string) {
  if (!/^seg\d+_\d{6,}\.ts$/.test(fileName)) return null
  return join(session.directory, fileName)
}

export async function readHlsPlaylist(session: HlsSession, fileName = 'index.m3u8') {
  const path = hlsPlaylistPath(session, fileName)
  if (!path) throw new Error('Invalid HLS playlist name.')
  touchHlsSession(session)
  return readFile(path, 'utf8')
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
      if (content.includes('#EXTM3U') && (content.includes('#EXT-X-STREAM-INF') || content.includes('#EXTINF'))) return
    } catch { /* The playlist appears after FFmpeg writes the first segment. */ }
    await new Promise((resolve) => setTimeout(resolve, 250))
  }
  throw new Error('FFmpeg did not produce a playable segment in time.')
}

interface ProbeAudioStream { language: string }

async function probeAudioStreams(inputPath: string): Promise<ProbeAudioStream[]> {
  return new Promise((resolve, reject) => {
    const probe = spawn(config.ffprobePath, [
      '-v', 'error', '-select_streams', 'a', '-show_entries', 'stream=index:stream_tags=language', '-of', 'json', inputPath,
    ], { stdio: ['ignore', 'pipe', 'ignore'], windowsHide: true })
    let output = ''
    probe.stdout?.setEncoding('utf8')
    probe.stdout?.on('data', (chunk: string) => {
      output += chunk
      if (output.length > 1_000_000) { probe.kill(); reject(new Error('Audio track metadata is unexpectedly large.')) }
    })
    probe.once('error', reject)
    probe.once('close', (code) => {
      if (code !== 0) { reject(new Error(`ffprobe exited with code ${code ?? 'unknown'}.`)); return }
      try {
        const data = JSON.parse(output) as { streams?: Array<{ tags?: { language?: string } }> }
        const streams = data.streams ?? []
        resolve(streams.slice(0, 10).map((stream) => {
          const language = stream.tags?.language?.trim() || ''
          return { language: /^[a-zA-Z0-9_-]{2,16}$/.test(language) ? language : '' }
        }))
      } catch { reject(new Error('ffprobe returned invalid audio track metadata.')) }
    })
  })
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
