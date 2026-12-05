import express, { type NextFunction, type Request, type Response } from 'express'
import cors from 'cors'
import helmet from 'helmet'
import { createReadStream } from 'node:fs'
import { readFile, stat } from 'node:fs/promises'
import { extname } from 'node:path'
import { config } from './config.js'
import { requireSuperadmin } from './security/admin-auth.js'
import { checkActiveUser } from './security/active-user.js'
import { validateIndexedMediaFile, validateMediaDirectory } from './security/media-paths.js'
import { browseMediaDirectories } from './security/media-browse.js'
import { addSource, readSources, removeSource, safeSource } from './store/sources.js'
import { findIndexedMediaFile } from './store/media-index.js'
import { database } from './supabase.js'
import { checkSourceAvailability, getActiveScan, getScanReports, startScan, unregisterSource } from './scanner/scan-manager.js'
import { issuePlaybackToken, verifyPlaybackToken } from './security/playback-token.js'
import { parseByteRange } from './streaming/byte-range.js'
import { findHlsSession, hlsSegmentPath, isFfmpegAvailable, prepareHlsSession, readHlsPlaylist, stopAllTranscodes, touchHlsSession, type HlsSession } from './streaming/hls-manager.js'

const app = express()
const requestCounts = new Map<string, { count: number; resetAt: number }>()

app.disable('x-powered-by')
app.use(helmet({ crossOriginResourcePolicy: { policy: 'cross-origin' } }))
app.use(cors({
  origin(origin, callback) {
    if (!origin || config.allowedOrigins.includes(origin)) return callback(null, true)
    return callback(new Error('Origin is not allowed by the media server.'))
  },
  methods: ['GET', 'HEAD', 'POST', 'PATCH', 'DELETE', 'OPTIONS'],
  allowedHeaders: ['authorization', 'content-type', 'range'],
  exposedHeaders: ['Accept-Ranges', 'Content-Range', 'Content-Length'],
  maxAge: 600,
}))
app.use(express.json({ limit: '16kb', strict: true }))

app.use('/api', (request, response, next) => {
  const address = request.ip || request.socket.remoteAddress || 'unknown'
  const now = Date.now()
  const key = `${address}:${request.originalUrl.startsWith('/api/stream/') ? 'stream' : 'api'}`
  const bucket = requestCounts.get(key)
  const limit = key.endsWith(':stream') ? 1800 : 90
  if (!bucket || bucket.resetAt <= now) requestCounts.set(key, { count: 1, resetAt: now + 60_000 })
  else if (++bucket.count > limit) return response.status(429).json({ error: 'Too many requests. Try again shortly.' })
  return next()
})

app.get('/api/health', async (_request, response) => {
  const { error } = await database.from('media_sources').select('id', { head: true, count: 'exact' })
  if (error) {
    console.error('[health] Supabase database check failed:', { code: error.code, message: error.message })
  }
  return response.status(200).json({
    status: 'online',
    database: error ? 'unavailable' : 'connected',
    transcodingAvailable: await isFfmpegAvailable(),
    activeScan: Boolean(getActiveScan()),
    checkedAt: new Date().toISOString(),
  })
})

app.post('/api/playback-token', async (request, response) => {
  const mediaId = request.body?.mediaId
  if (typeof mediaId !== 'string' || !isUuid(mediaId)) return response.status(400).json({ error: 'A valid media id is required.' })
  const authorization = request.header('authorization')?.match(/^Bearer\s+(.+)$/i)
  if (!authorization) return response.status(401).json({ error: 'Sign in to start playback.' })
  const user = await checkActiveUser(authorization[1])
  if ('error' in user) return response.status(user.error === 'unavailable' ? 503 : user.error === 'inactive' ? 403 : 401).json({ error: user.error === 'inactive' ? 'This account cannot stream media.' : 'Your session could not be authorized.' })

  const { data: item, error: itemError } = await database.from('media_items')
    .select('id, media_type, media_ref, source_id, availability').eq('id', mediaId).maybeSingle()
  if (itemError) return response.status(503).json({ error: 'Could not verify media availability.' })
  if (!item || !item.media_ref || !item.source_id || !['movie', 'episode'].includes(item.media_type)) {
    return response.status(404).json({ error: 'This title does not have a playable local media file.' })
  }
  if (item.availability !== 'available') return response.status(503).json({ error: 'The media source is currently offline.' })
  const { data: source } = await database.from('media_sources').select('status').eq('id', item.source_id).maybeSingle()
  if (!source || source.status !== 'online') return response.status(503).json({ error: 'The media source is currently offline.' })
  const indexed = await findIndexedMediaFile(item.media_ref as string)
  const localSource = (await readSources()).find((entry) => entry.id === item.source_id)
  if (!indexed || !localSource || indexed.sourceId !== item.source_id) return response.status(503).json({ error: 'This file is not currently indexed by the media server.' })
  try { await validateIndexedMediaFile(localSource.rootPath, indexed.filePath) }
  catch { return response.status(503).json({ error: 'This file is unavailable on its registered drive.' }) }
  const playback = issuePlaybackToken(user.id, mediaId)
  response.setHeader('Cache-Control', 'no-store')
  response.setHeader('Referrer-Policy', 'no-referrer')
  const tokenValue = encodeURIComponent(playback.token)
  const subtitleTracks = (indexed.subtitles ?? []).map((track, index) => ({
    label: track.label, language: track.language,
    src: `/api/subtitles/${mediaId}/${index}?token=${tokenValue}`,
  }))
  const transcodingAvailable = await isFfmpegAvailable()
  return response.json({ ...playback, streamPath: `/api/stream/${mediaId}?token=${tokenValue}`, hlsPath: `/api/hls/${mediaId}/index.m3u8?token=${tokenValue}`, transcodingAvailable, subtitleTracks })
})

