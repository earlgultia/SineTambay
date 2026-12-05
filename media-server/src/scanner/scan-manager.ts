import { createHash } from 'node:crypto'
import { stat } from 'node:fs/promises'
import type { MediaSource } from '../store/sources.js'
import { readSources, updateSource } from '../store/sources.js'
import { database } from '../supabase.js'
import { scanDirectory, type ScannedFile } from './files.js'
import { matchTmdb, tmdbFields } from './tmdb.js'
import { config } from '../config.js'
import { validateMediaDirectory } from '../security/media-paths.js'
import { removeSourceMediaIndex, replaceSourceMediaIndex } from '../store/media-index.js'

export interface ScanReport {
  sourceId: string
  status: 'queued' | 'scanning' | 'complete' | 'error'
  startedAt: string
  finishedAt?: string
  totalFiles?: number
  added?: number
  updated?: number
  unchanged?: number
  offline?: number
  duplicateCandidates?: number
  duplicateDetails?: { title: string; mediaType: 'movie' | 'episode'; copies: number; files: string[] }[]
  metadataReview?: { title: string; mediaType: 'movie' | 'show'; year: number | null }[]
  message?: string
}

const reports = new Map<string, ScanReport>()
let activeSourceId: string | null = null
let availabilityCheckRunning = false

