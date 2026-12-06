export const SCHEMA_VERSION = 2

export const DEFAULT_WIDTH_CM = 30
export const DEFAULT_HEIGHT_CM = 45
export const DEFAULT_DEPTH_CM = 18

export const MIN_HANDLE_CM = 5
export const MAX_HANDLE_CM = 80

const THICKNESS_CM = 0.1
const SEAM_ALLOWANCE_CM = 1

export const PRODUCT_CATEGORIES = ['backpack', 'bag', 'toiletry-kit'] as const
export const PANEL_KINDS = ['front', 'back', 'side', 'bottom', 'top', 'flap', 'strap', 'handle'] as const

export type ProductCategory = (typeof PRODUCT_CATEGORIES)[number]
export type PanelKind = (typeof PANEL_KINDS)[number]

export type PointCm = {
  xCm: number
  yCm: number
}

export type Panel = {
  id: string
  kind: PanelKind
  name: string
  contourCm: PointCm[]
  material: string
  thicknessCm: number
  seamAllowanceCm: number
}

/**
 * Stage 2 stores the outer box plus flat panels.
 * Body measurements must stay out of this object.
 */
export type ProjectFile = {
  schemaVersion: typeof SCHEMA_VERSION
  product: {
    category: ProductCategory
    widthCm: number
    heightCm: number
    depthCm: number
    panels: Panel[]
  }
}

const TEMPLATE_SIZE: Record<ProductCategory, { widthCm: number; heightCm: number; depthCm: number }> = {
  backpack: { widthCm: DEFAULT_WIDTH_CM, heightCm: DEFAULT_HEIGHT_CM, depthCm: DEFAULT_DEPTH_CM },
  bag: { widthCm: 36, heightCm: 30, depthCm: 14 },
  'toiletry-kit': { widthCm: 22, heightCm: 12, depthCm: 8 },
}

export class ProjectFileError extends Error {
  constructor(message: string) {
    super(message)
    this.name = 'ProjectFileError'
  }
}

export function createTemplate(category: ProductCategory): ProjectFile['product'] {
  const size = TEMPLATE_SIZE[category]
  return {
    category,
    widthCm: size.widthCm,
    heightCm: size.heightCm,
    depthCm: size.depthCm,
    panels: buildPanels(category, size.widthCm, size.heightCm, size.depthCm),
  }
}

export function createDefaultProject(): ProjectFile {
  return {
    schemaVersion: SCHEMA_VERSION,
    product: createTemplate('backpack'),
  }
}

/**
 * Keeps the category and rebuilds template panels from the new outer size.
 * A contour loaded from a file is left alone until the user resizes or picks a template.
 */