app.head('/api/stream/:mediaId', async (request, response) => { await streamMedia(request, response, true) })
app.get('/api/stream/:mediaId', async (request, response) => { await streamMedia(request, response) })
app.get('/api/hls/:mediaId/:resourceName', async (request, response) => {
  if (typeof request.params.resourceName === 'string' && request.params.resourceName.endsWith('.m3u8')) return serveHlsPlaylist(request, response)
  return serveHlsSegment(request, response)
})
app.get('/api/subtitles/:mediaId/:trackNumber', async (request, response) => { await serveSubtitle(request, response) })

app.use('/api/admin', requireSuperadmin)

app.get('/api/admin/sources', async (_request, response) => {
  const sources = await readSources()
  return response.json({ sources: sources.map(safeSource) })
})

app.get('/api/admin/browse', async (request, response) => {
  const requestedPath = typeof request.query.directory === 'string' ? request.query.directory : undefined
  try { return response.json(await browseMediaDirectories(requestedPath)) }
  catch (error) { return response.status(400).json({ error: error instanceof Error ? error.message : 'Could not browse that folder.' }) }
})

app.get('/api/admin/dashboard', async (_request, response) => {
  const [pending, active, movies, shows, episodes, sources] = await Promise.all([
    database.from('profiles').select('id', { count: 'exact', head: true }).eq('account_status', 'pending'),
    database.from('profiles').select('id', { count: 'exact', head: true }).eq('account_status', 'active'),
    database.from('media_items').select('id', { count: 'exact', head: true }).eq('media_type', 'movie'),
    database.from('media_items').select('id', { count: 'exact', head: true }).eq('media_type', 'show'),
    database.from('media_items').select('id', { count: 'exact', head: true }).eq('media_type', 'episode'),
    readSources(),
  ])
  const counts = [pending, active, movies, shows, episodes]
  if (counts.some((result) => result.error)) return response.status(503).json({ error: 'Could not load the admin dashboard data.' })
  return response.json({
    counts: { pendingUsers: pending.count ?? 0, activeUsers: active.count ?? 0, movies: movies.count ?? 0, shows: shows.count ?? 0, episodes: episodes.count ?? 0, sources: sources.length, offlineSources: sources.filter((source) => source.status === 'offline').length },
    sources: sources.map(safeSource),
    recentScans: getScanReports().slice(0, 5),
    activeScanSourceId: getActiveScan(),
  })
})

app.get('/api/admin/users', async (_request, response) => {
  const { data, error } = await database.from('profiles')
    .select('id, username, email, role, account_status, created_at').order('created_at', { ascending: false }).limit(500)
  if (error) return response.status(503).json({ error: 'Could not load account requests.' })
  return response.json({ users: data ?? [] })
})

