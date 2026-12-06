import { stat, readFile } from 'node:fs/promises'
import path from 'node:path'
import { gltfSiblingNames, siblingFileName } from '../shared/gltfFolder'
import { PHOTO_EXTENSIONS, SILHOUETTE_FORMATS, fileBaseName, fileExtension } from '../shared/project'
import type { ReferenceFile, ReferenceKind } from '../shared/desktop'

const MAX_REFERENCE_BYTES = 32 * 1024 * 1024
const PHOTO_MISSING = 'The photo file was not found.'
const MODEL_MISSING = 'The model file was not found.'
const TOO_BIG = 'The file is larger than 32 MB.'
const SIBLING_MISSING = 'A file next to this glTF is missing.'
const OUTSIDE = 'This glTF points outside its folder.'
const UNREADABLE = 'This model could not be read.'

export type ReadReferenceResult = { ok: true; file: ReferenceFile } | { ok: false; error: string }

export async function readReferenceFile(kind: ReferenceKind, filePath: string): Promise<ReadReferenceResult> {
  const extension = fileExtension(filePath)
  if (kind === 'photo' && !PHOTO_EXTENSIONS.some((item) => item === extension)) {
    return { ok: false, error: 'This file type cannot be used as a photo.' }
  }
  if (kind === 'silhouette' && !SILHOUETTE_FORMATS.some((item) => item === extension)) {
    return { ok: false, error: 'This file type cannot be used as a model.' }
  }

  const missing = kind === 'photo' ? PHOTO_MISSING : MODEL_MISSING
  const main = await readLimited(filePath, missing)
  if ('error' in main) return { ok: false, error: main.error }

  const resources: ReferenceFile['resources'] = []
  if (extension === 'gltf') {
    const listed = gltfSiblingNames(main.bytes.toString('utf8'))
    if (!listed.ok) return listed
    const directory = path.dirname(filePath)
    for (const name of listed.names) {
      const fileName = siblingFileName(name)
      const sibling = fileName ? siblingInFolder(directory, fileName) : null
      if (!sibling) return { ok: false, error: OUTSIDE }
      const extra = await readLimited(sibling, SIBLING_MISSING)
      if ('error' in extra) return { ok: false, error: extra.error }
      resources.push({ name, bytes: new Uint8Array(extra.bytes) })
    }
  }

  return {
    ok: true,
    file: {
      filePath,
      name: fileBaseName(filePath),
      bytes: new Uint8Array(main.bytes),
      resources,
    },
  }
}

function siblingInFolder(directory: string, name: string): string | null {
  const full = path.resolve(directory, name)
  if (path.basename(full) !== name) return null
  if (path.resolve(path.dirname(full)) !== path.resolve(directory)) return null
  return full
}

async function readLimited(filePath: string, missing: string): Promise<{ bytes: Buffer } | { error: string }> {
  try {
    const info = await stat(filePath)
    if (!info.isFile()) return { error: missing }
    if (info.size > MAX_REFERENCE_BYTES) return { error: TOO_BIG }
    const bytes = await readFile(filePath)
    if (bytes.byteLength > MAX_REFERENCE_BYTES) return { error: TOO_BIG }
    return { bytes }
  } catch (error) {
    const code = typeof error === 'object' && error !== null && 'code' in error ? error.code : ''
    if (code === 'ENOENT' || code === 'ENOTDIR') return { error: missing }
    return { error: UNREADABLE }
  }
}