export function resizeProduct(
  product: ProjectFile['product'],
  next: { widthCm?: number; heightCm?: number; depthCm?: number },
): ProjectFile['product'] {
  const widthCm = next.widthCm ?? product.widthCm
  const heightCm = next.heightCm ?? product.heightCm
  const depthCm = next.depthCm ?? product.depthCm
  return {
    category: product.category,
    widthCm,
    heightCm,
    depthCm,
    panels: buildPanels(product.category, widthCm, heightCm, depthCm),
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

export function contourSizeCm(contour: PointCm[]): { widthCm: number; heightCm: number } {
  const xs = contour.map((point) => point.xCm)
  const ys = contour.map((point) => point.yCm)
  return {
    widthCm: Math.max(...xs) - Math.min(...xs),
    heightCm: Math.max(...ys) - Math.min(...ys),
  }
}

function rectangle(widthCm: number, heightCm: number): PointCm[] {
  return [
    { xCm: 0, yCm: 0 },
    { xCm: widthCm, yCm: 0 },
    { xCm: widthCm, yCm: heightCm },
    { xCm: 0, yCm: heightCm },
  ]
}

function panel(
  id: string,
  kind: PanelKind,
  name: string,
  widthCm: number,
  heightCm: number,
  material: string,
): Panel {
  return {
    id,
    kind,
    name,
    contourCm: rectangle(widthCm, heightCm),
    material,
    thicknessCm: THICKNESS_CM,
    seamAllowanceCm: SEAM_ALLOWANCE_CM,
  }
}

/**
 * Rectangular pieces for one category.
 * The flap covers the top and folds down the front.
 * A strap is 5 cm wide and 1.5 times the height.
 */
export function buildPanels(
  category: ProductCategory,
  widthCm: number,
  heightCm: number,
  depthCm: number,
): Panel[] {
  const material = category === 'bag' ? 'polyester' : 'nylon'
  const walls: Panel[] = [
    panel('front', 'front', 'Front', widthCm, heightCm, material),
    panel('back', 'back', 'Back', widthCm, heightCm, material),
    panel('side-left', 'side', 'Left side', depthCm, heightCm, material),
    panel('side-right', 'side', 'Right side', depthCm, heightCm, material),
    panel('bottom', 'bottom', 'Bottom', widthCm, depthCm, material),
  ]
  if (category === 'bag') {
    return [
      ...walls,
      panel('handle-left', 'handle', 'Left handle', 3, heightCm, material),
      panel('handle-right', 'handle', 'Right handle', 3, heightCm, material),
    ]
  }
  const covered = [
    ...walls,
    panel('top', 'top', 'Top', widthCm, depthCm, material),
    panel('flap', 'flap', 'Flap', widthCm, depthCm + heightCm * 0.25, material),
  ]
  if (category === 'toiletry-kit') {
    return [...covered, panel('handle', 'handle', 'Handle', Math.min(10, widthCm * 0.5), 3, material)]
  }
  return [
    ...covered,
    panel('strap-left', 'strap', 'Left strap', 5, heightCm * 1.5, material),
    panel('strap-right', 'strap', 'Right strap', 5, heightCm * 1.5, material),
    panel('handle', 'handle', 'Top handle', Math.min(12, widthCm * 0.4), 4, material),
  ]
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

function readFiniteCm(value: unknown, label: string): number {
  if (typeof value !== 'number' || !Number.isFinite(value)) {
    throw new ProjectFileError(`${label} must be a number of centimeters.`)
  }
  return value
}

function readNonNegativeCm(value: unknown, label: string): number {
  if (typeof value !== 'number' || !Number.isFinite(value) || value < 0) {
    throw new ProjectFileError(`${label} must be zero or a positive number of centimeters.`)
  }
  return value
}

function readName(value: unknown, label: string): string {
  if (typeof value !== 'string' || value.trim().length === 0) {
    throw new ProjectFileError(`${label} must be a non-empty name.`)
  }
  return value
}

function isCategory(value: unknown): value is ProductCategory {
  return typeof value === 'string' && PRODUCT_CATEGORIES.some((category) => category === value)
}

function isPanelKind(value: unknown): value is PanelKind {
  return typeof value === 'string' && PANEL_KINDS.some((kind) => kind === value)
}

function readPoint(value: unknown, label: string): PointCm {
  if (!isRecord(value)) {
    throw new ProjectFileError(`${label} must be a point in centimeters.`)
  }
  return {
    xCm: readFiniteCm(value.xCm, `${label} x`),
    yCm: readFiniteCm(value.yCm, `${label} y`),
  }
}

function readContour(value: unknown, id: string): PointCm[] {
  if (!Array.isArray(value) || value.length < 3) {
    throw new ProjectFileError(`Panel ${id} needs a contour of at least 3 points.`)
  }
  return value.map((point, index) => readPoint(point, `Panel ${id} point ${index + 1}`))
}

function readPanel(value: unknown, seen: Set<string>): Panel {
  if (!isRecord(value)) {
    throw new ProjectFileError('A panel in this file is not an object.')
  }
  const id = readName(value.id, 'Panel id')
  if (seen.has(id)) {
    throw new ProjectFileError(`Panel ${id} is listed twice.`)
  }
  seen.add(id)
  if (!isPanelKind(value.kind)) {
    throw new ProjectFileError(`Panel ${id} has an unknown kind.`)
  }
  return {
    id,
    kind: value.kind,
    name: readName(value.name, `Panel ${id} name`),
    contourCm: readContour(value.contourCm, id),
    material: readName(value.material, `Panel ${id} material`),
    thicknessCm: readDimension(value.thicknessCm, `Panel ${id} thickness`),
    seamAllowanceCm: readNonNegativeCm(value.seamAllowanceCm, `Panel ${id} seam allowance`),
  }
}

function readBox(product: Record<string, unknown>): { widthCm: number; heightCm: number; depthCm: number } {
  return {
    widthCm: readDimension(product.widthCm, 'Width'),
    heightCm: readDimension(product.heightCm, 'Height'),
    depthCm: readDimension(product.depthCm, 'Depth'),
  }
}

function migrateV1ToV2(data: Record<string, unknown>): Record<string, unknown> {
  if (!isRecord(data.product)) {
    throw new ProjectFileError('This file has no product dimensions.')
  }
  if (data.product.category !== 'backpack') {
    throw new ProjectFileError('This version can open only a backpack project.')
  }
  const box = readBox(data.product)
  return {
    schemaVersion: SCHEMA_VERSION,
    product: {
      category: 'backpack',
      ...box,
      panels: buildPanels('backpack', box.widthCm, box.heightCm, box.depthCm),
    },
  }
}

function parseVersion2(data: Record<string, unknown>): ProjectFile {
  if (!isRecord(data.product)) {
    throw new ProjectFileError('This file has no product.')
  }
  if (!isCategory(data.product.category)) {
    throw new ProjectFileError('This file has an unknown product category.')
  }
  if (!Array.isArray(data.product.panels) || data.product.panels.length === 0) {
    throw new ProjectFileError('This file has no panels.')
  }
  const box = readBox(data.product)
  const seen = new Set<string>()
  return {
    schemaVersion: SCHEMA_VERSION,
    product: {
      category: data.product.category,
      ...box,
      panels: data.product.panels.map((item) => readPanel(item, seen)),
    },
  }
}

/**
 * Loads a project and upgrades it to the current schema version.
 * When SCHEMA_VERSION increases, add a step below. Do not change older files in place.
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

  const current = version < 2 ? migrateV1ToV2(raw) : raw
  return parseVersion2(current)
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