app.patch('/api/admin/users/:userId/status', async (request, response) => {
  const userId = request.params.userId
  const accountStatus = request.body?.accountStatus
  if (typeof userId !== 'string' || !isUuid(userId)) return response.status(400).json({ error: 'Invalid account id.' })
  if (!['pending', 'active', 'inactive'].includes(accountStatus)) return response.status(400).json({ error: 'Choose a valid account status.' })
  if (userId === request.adminUserId) return response.status(400).json({ error: 'You cannot change your own account status here.' })
  const { data: target, error: targetError } = await database.from('profiles').select('role').eq('id', userId).maybeSingle()
  if (targetError) return response.status(503).json({ error: 'Could not verify this account.' })
  if (!target) return response.status(404).json({ error: 'Account not found.' })
  if (target.role !== 'user') return response.status(403).json({ error: 'Administrator accounts cannot be changed here.' })
  const { data, error } = await database.from('profiles').update({ account_status: accountStatus })
    .eq('id', userId).select('id, username, email, role, account_status, created_at').single()
  if (error) return response.status(503).json({ error: 'Could not update account access.' })
  return response.json({ user: data })
})

app.post('/api/admin/sources', async (request, response) => {
  const { name, directory } = request.body as { name?: unknown; directory?: unknown }
  if (typeof name !== 'string' || name.trim().length < 2 || name.trim().length > 80) {
    return response.status(400).json({ error: 'Source name must be between 2 and 80 characters.' })
  }
  if (typeof directory !== 'string' || directory.trim().length < 3 || directory.length > 1024) {
    return response.status(400).json({ error: 'Choose a valid source directory.' })
  }

  let canonicalPath: string
  try { canonicalPath = await validateMediaDirectory(directory.trim()) }
  catch (error) { return response.status(400).json({ error: error instanceof Error ? error.message : 'Directory is not allowed.' }) }

  const source = await addSource(name.trim(), canonicalPath)
  const { error } = await database.from('media_sources').upsert({
    id: source.id, name: source.name, status: 'unknown', file_count: 0,
  }, { onConflict: 'id' })
  if (error) {
    await removeSource(source.id)
    return response.status(503).json({ error: 'Could not register this source in Supabase. Apply migration 004 and try again.' })
  }
  return response.status(201).json({ source: safeSource(source) })
})

app.post('/api/admin/sources/:sourceId/scan', async (request, response) => {
  if (!isUuid(request.params.sourceId)) return response.status(400).json({ error: 'Invalid source id.' })
  const sourceId = request.params.sourceId
  const current = getActiveScan()
  if (current) return response.status(409).json({ error: 'A media scan is already running.', activeSourceId: current })
  try {
    const scan = await startScan(sourceId)
    return response.status(202).json({ scan })
  } catch (error) {
    return response.status(404).json({ error: error instanceof Error ? error.message : 'Could not start this scan.' })
  }
})

app.get('/api/admin/scans', (_request, response) => response.json({ activeSourceId: getActiveScan(), scans: getScanReports() }))

app.delete('/api/admin/sources/:sourceId', async (request, response) => {
  const sourceId = request.params.sourceId
  if (!isUuid(sourceId)) return response.status(400).json({ error: 'Invalid source id.' })
  if (getActiveScan() === sourceId) return response.status(409).json({ error: 'Wait for this source scan to finish before removing it.' })
  const sources = await readSources()
  const source = sources.find((candidate) => candidate.id === sourceId)
  if (!source) return response.status(404).json({ error: 'Media source was not found.' })
  await unregisterSource(source)
  await removeSource(sourceId)
  return response.status(204).end()
})

app.use((error: unknown, _request: Request, response: Response, _next: NextFunction) => {
  const message = error instanceof Error ? error.message : 'Unexpected media server error.'
  console.error('Media server request failed:', error)
  if (response.headersSent) return
  return response.status(message.startsWith('Origin is not allowed') ? 403 : 500)
    .json({ error: message.startsWith('Origin is not allowed') ? 'This website is not allowed to contact the media server.' : 'The media server could not complete that request.' })
})

function isUuid(value: string) { return /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(value) }

async function streamMedia(request: Request, response: Response, headOnly = false) {
  const mediaId = request.params.mediaId
  if (typeof mediaId !== 'string') return response.status(401).end()
  const token = request.query.token
  const resolved = await resolvePlaybackFile(mediaId, token)
  if ('status' in resolved) return response.status(resolved.status).end()
  const filePath = resolved.filePath
  let fileInfo
  try { fileInfo = await stat(filePath) }
  catch { return response.status(503).end() }

  const range = parseByteRange(request.header('range'), fileInfo.size)
  response.setHeader('Accept-Ranges', 'bytes')
  response.setHeader('Cache-Control', 'private, no-store')
  response.setHeader('Referrer-Policy', 'no-referrer')
  response.setHeader('X-Content-Type-Options', 'nosniff')
  response.setHeader('Content-Type', mediaContentType(filePath))
  if (range === false) {
    response.setHeader('Content-Range', `bytes */${fileInfo.size}`)
    return response.status(416).end()
  }
  if (range) {
    response.status(206)
    response.setHeader('Content-Range', `bytes ${range.start}-${range.end}/${fileInfo.size}`)
    response.setHeader('Content-Length', String(range.end - range.start + 1))
    if (headOnly) return response.end()
    const stream = createReadStream(filePath, { start: range.start, end: range.end })
    stream.on('error', () => { if (!response.headersSent) response.status(500).end(); else response.destroy() })
    response.on('close', () => stream.destroy())
    return stream.pipe(response)
  }

  response.status(200)
  response.setHeader('Content-Length', String(fileInfo.size))
  if (headOnly || fileInfo.size === 0) return response.end()
  const stream = createReadStream(filePath)
  stream.on('error', () => { if (!response.headersSent) response.status(500).end(); else response.destroy() })
  response.on('close', () => stream.destroy())
  return stream.pipe(response)
}

