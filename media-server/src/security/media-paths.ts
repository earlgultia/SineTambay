import { lstat, realpath, stat } from 'node:fs/promises'
import { dirname, isAbsolute, relative, resolve, sep } from 'node:path'
import { config } from '../config.js'

export async function validateMediaDirectory(requestedPath: string): Promise<string> {
  if (!isAbsolute(requestedPath)) throw new Error('The source path must be an absolute directory path.')
  let candidate: string
  try { candidate = await realpath(resolve(requestedPath)) }
  catch { throw Object.assign(new Error('The source folder is unavailable. Connect the drive and check the folder path.'), { code: 'ENOENT' }) }
  if (!(await stat(candidate)).isDirectory()) throw new Error('The selected path must be a directory.')

  for (const allowedRoot of config.allowedRoots) {
    try {
      const root = await realpath(allowedRoot)
      const remainder = relative(root, candidate)
      if (remainder === '' || (remainder !== '..' && !remainder.startsWith(`..${sep}`) && !isAbsolute(remainder))) return candidate
    } catch { /* Configured drives may be disconnected while the server starts. */ }
  }
  throw new Error('This folder is outside MEDIA_ALLOWED_ROOTS. Add its parent drive/folder to the server configuration first.')
}

export async function validateIndexedMediaFile(sourceRoot: string, indexedPath: string): Promise<string> {
  const realRoot = await validateMediaDirectory(sourceRoot)
  const requestedCandidate = resolve(indexedPath)
  const insideRoot = (value: string) => value === '' || (value !== '..' && !value.startsWith(`..${sep}`) && !isAbsolute(value))
  if (!insideRoot(relative(realRoot, requestedCandidate))) throw new Error('Indexed media file is outside its registered folder.')
  const rootCandidate = resolve(realRoot, relative(realRoot, requestedCandidate))
  const originalInfo = await lstat(rootCandidate)
  if (!originalInfo.isFile() || originalInfo.isSymbolicLink()) throw new Error('Indexed media file is no longer a regular file.')
  const candidate = await realpath(rootCandidate)
  const realParent = await realpath(dirname(candidate))
  const rootRemainder = relative(realRoot, candidate)
  const parentRemainder = relative(realRoot, realParent)
  if (!insideRoot(rootRemainder) || !insideRoot(parentRemainder)) throw new Error('Indexed media file is outside its registered folder.')
  if (!(await stat(candidate)).isFile()) throw new Error('Indexed media file is not available.')
  return candidate
}
