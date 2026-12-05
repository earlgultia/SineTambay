import { config } from '../config.js'

interface TmdbResult {
  id: number
  title?: string
  name?: string
  overview?: string
  release_date?: string
  first_air_date?: string
  vote_average?: number
  poster_path?: string | null
  backdrop_path?: string | null
}

const cache = new Map<string, TmdbResult | null>()
let lastRequestAt = 0

export async function matchTmdb(title: string, year: number | null, mediaType: 'movie' | 'show') {
  if (!config.tmdbApiKey) return null
  const cacheKey = `${mediaType}:${title.toLocaleLowerCase()}:${year || ''}`
  if (cache.has(cacheKey)) return cache.get(cacheKey) ?? null
  const waitMs = Math.max(0, 250 - (Date.now() - lastRequestAt))
  if (waitMs) await new Promise((resolve) => setTimeout(resolve, waitMs))
  const endpoint = mediaType === 'movie' ? 'movie' : 'tv'
  const parameters = new URLSearchParams({ api_key: config.tmdbApiKey, query: title, include_adult: 'false' })
  if (year) parameters.set(mediaType === 'movie' ? 'year' : 'first_air_date_year', String(year))
  const response = await fetch(`https://api.themoviedb.org/3/search/${endpoint}?${parameters}`, { signal: AbortSignal.timeout(10_000) })
  lastRequestAt = Date.now()
  if (!response.ok) throw new Error(`TMDB metadata lookup failed with HTTP ${response.status}.`)
  const payload = await response.json() as { results?: TmdbResult[] }
  const requestedTitle = normalizeTitle(title)
  const exactTitleResults = (payload.results ?? []).filter((candidate) => normalizeTitle(candidate.title || candidate.name || '') === requestedTitle)
  const yearOf = (candidate: TmdbResult) => {
    const date = candidate.release_date || candidate.first_air_date || ''
    return date ? Number(date.slice(0, 4)) || null : null
  }
  const eligible = year ? exactTitleResults.filter((candidate) => yearOf(candidate) === year) : exactTitleResults
  const result = eligible.length === 1 ? eligible[0] : null
  cache.set(cacheKey, result)
  return result
}

function normalizeTitle(value: string) {
  return value.normalize('NFKD').replace(/[\u0300-\u036f]/g, '').toLocaleLowerCase().replace(/[^a-z0-9]+/g, ' ').trim()
}

export function tmdbFields(result: TmdbResult | null) {
  if (!result) return { overview: '', release_year: null, rating: null, poster_url: null, backdrop_url: null, metadata: {} }
  const date = result.release_date || result.first_air_date || ''
  return {
    overview: result.overview || '',
    release_year: date ? Number(date.slice(0, 4)) || null : null,
    rating: typeof result.vote_average === 'number' ? Math.round(result.vote_average * 10) / 10 : null,
    poster_url: result.poster_path ? `https://image.tmdb.org/t/p/w500${result.poster_path}` : null,
    backdrop_url: result.backdrop_path ? `https://image.tmdb.org/t/p/w1280${result.backdrop_path}` : null,
    metadata: { tmdb_id: result.id },
  }
}