function stableUuid(value: string) {
  const hash = createHash('sha256').update(value.toLocaleLowerCase()).digest('hex').slice(0, 32).split('')
  hash[12] = '5'
  hash[16] = ((parseInt(hash[16], 16) & 0x3) | 0x8).toString(16)
  const hex = hash.join('')
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`
}

function normalized(value: string) { return value.toLocaleLowerCase().replace(/[^a-z0-9]+/g, ' ').trim() }
function metadataRecord(value: unknown): Record<string, unknown> { return value && typeof value === 'object' ? value as Record<string, unknown> : {} }
function shouldLookupTmdb(metadata: Record<string, unknown>) {
  if (!config.tmdbApiKey || metadata.tmdb_id) return false
  const checkedAt = typeof metadata.tmdb_checked_at === 'string' ? Date.parse(metadata.tmdb_checked_at) : 0
  return !checkedAt || Date.now() - checkedAt > 30 * 24 * 60 * 60 * 1000
}

export function getScanReports() { return [...reports.values()].sort((a, b) => b.startedAt.localeCompare(a.startedAt)) }
export function getActiveScan() { return activeSourceId }

export async function checkSourceAvailability() {
  if (availabilityCheckRunning) return
  availabilityCheckRunning = true
  try {
    for (const source of await readSources()) {
      if (source.status === 'scanning') continue
      let available = false
      try { available = (await stat(source.rootPath)).isDirectory() }
      catch (error) {
        const code = error && typeof error === 'object' && 'code' in error ? String(error.code) : ''
        if (!['ENOENT', 'ENOTREADY', 'EACCES', 'EPERM', 'ENODEV'].includes(code)) continue
      }
      const nextStatus = available ? (source.status === 'offline' ? 'unknown' : source.status) : 'offline'
      if (nextStatus === source.status) continue
      const message = available ? null : 'The source folder is unavailable. Reconnect its drive and scan again.'
      const { error: sourceError } = await database.from('media_sources').update({ status: nextStatus, last_error: message }).eq('id', source.id)
      if (sourceError) { console.error(`Could not update source availability for ${source.id}:`, sourceError); continue }
      if (!available) {
        const { error: mediaError } = await database.from('media_items').update({ availability: 'offline' }).eq('source_id', source.id)
        if (mediaError) { console.error(`Could not mark media offline for ${source.id}:`, mediaError); continue }
      }
      await updateSource(source.id, { status: nextStatus, lastError: message })
    }
  } catch (error) { console.error('Media source availability check failed:', error) }
  finally { availabilityCheckRunning = false }
}

export async function startScan(sourceId: string) {
  const sources = await readSources()
  const source = sources.find((candidate) => candidate.id === sourceId)
  if (!source) throw new Error('Media source was not found.')
  if (activeSourceId) throw new Error('Another media scan is already running.')
  const report: ScanReport = { sourceId, status: 'queued', startedAt: new Date().toISOString() }
  reports.set(sourceId, report)
  activeSourceId = sourceId
  void runScan(source)
  return report
}

async function runScan(source: MediaSource) {
  const report = reports.get(source.id)!
  report.status = 'scanning'
  try {
    await updateSource(source.id, { status: 'scanning', lastError: null })
    const { error: sourceWriteError } = await database.from('media_sources').upsert({
      id: source.id, name: source.name, status: 'scanning', last_error: null,
    }, { onConflict: 'id' })
    if (sourceWriteError) throw sourceWriteError

    const verifiedRoot = await validateMediaDirectory(source.rootPath)
    const files = await scanDirectory(verifiedRoot)
    await replaceSourceMediaIndex(source.id, files.map((file) => ({
      mediaRef: stableUuid(`file:${file.fullPath}`), sourceId: source.id,
      filePath: file.fullPath, fingerprint: file.fingerprint,
      subtitles: file.subtitles,
    })))
    const { data: currentRows, error: currentError } = await database.from('media_items')
      .select('id, media_ref, metadata, availability').eq('source_id', source.id)
    if (currentError) throw currentError
    const currentByRef = new Map<string, { id: string; metadata: Record<string, unknown>; availability: string }>(
      (currentRows ?? []).filter((row) => typeof row.media_ref === 'string').map((row) => [
        row.media_ref as string,
        { id: row.id as string, metadata: metadataRecord(row.metadata), availability: row.availability as string },
      ]),
    )

    const seriesNames = [...new Set(files.filter((file) => file.mediaType === 'episode').map((file) => file.seriesTitle!).filter(Boolean))]
    const seriesRefs = seriesNames.map((name) => stableUuid(`show:${normalized(name)}`))
    const existingShows = seriesRefs.length ? await database.from('media_items').select('id, media_ref, metadata')
      .in('media_ref', seriesRefs).then(({ data, error }) => {
        if (error) throw error
        return new Map<string, { id: string; metadata: Record<string, unknown> }>((data ?? []).map((row) => [
          row.media_ref as string, { id: row.id as string, metadata: metadataRecord(row.metadata) },
        ]))
      }) : new Map<string, { id: string; metadata: Record<string, unknown> }>()
    const showIds = new Map<string, string>()
    const metadataReview: NonNullable<ScanReport['metadataReview']> = []
    let added = 0
    let updated = 0
    let unchanged = 0
    const filePayloads: Record<string, unknown>[] = []

    for (const name of seriesNames) {
      const ref = stableUuid(`show:${normalized(name)}`)
      const previous = existingShows.get(ref)
      if (previous && !shouldLookupTmdb(previous.metadata)) {
        showIds.set(normalized(name), previous.id)
        continue
      }
      let tmdb = null
      let tmdbLookupCompleted = false
      if (shouldLookupTmdb(previous?.metadata ?? {})) {
        try { tmdb = await matchTmdb(name, null, 'show'); tmdbLookupCompleted = true }
        catch (error) { console.warn('TMDB show metadata lookup failed; continuing without enrichment.', error) }
        if (tmdbLookupCompleted && !tmdb && config.tmdbApiKey) metadataReview.push({ title: name, mediaType: 'show', year: null })
      }
      const fields = tmdbFields(tmdb)
      const payload = {
        media_ref: ref,
        media_type: 'show',
        title: name,
        overview: fields.overview || '',
        release_year: fields.release_year,
        rating: fields.rating,
        poster_url: fields.poster_url,
        backdrop_url: fields.backdrop_url,
        availability: 'available',
        source_id: null,
        metadata: { ...previous?.metadata, ...fields.metadata, scanner_managed: true, ...(tmdbLookupCompleted ? { tmdb_checked_at: new Date().toISOString(), tmdb_match_status: tmdb ? 'matched' : 'review' } : {}) },
      }
      const { data, error } = await database.from('media_items').upsert(payload, { onConflict: 'media_ref' }).select('id, media_ref').single()
      if (error) throw error
      showIds.set(normalized(name), data.id as string)
      if (!previous) added++
      else updated++
    }

    const presentRefs = new Set<string>()
    for (const file of files) {
      const ref = stableUuid(`file:${file.fullPath}`)
      presentRefs.add(ref)
      const previous = currentByRef.get(ref)
      const previousMetadata = previous?.metadata ?? {}
      const changed = !previous || previousMetadata.scan_fingerprint !== file.fingerprint || previous.availability !== 'available' || (file.mediaType === 'movie' && shouldLookupTmdb(previousMetadata))
      if (!changed) { unchanged++; continue }

      let tmdb = null
      let tmdbLookupCompleted = false
      const isMovie = file.mediaType === 'movie'
      if (isMovie && shouldLookupTmdb(previousMetadata)) {
        try { tmdb = await matchTmdb(file.title, file.year, 'movie'); tmdbLookupCompleted = true }
        catch (error) { console.warn('TMDB movie metadata lookup failed; continuing without enrichment.', error) }
        if (tmdbLookupCompleted && !tmdb && config.tmdbApiKey) metadataReview.push({ title: file.title, mediaType: 'movie', year: file.year })
      }
      const fields = tmdbFields(tmdb)
      const payload = {
        media_ref: ref,
        media_type: file.mediaType,
        title: file.title,
        overview: fields.overview || '',
        release_year: file.year ?? fields.release_year,
        runtime_minutes: null,
        rating: fields.rating,
        poster_url: fields.poster_url,
        backdrop_url: fields.backdrop_url,
        availability: 'available',
        show_id: file.mediaType === 'episode' ? showIds.get(normalized(file.seriesTitle || '')) ?? null : null,
        season_number: file.seasonNumber,
        episode_number: file.episodeNumber,
        source_id: source.id,
        metadata: {
          ...previousMetadata,
          ...fields.metadata,
          ...(isMovie && tmdbLookupCompleted ? { tmdb_checked_at: new Date().toISOString(), tmdb_match_status: tmdb ? 'matched' : 'review' } : {}),
          source_file_name: file.fileName,
          scan_fingerprint: file.fingerprint,
          file_size_bytes: file.sizeBytes,
          file_modified_at: file.modifiedAt,
        },
      }
      filePayloads.push(payload)
      if (previous) updated++
      else added++
    }

    for (let index = 0; index < filePayloads.length; index += 100) {
      const { error } = await database.from('media_items').upsert(filePayloads.slice(index, index + 100), { onConflict: 'media_ref' })
      if (error) throw error
    }

    const staleRefs = [...currentByRef.keys()].filter((ref) => !presentRefs.has(ref))
    for (let index = 0; index < staleRefs.length; index += 100) {
      const batch = staleRefs.slice(index, index + 100)
      const { error } = await database.from('media_items').update({ availability: 'offline' }).eq('source_id', source.id).in('media_ref', batch)
      if (error) throw error
    }

    const duplicateGroups = findDuplicateCandidates(files)
    const duplicateCandidates = duplicateGroups.reduce((sum, group) => sum + group.copies - 1, 0)
    const duplicateDetails = duplicateGroups.slice(0, 100)
    const finishedAt = new Date().toISOString()
    const { error: sourceUpdateError } = await database.from('media_sources').upsert({
      id: source.id, name: source.name, status: 'online', file_count: files.length,
      last_scan_at: finishedAt, last_error: null,
    }, { onConflict: 'id' })
    if (sourceUpdateError) throw sourceUpdateError
    await updateSource(source.id, { status: 'online', fileCount: files.length, lastScanAt: finishedAt, lastError: null })
    Object.assign(report, { status: 'complete', finishedAt, totalFiles: files.length, added, updated, unchanged, offline: staleRefs.length, duplicateCandidates, duplicateDetails, metadataReview: metadataReview.slice(0, 200) })
  } catch (cause) {
    const errorCode = cause && typeof cause === 'object' && 'code' in cause ? String(cause.code) : ''
    const isUnavailable = ['ENOENT', 'ENOTREADY', 'EACCES', 'EPERM'].includes(errorCode)
    const message = isUnavailable ? 'The source folder is unavailable. Reconnect its drive and scan again.' : 'The scan failed. Check the media server logs for details.'
    const finishedAt = new Date().toISOString()
    try {
      const nextStatus = isUnavailable ? 'offline' : 'error'
      if (isUnavailable) await database.from('media_items').update({ availability: 'offline' }).eq('source_id', source.id)
      await database.from('media_sources').upsert({ id: source.id, name: source.name, status: nextStatus, last_error: message }, { onConflict: 'id' })
      await updateSource(source.id, { status: nextStatus, lastError: message, lastScanAt: finishedAt })
    } catch { /* Keep the original scan report if the backend is unreachable too. */ }
    Object.assign(report, { status: 'error', finishedAt, message })
    console.error(`Media scan failed for source ${source.id}:`, cause)
  } finally {
    activeSourceId = null
  }
}

function findDuplicateCandidates(files: ScannedFile[]) {
  const groups = new Map<string, { title: string; mediaType: 'movie' | 'episode'; files: string[] }>()
  for (const file of files) {
    const title = file.mediaType === 'episode'
      ? `${normalized(file.seriesTitle || '')}:${file.seasonNumber}:${file.episodeNumber}`
      : `${normalized(file.title)}:${file.year || ''}`
    const key = `${file.mediaType}:${title}:${file.sizeBytes}`
    const existing = groups.get(key) ?? { title: file.mediaType === 'episode' ? `${file.seriesTitle} · S${String(file.seasonNumber ?? 1).padStart(2, '0')} E${String(file.episodeNumber ?? 1).padStart(2, '0')}` : file.title, mediaType: file.mediaType, files: [] }
    existing.files.push(file.fileName)
    groups.set(key, existing)
  }
  return [...groups.values()].filter((group) => group.files.length > 1)
    .map((group) => ({ ...group, copies: group.files.length }))
    .sort((a, b) => b.copies - a.copies || a.title.localeCompare(b.title))
}

export async function unregisterSource(source: MediaSource) {
  const { error: itemError } = await database.from('media_items').update({ availability: 'offline', source_id: null }).eq('source_id', source.id)
  if (itemError) throw itemError
  const { error: sourceError } = await database.from('media_sources').delete().eq('id', source.id)
  if (sourceError) throw sourceError
  await removeSourceMediaIndex(source.id)
}