async function resolvePlaybackFile(mediaId: string, token: unknown): Promise<{ status: number } | { filePath: string; fingerprint: string; mediaRef: string }> {
  if (!isUuid(mediaId) || typeof token !== 'string' || token.length > 2048) return { status: 401 }
  const claims = verifyPlaybackToken(token)
  if (!claims || claims.mediaId !== mediaId) return { status: 401 }
  const [profileResult, itemResult] = await Promise.all([
    database.from('profiles').select('account_status').eq('id', claims.sub).maybeSingle(),
    database.from('media_items').select('media_type, media_ref, source_id, availability').eq('id', mediaId).maybeSingle(),
  ])
  if (profileResult.error || itemResult.error) return { status: 503 }
  if (!profileResult.data || profileResult.data.account_status !== 'active') return { status: 403 }
  const item = itemResult.data
  if (!item || !item.media_ref || !item.source_id || !['movie', 'episode'].includes(item.media_type)) return { status: 404 }
  if (item.availability !== 'available') return { status: 503 }
  const { data: source, error: sourceError } = await database.from('media_sources').select('status').eq('id', item.source_id).maybeSingle()
  if (sourceError) return { status: 503 }
  if (!source || source.status !== 'online') return { status: 503 }
  const indexed = await findIndexedMediaFile(item.media_ref as string)
  const localSource = (await readSources()).find((entry) => entry.id === item.source_id)
  if (!indexed || !localSource || indexed.sourceId !== item.source_id) return { status: 503 }
  try { return { filePath: await validateIndexedMediaFile(localSource.rootPath, indexed.filePath), fingerprint: indexed.fingerprint, mediaRef: item.media_ref as string } }
  catch { return { status: 503 } }
}

async function serveSubtitle(request: Request, response: Response) {
  const mediaId = request.params.mediaId
  const trackNumber = request.params.trackNumber
  if (typeof mediaId !== 'string' || typeof trackNumber !== 'string' || !/^\d{1,3}$/.test(trackNumber)) return response.status(404).end()
  const resolved = await resolvePlaybackFile(mediaId, request.query.token)
  if ('status' in resolved) return response.status(resolved.status).end()
  const indexed = await findIndexedMediaFile(resolved.mediaRef)
  const subtitle = indexed?.subtitles[Number(trackNumber)]
  if (!subtitle) return response.status(404).end()
  const localSource = (await readSources()).find((entry) => entry.id === indexed.sourceId)
  if (!localSource) return response.status(503).end()
  let subtitlePath: string
  try { subtitlePath = await validateIndexedMediaFile(localSource.rootPath, subtitle.filePath) }
  catch { return response.status(404).end() }
  try {
    const info = await stat(subtitlePath)
    if (info.size > 8 * 1024 * 1024) return response.status(413).end()
    const raw = await readFile(subtitlePath, 'utf8')
    const text = extname(subtitlePath).toLowerCase() === '.srt' ? convertSrtToVtt(raw) : raw.replace(/^\uFEFF/, '')
    response.setHeader('Content-Type', 'text/vtt; charset=utf-8')
    response.setHeader('Cache-Control', 'private, no-store')
    response.setHeader('X-Content-Type-Options', 'nosniff')
    response.setHeader('Referrer-Policy', 'no-referrer')
    return response.send(text.startsWith('WEBVTT') ? text : `WEBVTT\n\n${text}`)
  } catch { return response.status(404).end() }
}

function convertSrtToVtt(input: string) {
  const content = input.replace(/^\uFEFF/, '').replace(/\r\n?/g, '\n')
    .replace(/^\s*\d+\s*\n(?=\d{2}:\d{2}:\d{2},\d{3}\s+-->)/gm, '')
    .replace(/(\d{2}:\d{2}:\d{2}),(\d{3})\s+-->/g, '$1.$2 -->')
    .trim()
  return `WEBVTT\n\n${content}\n`
}

