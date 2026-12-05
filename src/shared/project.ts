export const SCHEMA_VERSION = 1

export const DEFAULT_WIDTH_CM = 30
export const DEFAULT_HEIGHT_CM = 45
export const DEFAULT_DEPTH_CM = 18

export const MIN_HANDLE_CM = 5
export const MAX_HANDLE_CM = 80

/**
 * Stage 1 stores only the backpack box.
 * Body measurements must stay out of this object. A later stage may add an
 * optional sibling field, and that change needs a new schema version.
 */
export type ProjectFile = {
  schemaVersion: typeof SCHEMA_VERSION
  product: {
    category: 'backpack'
    widthCm: number
    heightCm: number
    depthCm: number
  }
}

export class ProjectFileError extends Error {
  constructor(message: string) {
    super(message)
    this.name = 'ProjectFileError'
  }
}

export function createDefaultProject(): ProjectFile {
  return {
    schemaVersion: SCHEMA_VERSION,
    product: {
      category: 'backpack',
      widthCm: DEFAULT_WIDTH_CM,
      heightCm: DEFAULT_HEIGHT_CM,
      depthCm: DEFAULT_DEPTH_CM,
    },
  }
}

/** Liters from a box measured in centimeters. */
export function volumeLiters(widthCm: number, heightCm: number, depthCm: number): number {
  return (widthCm * heightCm * depthCm) / 1000
}

export function clampHandleCm(value: number): number {
  const rounded = Math.round(value * 10) / 10
  return Math.min(MAX_HANDLE_CM, Math.max(MIN_HANDLE_CM, rounded))
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

function readDimension(value: unknown, label: string): number {
  if (typeof value !== 'number' || !Number.isFinite(value) || value <= 0) {
    throw new ProjectFileError(`${label} must be a positive number of centimeters.`)
  }
  return value
}

function parseVersion1(data: Record<string, unknown>): ProjectFile {
  if (!isRecord(data.product)) {
    throw new ProjectFileError('This file has no product dimensions.')
  }
  if (data.product.category !== 'backpack') {
    throw new ProjectFileError('This version can open only a backpack project.')
  }
  return {
    schemaVersion: SCHEMA_VERSION,
    product: {
      category: 'backpack',
      widthCm: readDimension(data.product.widthCm, 'Width'),
      heightCm: readDimension(data.product.heightCm, 'Height'),
      depthCm: readDimension(data.product.depthCm, 'Depth'),
    },
  }
}

/**
 * Loads a project and upgrades it to the current schema version.
 * When SCHEMA_VERSION increases, add a step below. Do not change version 1 files in place.
 */
export function migrateProject(raw: unknown): ProjectFile {
  if (!isRecord(raw)) {
    throw new ProjectFileError('This file is not a backpack project.')
  }
  if (!Object.prototype.hasOwnProperty.call(raw, 'schemaVersion')) {
    throw new ProjectFileError('This file has no version number, so it cannot be opened.')
  }
  const version = raw.schemaVersion
  if (typeof version !== 'number' || !Number.isInteger(version)) {
    throw new ProjectFileError('This file has an invalid version number.')
  }
  if (version > SCHEMA_VERSION) {
    throw new ProjectFileError('This file was made by a newer version of the app.')
  }
  if (version < 1) {
    throw new ProjectFileError('This file version is not supported.')
  }

  const current: Record<string, unknown> = { ...raw }
  // Future example: if (version < 2) Object.assign(current, migrateV1ToV2(current))

  return parseVersion1(current)
}

export function serializeProject(project: ProjectFile): string {
  return `${JSON.stringify(migrateProject(project), null, 2)}\n`
}

export function parseProjectJson(text: string): ProjectFile {
  let raw: unknown
  try {
    raw = JSON.parse(text) as unknown
  } catch {
    throw new ProjectFileError('This file is not valid JSON.')
  }
  return migrateProject(raw)
}
