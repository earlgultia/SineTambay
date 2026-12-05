import { mkdir, readFile, rename, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { config } from '../config.js'

export interface IndexedMediaFile {
  mediaRef: string
  sourceId: string
  filePath: string
  fingerprint: string
  subtitles: Array<{ filePath: string; language: string; label: string }>
}

const indexPath = join(config.dataDir, 'media-index.json')

export async function readMediaIndex(): Promise<IndexedMediaFile[]> {
  try {
    const value: unknown = JSON.parse(await readFile(indexPath, 'utf8'))
    return Array.isArray(value) ? value as IndexedMediaFile[] : []
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === 'ENOENT') return []
    throw error
  }
}

async function writeMediaIndex(index: IndexedMediaFile[]) {
  await mkdir(config.dataDir, { recursive: true })
  const temporary = `${indexPath}.${process.pid}.tmp`
  await writeFile(temporary, `${JSON.stringify(index, null, 2)}\n`, { encoding: 'utf8', mode: 0o600 })
  await rename(temporary, indexPath)
}

export async function replaceSourceMediaIndex(sourceId: string, files: IndexedMediaFile[]) {
  const previous = await readMediaIndex()
  await writeMediaIndex([...previous.filter((entry) => entry.sourceId !== sourceId), ...files])
}

export async function removeSourceMediaIndex(sourceId: string) {
  const previous = await readMediaIndex()
  await writeMediaIndex(previous.filter((entry) => entry.sourceId !== sourceId))
}

export async function findIndexedMediaFile(mediaRef: string) {
  const index = await readMediaIndex()
  return index.find((entry) => entry.mediaRef === mediaRef) ?? null
}
