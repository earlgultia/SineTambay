import { readdir, realpath, stat } from 'node:fs/promises'
import { basename, dirname, isAbsolute, relative, sep } from 'node:path'
import { config } from '../config.js'

export interface BrowseDirectory { name: string; path: string }

function isWithin(root: string, candidate: string) {
  const remainder = relative(root, candidate)
  return remainder === '' || (remainder !== '..' && !remainder.startsWith(`..${sep}`) && !isAbsolute(remainder))
}

async function getAvailableRoots() {
  const available: BrowseDirectory[] = []
  for (const allowedRoot of config.allowedRoots) {
    try {
      const path = await realpath(allowedRoot)
      if ((await stat(path)).isDirectory()) available.push({ name: basename(path) || path, path })
    } catch { /* A configured removable drive may not be connected yet. */ }
  }
  return available
}

export async function browseMediaDirectories(requestedPath?: string) {
  const roots = await getAvailableRoots()
  if (!requestedPath) return { currentPath: null, parentPath: null, roots, folders: [] as BrowseDirectory[] }
  const currentPath = await realpath(requestedPath)
  const root = roots.find((entry) => isWithin(entry.path, currentPath))
  if (!root || !(await stat(currentPath)).isDirectory()) throw new Error('That folder is outside the configured media roots or is unavailable.')

  const folders: BrowseDirectory[] = []
  for (const entry of await readdir(currentPath, { withFileTypes: true })) {
    if (!entry.isDirectory() || entry.isSymbolicLink()) continue
    try {
      const path = await realpath(`${currentPath}${sep}${entry.name}`)
      if (isWithin(root.path, path) && (await stat(path)).isDirectory()) folders.push({ name: entry.name, path })
    } catch { /* Ignore folders that disappeared or cannot be read. */ }
  }
  folders.sort((a, b) => a.name.localeCompare(b.name, undefined, { sensitivity: 'base' }))
  const parent = dirname(currentPath)
  const parentPath = parent !== currentPath && isWithin(root.path, parent) ? parent : null
  return { currentPath, parentPath, roots: [] as BrowseDirectory[], folders }
}