async function serveHlsPlaylist(request: Request, response: Response) {
  if (!(await isFfmpegAvailable())) return response.status(501).json({ error: 'FFmpeg transcoding is not available.' })
  const mediaId = request.params.mediaId
  if (typeof mediaId !== 'string') return response.status(401).end()
  const token = request.query.token
  const resolved = await resolvePlaybackFile(mediaId, token)
  if ('status' in resolved) return response.status(resolved.status).end()
  const playlistName = request.params.resourceName
  if (typeof playlistName !== 'string' || !/^(?:index|stream_\d+)\.m3u8$/.test(playlistName)) return response.status(404).end()
  let session: HlsSession
  if (playlistName === 'index.m3u8') {
    try { session = await prepareHlsSession(mediaId, resolved.fingerprint, resolved.filePath) }
    catch (error) { return response.status(503).json({ error: error instanceof Error ? error.message : 'Transcoding could not start.' }) }
  } else {
    const existing = findHlsSession(mediaId, resolved.fingerprint)
    if (!existing) return response.status(404).end()
    session = existing
  }
  let playlist: string
  try { playlist = await readHlsPlaylist(session, playlistName) }
  catch { return response.status(503).end() }
  const tokenText = encodeURIComponent(token as string)
  const routeFor = (name: string) => `/api/hls/${mediaId}/${encodeURIComponent(name)}?token=${tokenText}`
  const publicPlaylist = playlist.replace(/URI="([^"]+)"/g, (_match, name: string) => `URI="${routeFor(name)}"`).split(/\r?\n/).map((line) => {
    const fileName = line.trim()
    return fileName && !fileName.startsWith('#')
      ? routeFor(fileName)
      : line
  }).join('\n')
  response.setHeader('Content-Type', 'application/vnd.apple.mpegurl')
  response.setHeader('Cache-Control', 'private, no-store')
  response.setHeader('Referrer-Policy', 'no-referrer')
  return response.send(publicPlaylist)
}

async function serveHlsSegment(request: Request, response: Response) {
  const mediaId = request.params.mediaId
  const resourceName = request.params.resourceName
  if (typeof mediaId !== 'string' || typeof resourceName !== 'string') return response.status(401).end()
  const token = request.query.token
  const resolved = await resolvePlaybackFile(mediaId, token)
  if ('status' in resolved) return response.status(resolved.status).end()
  const session = findHlsSession(mediaId, resolved.fingerprint)
  const segmentPath = session ? hlsSegmentPath(session, resourceName) : null
  if (!session || !segmentPath) return response.status(404).end()
  touchHlsSession(session)
  try {
    const segmentInfo = await stat(segmentPath)
    response.setHeader('Content-Type', 'video/mp2t')
    response.setHeader('Content-Length', String(segmentInfo.size))
    response.setHeader('Cache-Control', 'private, no-store')
    response.setHeader('X-Content-Type-Options', 'nosniff')
    const stream = createReadStream(segmentPath)
    stream.on('error', () => { if (!response.headersSent) response.status(500).end(); else response.destroy() })
    response.on('close', () => stream.destroy())
    return stream.pipe(response)
  } catch { return response.status(404).end() }
}

function mediaContentType(filePath: string) {
  const extension = extname(filePath).toLowerCase()
  const types: Record<string, string> = {
    '.mp4': 'video/mp4', '.m4v': 'video/mp4', '.mkv': 'video/x-matroska', '.webm': 'video/webm',
    '.mov': 'video/quicktime', '.avi': 'video/x-msvideo', '.wmv': 'video/x-ms-wmv', '.mpg': 'video/mpeg',
    '.mpeg': 'video/mpeg', '.ts': 'video/mp2t', '.m2ts': 'video/mp2t', '.3gp': 'video/3gpp', '.ogv': 'video/ogg',
  }
  return types[extension] || 'application/octet-stream'
}

const server = app.listen(config.port, config.host, () => {
  console.info(`SineTambay media server listening at http://${config.host}:${config.port}`)
  void checkSourceAvailability()
})
const availabilityTimer = setInterval(() => void checkSourceAvailability(), 30_000)

async function shutdown() {
  clearInterval(availabilityTimer)
  stopAllTranscodes()
  server.close(() => process.exit(0))
  setTimeout(() => process.exit(1), 10_000).unref()
}
process.on('SIGINT', () => void shutdown())
process.on('SIGTERM', () => void shutdown())
