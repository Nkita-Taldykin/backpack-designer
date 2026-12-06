const OUTSIDE = 'This glTF points outside its folder.'
const UNREADABLE = 'This model could not be read.'
const MAX_SIBLINGS = 32

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

/** The file name in this folder for a glTF URI, or null when the URI leaves the folder. */
export function siblingFileName(uri: string): string | null {
  if (!isSiblingFileName(uri)) return null
  try {
    return decodeURIComponent(uri)
  } catch {
    return null
  }
}

/** A glTF buffer or image name that stays in the same folder. No URLs and no parent paths. */
export function isSiblingFileName(uri: string): boolean {
  let decoded: string
  try {
    decoded = decodeURIComponent(uri)
  } catch {
    return false
  }
  if (decoded.length === 0 || decoded.length > 255) return false
  if (hasControlCharacter(decoded)) return false
  if (decoded.includes('/') || decoded.includes('\\') || decoded.includes(':')) return false
  if (decoded === '.' || decoded === '..') return false
  return true
}

function hasControlCharacter(value: string): boolean {
  for (let index = 0; index < value.length; index += 1) {
    if (value.charCodeAt(index) <= 31) return true
  }
  return false
}

/**
 * Names of extra files a glTF JSON asks for.
 * data: URIs stay inside the JSON. Anything outside the same folder is refused.
 */
export function gltfSiblingNames(text: string): { ok: true; names: string[] } | { ok: false; error: string } {
  let data: unknown
  try {
    data = JSON.parse(text) as unknown
  } catch {
    return { ok: false, error: UNREADABLE }
  }
  if (!isRecord(data)) return { ok: false, error: UNREADABLE }

  const names: string[] = []
  const seen = new Set<string>()
  for (const key of ['buffers', 'images'] as const) {
    const list = data[key]
    if (list === undefined) continue
    if (!Array.isArray(list)) return { ok: false, error: UNREADABLE }
    for (const item of list) {
      if (!isRecord(item) || item.uri === undefined) continue
      if (typeof item.uri !== 'string') return { ok: false, error: UNREADABLE }
      if (item.uri.startsWith('data:')) continue
      if (!isSiblingFileName(item.uri)) return { ok: false, error: OUTSIDE }
      if (seen.has(item.uri)) continue
      seen.add(item.uri)
      names.push(item.uri)
    }
  }
  if (names.length > MAX_SIBLINGS) return { ok: false, error: UNREADABLE }
  return { ok: true, names }
}
