import { mkdir, readFile, rename, writeFile } from 'node:fs/promises'
import { randomUUID } from 'node:crypto'
import { isAbsolute, join, relative, sep } from 'node:path'
import { config } from '../config.js'

export interface MediaSource {
  id: string
  name: string
  rootPath: string
  createdAt: string
  status: 'online' | 'offline' | 'scanning' | 'error' | 'unknown'
  fileCount: number
  lastScanAt: string | null
  lastError: string | null
}

const sourcesPath = join(config.dataDir, 'sources.json')

export async function readSources(): Promise<MediaSource[]> {
  try {
    const parsed: unknown = JSON.parse(await readFile(sourcesPath, 'utf8'))
    return Array.isArray(parsed) ? parsed as MediaSource[] : []
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === 'ENOENT') return []
    throw error
  }
}

async function writeSources(sources: MediaSource[]) {
  await mkdir(config.dataDir, { recursive: true })
  const temporary = `${sourcesPath}.${process.pid}.tmp`
  await writeFile(temporary, `${JSON.stringify(sources, null, 2)}\n`, { encoding: 'utf8', mode: 0o600 })
  await rename(temporary, sourcesPath)
}

export async function addSource(name: string, rootPath: string): Promise<MediaSource> {
  const sources = await readSources()
  if (sources.some((source) => containsPath(source.rootPath, rootPath) || containsPath(rootPath, source.rootPath))) {
    throw new Error('Media source folders cannot overlap. Register a parent folder or separate folders, but not both.')
  }
  const source: MediaSource = {
    id: randomUUID(), name, rootPath, createdAt: new Date().toISOString(),
    status: 'unknown', fileCount: 0, lastScanAt: null, lastError: null,
  }
  sources.push(source)
  await writeSources(sources)
  return source
}

function containsPath(parent: string, child: string) {
  const remainder = relative(parent, child)
  return remainder === '' || (remainder !== '..' && !remainder.startsWith(`..${sep}`) && !isAbsolute(remainder))
}

export async function updateSource(id: string, patch: Partial<Pick<MediaSource, 'status' | 'fileCount' | 'lastScanAt' | 'lastError'>>) {
  const sources = await readSources()
  const index = sources.findIndex((source) => source.id === id)
  if (index < 0) throw new Error('Media source was not found.')
  sources[index] = { ...sources[index], ...patch }
  await writeSources(sources)
  return sources[index]
}

export async function removeSource(id: string) {
  const sources = await readSources()
  const filtered = sources.filter((source) => source.id !== id)
  if (filtered.length === sources.length) throw new Error('Media source was not found.')
  await writeSources(filtered)
}

export function safeSource(source: MediaSource) {
  return {
    id: source.id,
    name: source.name,
    status: source.status,
    fileCount: source.fileCount,
    lastScanAt: source.lastScanAt,
    lastError: source.lastError,
  }
}
