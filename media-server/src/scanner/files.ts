import { lstat, readdir, realpath, stat } from 'node:fs/promises'
import { basename, extname, isAbsolute, join, relative, sep } from 'node:path'

const VIDEO_EXTENSIONS = new Set(['.mkv', '.mp4', '.m4v', '.avi', '.mov', '.wmv', '.webm', '.mpg', '.mpeg', '.ts', '.m2ts', '.3gp', '.ogv'])
const SUBTITLE_EXTENSIONS = new Set(['.srt', '.vtt'])

export interface ScannedSubtitle { filePath: string; language: string; label: string }

export interface ScannedFile {
  fullPath: string
  relativePath: string
  fileName: string
  sizeBytes: number
  modifiedAt: string
  fingerprint: string
  mediaType: 'movie' | 'episode'
  title: string
  year: number | null
  seriesTitle: string | null
  seasonNumber: number | null
  episodeNumber: number | null
  subtitles: ScannedSubtitle[]
}

export async function scanDirectory(root: string): Promise<ScannedFile[]> {
  const actualRoot = await realpath(root)
  const output: ScannedFile[] = []
  const folders = [actualRoot]
  while (folders.length) {
    const requestedFolder = folders.pop()!
    let folderInfo
    try { folderInfo = await lstat(requestedFolder) }
    catch (error) {
      if ((error as NodeJS.ErrnoException).code === 'ENOENT') continue
      throw error
    }
    if (!folderInfo.isDirectory() || folderInfo.isSymbolicLink()) continue
    let folder: string
    try { folder = await realpath(requestedFolder) }
    catch (error) {
      if ((error as NodeJS.ErrnoException).code === 'ENOENT') continue
      throw error
    }
    if (!isInside(actualRoot, folder)) continue
    let entries
    try { entries = await readdir(folder, { withFileTypes: true }) }
    catch (error) {
      if ((error as NodeJS.ErrnoException).code === 'ENOENT') continue
      throw error
    }
    const subtitlesByStem = new Map<string, ScannedSubtitle[]>()
    for (const sidecar of entries) {
      if (!sidecar.isFile() || sidecar.isSymbolicLink() || !SUBTITLE_EXTENSIONS.has(extname(sidecar.name).toLowerCase())) continue
      const subtitleStem = basename(sidecar.name, extname(sidecar.name))
      const languageMatch = subtitleStem.match(/^(.*?)(?:[._ -]([a-z]{2,3}(?:-[a-z]{2})?))?$/i)
      const stem = (languageMatch?.[1] || subtitleStem).toLocaleLowerCase()
      const language = (languageMatch?.[2] || 'und').toLocaleLowerCase()
      const label = subtitleLabel(language)
      const track = { filePath: join(folder, sidecar.name), language, label }
      subtitlesByStem.set(stem, [...(subtitlesByStem.get(stem) ?? []), track])
    }
    for (const entry of entries) {
      const requestedPath = join(folder, entry.name)
      if (entry.isSymbolicLink()) continue
      if (entry.isDirectory()) { folders.push(requestedPath); continue }
      if (!entry.isFile() || !VIDEO_EXTENSIONS.has(extname(entry.name).toLowerCase())) continue

      const fileInfo = await lstat(requestedPath)
      if (!fileInfo.isFile() || fileInfo.isSymbolicLink()) continue
      const fullPath = await realpath(requestedPath)
      if (!isInside(actualRoot, fullPath)) continue
      const info = await stat(fullPath)
      const fileName = basename(entry.name, extname(entry.name))
      const relativePath = relative(actualRoot, fullPath)
      const series = parseEpisode(fileName, relativePath)
      const yearText = fileName.match(/\b(18\d{2}|19\d{2}|20\d{2}|21\d{2})\b/)?.[1]
      output.push({
        fullPath,
        relativePath,
        fileName: entry.name,
        sizeBytes: info.size,
        modifiedAt: info.mtime.toISOString(),
        fingerprint: `${info.size}:${info.mtimeMs}`,
        mediaType: series ? 'episode' : 'movie',
        title: series?.episodeTitle || cleanTitle(fileName),
        year: yearText ? Number(yearText) : null,
        seriesTitle: series?.seriesTitle || null,
        seasonNumber: series?.seasonNumber ?? null,
        episodeNumber: series?.episodeNumber ?? null,
        subtitles: subtitlesByStem.get(fileName.toLocaleLowerCase()) ?? [],
      })
    }
  }
  return output
}

function subtitleLabel(language: string) {
  const names: Record<string, string> = { en: 'English', eng: 'English', tl: 'Filipino', fil: 'Filipino', es: 'Spanish', spa: 'Spanish', ja: 'Japanese', jpn: 'Japanese', ko: 'Korean', kor: 'Korean', zh: 'Chinese', zho: 'Chinese' }
  return names[language] || (language === 'und' ? 'Subtitles' : language.toUpperCase())
}

function isInside(root: string, candidate: string) {
  const remainder = relative(root, candidate)
  return remainder === '' || (remainder !== '..' && !remainder.startsWith(`..${sep}`) && !isAbsolute(remainder))
}

function parseEpisode(fileName: string, relativePath: string) {
  const directories = relativePath.split(/[\\/]/).slice(0, -1).filter(Boolean)
  const match = fileName.match(/\bS(\d{1,2})[ ._-]*E(\d{1,3})\b/i) || fileName.match(/\b(\d{1,2})x(\d{1,3})\b/i)
  const seasonFolder = relativePath.match(/season[ ._-]*(\d{1,2})/i)
  const episodeWord = fileName.match(/\b(?:episode|ep)[ ._-]*(\d{1,3})\b/i)
  if (!match && (!seasonFolder || !episodeWord)) return null
  const seasonNumber = Number(match?.[1] || seasonFolder?.[1])
  const episodeNumber = Number(match?.[2] || episodeWord?.[1])
  const marker = match?.[0] || episodeWord?.[0] || ''
  const episodeAt = match?.index ?? (episodeWord ? fileName.indexOf(episodeWord[0]) : 0)
  const before = fileName.slice(0, episodeAt).replace(/[._-]+$/g, '').trim()
  const seasonIndex = directories.findIndex((directory) => /^season[ ._-]*\d{1,2}/i.test(directory))
  const parentSeries = seasonIndex > 0 ? directories.slice(0, seasonIndex).join(' ') : directories[0]
  const seriesTitle = cleanTitle(before || parentSeries || 'Unknown Series')
  const episodeTail = fileName.slice(episodeAt + marker.length).replace(/^[ ._-]+/, '')
  const episodeTitle = cleanTitle(episodeTail) || `Episode ${episodeNumber}`
  return { seriesTitle, seasonNumber, episodeNumber, episodeTitle }
}

function cleanTitle(value: string) {
  return value
    .replace(/\[[^\]]*\]/g, ' ')
    .replace(/\((?:19|20)\d{2}\)/g, ' ')
    .replace(/\b(18\d{2}|19\d{2}|20\d{2}|21\d{2})\b/g, ' ')
    .replace(/\b(2160p|1080p|720p|480p|4k|uhd|hdr10?|web[- ]?dl|webrip|bluray|blu[- ]?ray|hdtv|x26[45]|h26[45]|dvdrip)\b/gi, ' ')
    .replace(/[._-]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
}
