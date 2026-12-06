import { defaultFit, type CraftShape, type FitItem, type FitSettings } from './fit.ts'
import { materialById } from './materials.ts'
import { isBackSide, type BackSide } from './strapPose.ts'

export const SCHEMA_VERSION = 11

export const DEFAULT_WIDTH_CM = 30
export const DEFAULT_HEIGHT_CM = 45
export const DEFAULT_DEPTH_CM = 18

export const MIN_HANDLE_CM = 5
export const MAX_HANDLE_CM = 80

const THICKNESS_CM = 0.1
const SEAM_ALLOWANCE_CM = 1
const RIBBON_STEPS = 12
const LOOP_STEPS = 8

export const PRODUCT_CATEGORIES = ['backpack', 'bag', 'toiletry-kit'] as const
export const PANEL_KINDS = ['front', 'back', 'side', 'bottom', 'top', 'flap', 'strap', 'handle'] as const
export const ELEMENT_KINDS = [
  'patch-pocket',
  'internal-pocket',
  'zippered-pocket',
  'hidden-pocket',
  'zipper',
  'organizer',
  'carabiner-loop',
  'shoe-bag',
  'laptop-sleeve',
  'cable-elastics',
  'key-tab',
  'compartment',
  'divider',
] as const
export const ATTACHMENTS = ['stitched', 'zipper', 'velcro', 'snap', 'carabiner'] as const
export const CLOSURES = [
  'open',
  'zipper',
  'hidden-zipper',
  'flap-buckle',
  'flap-magnet',
  'velcro',
  'snap',
  'elastic',
  'drawstring',
] as const
export const PLACEMENTS = ['outside', 'inside'] as const

/** A 16-inch laptop sleeve. It is not clipped when the back panel is smaller. */
export const LAPTOP_SLEEVE_CM = { widthCm: 36, heightCm: 25, depthCm: 2.5 }

export const MIN_DEPTH_CM = 0.2
export const MAX_DEPTH_CM = 20

export const PHOTO_WIDTH_MIN_CM = 5
export const PHOTO_WIDTH_MAX_CM = 200
export const PHOTO_OFFSET_MAX_CM = 400
export const MOUNT_MIN_CM = 2
export const MOUNT_MAX_CM = 80
export const REFERENCE_OPACITY_MIN = 0.05
export const REFERENCE_OPACITY_MAX = 1
export const SILHOUETTE_SCALE_MIN = 0.2
export const SILHOUETTE_SCALE_MAX = 5
export const SILHOUETTE_FORMATS = ['glb', 'gltf', 'obj', 'stl'] as const
export const MODEL_ROLES = ['trace', 'product'] as const
export const PART_SCALE_MIN = 0.2
export const PART_SCALE_MAX = 5
export const PHOTO_EXTENSIONS = ['png', 'jpg', 'jpeg', 'webp'] as const

export type ProductCategory = (typeof PRODUCT_CATEGORIES)[number]
export type PanelKind = (typeof PANEL_KINDS)[number]
export type ShapedKind = 'strap' | 'handle'
export type ElementKind = (typeof ELEMENT_KINDS)[number]
export type Attachment = (typeof ATTACHMENTS)[number]
export type Closure = (typeof CLOSURES)[number]
export type Placement = (typeof PLACEMENTS)[number]
export type SilhouetteFormat = (typeof SILHOUETTE_FORMATS)[number]
export type ModelRole = (typeof MODEL_ROLES)[number]

/** A saved nudge for one mesh inside an imported file. The file on disk is not changed. */
export type MeshPartEdit = {
  id: string
  hidden: boolean
  deleted: boolean
  xCm: number
  yCm: number
  zCm: number
  scale: number
}

/**
 * A point on the imported model, as a fraction of the current width, height, and depth.
 * The same item also keeps a panel so the box view still has a place for it.
 */
export type SurfaceAnchor = {
  partId: string
  u: number
  v: number
  w: number
  nx: number
  ny: number
  nz: number
}

/** A flat picture facing the camera. The file itself stays on disk. */
export type PhotoReference = {
  path: string
  name: string
  widthCm: number
  opacity: number
  xCm: number
  yCm: number
  zCm: number
  rotationDeg: number
}

export type BoxSize = {
  widthCm: number
  heightCm: number
  depthCm: number
}

/** A mesh shown as a ghost to trace, or used as the product. The file itself stays on disk. */
export type SilhouetteReference = {
  path: string
  name: string
  format: SilhouetteFormat
  scale: number
  opacity: number
  role: ModelRole
  parts: MeshPartEdit[]
  /** Which face of the model is the back. Straps and the inside view use this. */
  backSide: BackSide
  /** Box size to restore with Back to box. Null while the box is the product. */
  boxBefore: BoxSize | null
}

export type ProjectReferences = {
  photo: PhotoReference | null
  silhouette: SilhouetteReference | null
}

export type PointCm = {
  xCm: number
  yCm: number
}

/** Parametric strap or handle. The contour is rebuilt from these numbers. */
export type PanelShape = {
  lengthCm: number
  widthTopCm: number
  widthBottomCm: number
  curvature: number
  paddingCm: number
}

export type Panel = {
  id: string
  kind: PanelKind
  name: string
  contourCm: PointCm[]
  material: string
  thicknessCm: number
  seamAllowanceCm: number
  shape?: PanelShape
  /** Distance down the shoulder straps. Only the sternum strap uses this. */
  mountHeightCm?: number
}

export type HardwarePatch = Partial<PanelShape> & { mountHeightCm?: number }

export type PhotoPatch = {
  widthCm?: number
  opacity?: number
  xCm?: number
  yCm?: number
  zCm?: number
  rotationDeg?: number
}

/**
 * Something fastened to a panel. Position is the lower-left corner of the unrotated rectangle, in centimeters.
 * Rotation is around the rectangle center, in the panel plane.
 */
export type ProductElement = {
  id: string
  kind: ElementKind
  name: string
  panelId: string
  attachment: Attachment
  closure: Closure
  placement: Placement
  xCm: number
  yCm: number
  widthCm: number
  heightCm: number
  depthCm: number
  rotationDeg: number
  locked: boolean
  surface?: SurfaceAnchor
}

/**
 * Schema 6 stores the outer box, flat panels, fastened elements, and optional tracing files.
 * Strap and handle panels carry a parametric shape.
 * Photo and silhouette paths point at the user's own files. The bytes are not copied into the JSON.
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
    elements: ProductElement[]
  }
  references: ProjectReferences
  fit: FitSettings
}

export type { FitItem, FitSettings }

const TEMPLATE_SIZE: Record<ProductCategory, { widthCm: number; heightCm: number; depthCm: number }> = {
  backpack: { widthCm: DEFAULT_WIDTH_CM, heightCm: DEFAULT_HEIGHT_CM, depthCm: DEFAULT_DEPTH_CM },
  bag: { widthCm: 36, heightCm: 30, depthCm: 14 },
  'toiletry-kit': { widthCm: 22, heightCm: 12, depthCm: 8 },
}

const SHAPE_LIMITS: Record<keyof PanelShape, [number, number]> = {
  lengthCm: [2, 300],
  widthTopCm: [0.4, 20],
  widthBottomCm: [0.4, 20],
  curvature: [0, 1],
  paddingCm: [0, 4],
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
    elements: [],
  }
}

export function emptyReferences(): ProjectReferences {
  return { photo: null, silhouette: null }
}

export function fileBaseName(filePath: string): string {
  const parts = filePath.split(/[/\\]/)
  return parts[parts.length - 1] ?? ''
}

export function fileExtension(filePath: string): string {
  const base = fileBaseName(filePath)
  const dot = base.lastIndexOf('.')
  return dot >= 0 ? base.slice(dot + 1).toLowerCase() : ''
}

export function clampPhotoWidth(value: number): number {
  const rounded = Math.round(value * 10) / 10
  return Math.min(PHOTO_WIDTH_MAX_CM, Math.max(PHOTO_WIDTH_MIN_CM, rounded))
}

export function clampPhotoOffset(value: number): number {
  const rounded = Math.round(value * 10) / 10
  return Math.min(PHOTO_OFFSET_MAX_CM, Math.max(-PHOTO_OFFSET_MAX_CM, rounded))
}

export function clampPhotoRotation(value: number): number {
  const rounded = Math.round(value)
  return Math.min(180, Math.max(-180, rounded))
}

export function clampMountHeight(value: number): number {
  const rounded = Math.round(value * 10) / 10
  return Math.min(MOUNT_MAX_CM, Math.max(MOUNT_MIN_CM, rounded))
}

/** Puts the photo just to the left of the box so it is not hidden behind a wall. */
export function photoBesideX(productWidthCm: number, photoWidthCm: number): number {
  return roundCm(-(productWidthCm / 2 + photoWidthCm / 2 + 8))
}

/** Photo sits behind the product, on the back side, facing the camera. */
export function photoBehindZ(productDepthCm: number): number {
  return roundCm(-(productDepthCm / 2 + 12))
}

export function clampReferenceOpacity(value: number): number {
  const rounded = Math.round(value * 100) / 100
  return Math.min(REFERENCE_OPACITY_MAX, Math.max(REFERENCE_OPACITY_MIN, rounded))
}

export function clampSilhouetteScale(value: number): number {
  const rounded = Math.round(value * 100) / 100
  return Math.min(SILHOUETTE_SCALE_MAX, Math.max(SILHOUETTE_SCALE_MIN, rounded))
}

export function makePhotoReference(filePath: string, widthCm: number, productDepthCm = DEFAULT_DEPTH_CM): PhotoReference {
  const photoWidth = clampPhotoWidth(widthCm)
  return {
    path: filePath,
    name: fileBaseName(filePath),
    widthCm: photoWidth,
    opacity: 0.45,
    xCm: 0,
    yCm: 0,
    zCm: photoBehindZ(productDepthCm),
    rotationDeg: 0,
  }
}

export function makeSilhouetteReference(filePath: string, format: SilhouetteFormat): SilhouetteReference {
  return {
    path: filePath,
    name: fileBaseName(filePath),
    format,
    scale: 1,
    opacity: 0.35,
    role: 'trace',
    parts: [],
    backSide: 'back',
    boxBefore: null,
  }
}

export function withPhoto(project: ProjectFile, photo: PhotoReference | null): ProjectFile {
  return { ...project, references: { ...project.references, photo } }
}

export function withSilhouette(project: ProjectFile, silhouette: SilhouetteReference | null): ProjectFile {
  return { ...project, references: { ...project.references, silhouette } }
}

export function updatePhoto(project: ProjectFile, patch: PhotoPatch): ProjectFile {
  const photo = project.references.photo
  if (!photo) return project
  return withPhoto(project, {
    ...photo,
    widthCm: patch.widthCm === undefined ? photo.widthCm : clampPhotoWidth(patch.widthCm),
    opacity: patch.opacity === undefined ? photo.opacity : clampReferenceOpacity(patch.opacity),
    xCm: patch.xCm === undefined ? photo.xCm : clampPhotoOffset(patch.xCm),
    yCm: patch.yCm === undefined ? photo.yCm : clampPhotoOffset(patch.yCm),
    zCm: patch.zCm === undefined ? photo.zCm : clampPhotoOffset(patch.zCm),
    rotationDeg: patch.rotationDeg === undefined ? photo.rotationDeg : clampPhotoRotation(patch.rotationDeg),
  })
}

export function updateSilhouette(
  project: ProjectFile,
  patch: { scale?: number; opacity?: number; role?: ModelRole; backSide?: BackSide },
): ProjectFile {
  const silhouette = project.references.silhouette
  if (!silhouette) return project
  return withSilhouette(project, {
    ...silhouette,
    scale: patch.scale === undefined ? silhouette.scale : clampSilhouetteScale(patch.scale),
    opacity: patch.opacity === undefined ? silhouette.opacity : clampReferenceOpacity(patch.opacity),
    role: patch.role ?? silhouette.role,
    backSide: patch.backSide ?? silhouette.backSide,
  })
}

function currentBox(product: ProjectFile['product']): BoxSize {
  return { widthCm: product.widthCm, heightCm: product.heightCm, depthCm: product.depthCm }
}

/** Hide the box later. Remember its size so Back to box can restore it. */
export function adoptModel(project: ProjectFile): ProjectFile {
  const silhouette = project.references.silhouette
  if (!silhouette) return project
  return withSilhouette(project, {
    ...silhouette,
    role: 'product',
    boxBefore: silhouette.boxBefore ?? currentBox(project.product),
  })
}

/** Restore the box size from before Use as product, and show the template again. */
export function backToBox(project: ProjectFile): ProjectFile {
  const silhouette = project.references.silhouette
  if (!silhouette) return project
  const product = silhouette.boxBefore ? resizeProduct(project.product, silhouette.boxBefore) : project.product
  return {
    ...project,
    product,
    references: {
      ...project.references,
      silhouette: { ...silhouette, role: 'trace', boxBefore: null },
    },
  }
}

/** Match the box to the model, and remember the previous box for Back to box. */
export function autoFitBox(project: ProjectFile, size: BoxSize): ProjectFile {
  const silhouette = project.references.silhouette
  if (!silhouette) return project
  const boxBefore = silhouette.boxBefore ?? currentBox(project.product)
  return {
    ...project,
    product: resizeProduct(project.product, size),
    references: {
      ...project.references,
      silhouette: { ...silhouette, role: 'product', boxBefore },
    },
  }
}

export function updateModelPart(project: ProjectFile, partId: string, patch: Partial<MeshPartEdit>): ProjectFile {
  const silhouette = project.references.silhouette
  if (!silhouette) return project
  const current = silhouette.parts.find((item) => item.id === partId) ?? emptyPart(partId)
  const next = clampPart({ ...current, ...patch, id: partId })
  const parts = silhouette.parts.some((item) => item.id === partId)
    ? silhouette.parts.map((item) => (item.id === partId ? next : item))
    : [...silhouette.parts, next]
  return withSilhouette(project, { ...silhouette, parts })
}

export function setPanelMaterial(product: ProjectFile['product'], panelId: string, materialId: string): ProjectFile['product'] {
  const info = materialById(materialId)
  if (!MATERIALS_IDS.has(materialId)) return product
  return {
    ...product,
    panels: product.panels.map((item) =>
      item.id === panelId ? { ...item, material: info.id, thicknessCm: info.thicknessCm } : item,
    ),
  }
}

export function updateFit(project: ProjectFile, patch: Partial<Omit<FitSettings, 'items'>>): ProjectFile {
  const fit = clampFit({ ...project.fit, ...patch, items: project.fit.items })
  return { ...project, fit }
}

export function addFitItem(project: ProjectFile, item: FitItem): ProjectFile {
  return { ...project, fit: { ...project.fit, items: [...project.fit.items, clampFitItem(item)] } }
}

export function updateFitItem(project: ProjectFile, itemId: string, patch: Partial<FitItem>): ProjectFile {
  return {
    ...project,
    fit: {
      ...project.fit,
      items: project.fit.items.map((item) => (item.id === itemId ? clampFitItem({ ...item, ...patch, id: item.id }) : item)),
    },
  }
}

export function removeFitItem(project: ProjectFile, itemId: string): ProjectFile {
  return { ...project, fit: { ...project.fit, items: project.fit.items.filter((item) => item.id !== itemId) } }
}

export function duplicateFitItem(project: ProjectFile, itemId: string): ProjectFile {
  const current = project.fit.items.find((item) => item.id === itemId)
  if (!current || current.locked) return project
  const copy = clampFitItem({
    ...current,
    id: `fit-${Date.now()}`,
    name: `${current.name} copy`,
    xCm: current.xCm + 3,
    zCm: current.zCm + 3,
    locked: false,
  })
  return { ...project, fit: { ...project.fit, items: [...project.fit.items, copy] } }
}

export function setElementSurface(
  product: ProjectFile['product'],
  elementId: string,
  surface: SurfaceAnchor | null,
): ProjectFile['product'] {
  return {
    ...product,
    elements: product.elements.map((item) => {
      if (item.id !== elementId || item.locked) return item
      if (!surface) {
        const next = { ...item }
        delete next.surface
        return next
      }
      return { ...item, surface }
    }),
  }
}

function emptyPart(id: string): MeshPartEdit {
  return { id, hidden: false, deleted: false, xCm: 0, yCm: 0, zCm: 0, scale: 1 }
}

function clampPart(part: MeshPartEdit): MeshPartEdit {
  return {
    id: part.id,
    hidden: part.hidden,
    deleted: part.deleted,
    xCm: clampPhotoOffset(part.xCm),
    yCm: clampPhotoOffset(part.yCm),
    zCm: clampPhotoOffset(part.zCm),
    scale: Math.min(PART_SCALE_MAX, Math.max(PART_SCALE_MIN, Math.round(part.scale * 100) / 100)),
  }
}

export function createDefaultProject(): ProjectFile {
  return {
    schemaVersion: SCHEMA_VERSION,
    product: createTemplate('backpack'),
    references: emptyReferences(),
    fit: defaultFit(),
  }
}

/** A small backpack with one outside pocket and one inside pocket, for the first launch. */
export function createSampleProject(): ProjectFile {
  const start = createDefaultProject()
  const outside = addElement(start.product, { kind: 'patch-pocket', panelId: 'front', xCm: 8, yCm: 10 })
  const withOutside = outside.ok ? outside.product : start.product
  const inside = addElement(withOutside, { kind: 'internal-pocket', panelId: 'back', xCm: 6, yCm: 12 })
  return {
    ...start,
    product: setSternumStrap(inside.ok ? inside.product : withOutside, true),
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
  const panels = buildPanels(product.category, widthCm, heightCm, depthCm)
  const sternum = product.panels.find((item) => item.id === 'strap-sternum')
  if (sternum && product.category === 'backpack') {
    const handleAt = panels.findIndex((item) => item.kind === 'handle')
    panels.splice(handleAt === -1 ? panels.length : handleAt, 0, sternum)
  }
  return {
    category: product.category,
    widthCm,
    heightCm,
    depthCm,
    panels,
    elements: retainElements(product.elements, panels),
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

export function updatePanelShape(
  product: ProjectFile['product'],
  panelId: string,
  patch: Partial<PanelShape>,
): ProjectFile['product'] {
  return {
    ...product,
    panels: product.panels.map((item) => {
      if (item.id !== panelId || !item.shape || (item.kind !== 'strap' && item.kind !== 'handle')) return item
      const shape = clampShape({ ...item.shape, ...patch })
      return { ...item, shape, contourCm: shapeContour(item.kind, shape) }
    }),
  }
}

export function updateHardware(
  product: ProjectFile['product'],
  panelId: string,
  patch: HardwarePatch,
): ProjectFile['product'] {
  const shaped = updatePanelShape(product, panelId, patch)
  if (patch.mountHeightCm === undefined || panelId !== 'strap-sternum') return shaped
  const mountHeightCm = clampMountHeight(patch.mountHeightCm)
  return {
    ...shaped,
    panels: shaped.panels.map((item) => (item.id === panelId ? { ...item, mountHeightCm } : item)),
  }
}

export function setSternumStrap(product: ProjectFile['product'], enabled: boolean): ProjectFile['product'] {
  if (product.category !== 'backpack') return product
  const without = product.panels.filter((item) => item.id !== 'strap-sternum')
  if (!enabled) return { ...product, panels: without }
  if (without.length !== product.panels.length) return product
  const sternum = shapedPanel(
    'strap-sternum',
    'strap',
    'Sternum strap',
    {
      lengthCm: roundCm(Math.max(10, product.widthCm * 0.42)),
      widthTopCm: 2,
      widthBottomCm: 2,
      curvature: 0,
      paddingCm: 0.2,
    },
    product.panels[0]?.material ?? 'nylon',
    clampMountHeight(product.heightCm * 0.38),
  )
  const handleAt = without.findIndex((item) => item.kind === 'handle')
  const panels = [...without]
  panels.splice(handleAt === -1 ? panels.length : handleAt, 0, sternum)
  return { ...product, panels }
}

const INSIDE_KINDS = new Set<ElementKind>([
  'internal-pocket',
  'hidden-pocket',
  'organizer',
  'laptop-sleeve',
  'cable-elastics',
  'key-tab',
  'compartment',
  'divider',
])

type ElementPreset = {
  name: string
  attachment: Attachment
  closure: Closure
  widthCm: number
  heightCm: number
  depthCm: number
}

const ELEMENT_PRESET: Record<ElementKind, ElementPreset> = {
  'patch-pocket': { name: 'Patch pocket', attachment: 'stitched', closure: 'open', widthCm: 12, heightCm: 14, depthCm: 2.5 },
  'internal-pocket': { name: 'Internal pocket', attachment: 'stitched', closure: 'open', widthCm: 12, heightCm: 16, depthCm: 2.5 },
  'zippered-pocket': { name: 'Zippered pocket', attachment: 'zipper', closure: 'zipper', widthCm: 14, heightCm: 12, depthCm: 2.5 },
  'hidden-pocket': { name: 'Hidden pocket', attachment: 'zipper', closure: 'hidden-zipper', widthCm: 10, heightCm: 12, depthCm: 2.5 },
  zipper: { name: 'Zipper', attachment: 'zipper', closure: 'zipper', widthCm: 18, heightCm: 1.5, depthCm: 0.4 },
  organizer: { name: 'Organizer', attachment: 'stitched', closure: 'open', widthCm: 10, heightCm: 16, depthCm: 2.5 },
  'carabiner-loop': { name: 'Carabiner loop', attachment: 'carabiner', closure: 'open', widthCm: 2.5, heightCm: 3, depthCm: 0.8 },
  'shoe-bag': { name: 'Shoe bag', attachment: 'carabiner', closure: 'drawstring', widthCm: 8, heightCm: 6, depthCm: 2.5 },
  'laptop-sleeve': {
    name: 'Laptop sleeve',
    attachment: 'stitched',
    closure: 'open',
    widthCm: LAPTOP_SLEEVE_CM.widthCm,
    heightCm: LAPTOP_SLEEVE_CM.heightCm,
    depthCm: LAPTOP_SLEEVE_CM.depthCm,
  },
  'cable-elastics': { name: 'Cable elastics', attachment: 'stitched', closure: 'elastic', widthCm: 8, heightCm: 3, depthCm: 2.5 },
  'key-tab': { name: 'Key tab', attachment: 'stitched', closure: 'open', widthCm: 2, heightCm: 4, depthCm: 0.8 },
  compartment: { name: 'Compartment', attachment: 'stitched', closure: 'open', widthCm: 14, heightCm: 12, depthCm: 8 },
  divider: { name: 'Divider', attachment: 'stitched', closure: 'open', widthCm: 16, heightCm: 0.8, depthCm: 16 },
}

export const ELEMENT_LABELS: Record<ElementKind, string> = {
  'patch-pocket': 'Patch pocket',
  'internal-pocket': 'Internal pocket',
  'zippered-pocket': 'Zippered pocket',
  'hidden-pocket': 'Hidden pocket',
  zipper: 'Zipper',
  organizer: 'Organizer',
  'carabiner-loop': 'Carabiner loop',
  'shoe-bag': 'Shoe bag',
  'laptop-sleeve': 'Laptop sleeve',
  'cable-elastics': 'Cable elastics',
  'key-tab': 'Key tab',
  compartment: 'Compartment',
  divider: 'Divider',
}

export const CLOSURE_LABELS: Record<Closure, string> = {
  open: 'Open',
  zipper: 'Zipper',
  'hidden-zipper': 'Hidden zipper',
  'flap-buckle': 'Flap with buckle',
  'flap-magnet': 'Flap with magnet',
  velcro: 'Velcro',
  snap: 'Snap button',
  elastic: 'Elastic',
  drawstring: 'Drawstring',
}

export function placementForKind(kind: ElementKind): Placement {
  return INSIDE_KINDS.has(kind) ? 'inside' : 'outside'
}

export const ATTACHMENT_LABELS: Record<Attachment, string> = {
  stitched: 'Stitched',
  zipper: 'Zipper',
  velcro: 'Velcro',
  snap: 'Snap',
  carabiner: 'Carabiner',
}

export function snapCm(value: number): number {
  return Math.round(value * 2) / 2
}

export type ElementEdit =
  | { ok: true; product: ProjectFile['product'] }
  | { ok: false; message: string }

export function addElement(
  product: ProjectFile['product'],
  input: { kind: ElementKind; panelId: string; xCm: number; yCm: number },
): ElementEdit {
  const preset = ELEMENT_PRESET[input.kind]
  if (input.kind === 'laptop-sleeve') return addLaptopSleeve(product, input.xCm, input.yCm, input.panelId)
  const panel = product.panels.find((item) => item.id === input.panelId)
  if (!panel) return { ok: false, message: 'This side has no panel for that item.' }
  const size = contourSizeCm(panel.contourCm)
  const widthCm = Math.min(preset.widthCm, snapCm(size.widthCm))
  const heightCm = Math.min(preset.heightCm, snapCm(size.heightCm))
  if (widthCm < 0.5 || heightCm < 0.5) return { ok: false, message: 'That panel is too small for this item.' }
  const depthCm = clampDepth(product, panel, placementForKind(input.kind), preset.depthCm)
  const placed = settleRect(size, input.xCm - widthCm / 2, input.yCm - heightCm / 2, widthCm, heightCm, 0)
  if (!placed) return { ok: false, message: 'That panel is too small for this item.' }
  const element: ProductElement = {
    id: nextElementId(product.elements),
    kind: input.kind,
    name: preset.name,
    panelId: input.panelId,
    attachment: preset.attachment,
    closure: preset.closure,
    placement: placementForKind(input.kind),
    depthCm,
    rotationDeg: 0,
    locked: false,
    ...placed,
  }
  if (overlaps(product.elements, element)) return { ok: false, message: 'That spot is already used.' }
  return { ok: true, product: { ...product, elements: [...product.elements, element] } }
}

export function moveElement(product: ProjectFile['product'], elementId: string, xCm: number, yCm: number): ElementEdit {
  return updateElement(product, elementId, { xCm, yCm })
}

export function resizeElement(
  product: ProjectFile['product'],
  elementId: string,
  widthCm: number,
  heightCm: number,
  depthCm?: number,
): ElementEdit {
  return updateElement(product, elementId, {
    widthCm,
    heightCm,
    ...(depthCm === undefined ? {} : { depthCm }),
  })
}

export type ElementPatch = Partial<Pick<ProductElement, 'xCm' | 'yCm' | 'widthCm' | 'heightCm' | 'depthCm' | 'rotationDeg'>>

/** Moves, resizes, or rotates one item. A locked item is left unchanged. */
export function updateElement(product: ProjectFile['product'], elementId: string, patch: ElementPatch): ElementEdit {
  const current = product.elements.find((item) => item.id === elementId)
  const panel = product.panels.find((item) => item.id === current?.panelId)
  if (!current || !panel) return { ok: false, message: 'That item is no longer on a panel.' }
  if (current.locked) return { ok: false, message: 'This item is locked.' }
  const size = contourSizeCm(panel.contourCm)
  const widthCm = snapCm(Math.min(80, Math.max(0.5, patch.widthCm ?? current.widthCm)))
  const heightCm = snapCm(Math.min(80, Math.max(0.5, patch.heightCm ?? current.heightCm)))
  const rotationDeg = patch.rotationDeg === undefined ? current.rotationDeg : snapRotation(patch.rotationDeg)
  const depthCm = clampDepth(product, panel, current.placement, patch.depthCm ?? current.depthCm)
  const settled = settleRect(size, patch.xCm ?? current.xCm, patch.yCm ?? current.yCm, widthCm, heightCm, rotationDeg)
  if (!settled) {
    const message = patch.rotationDeg === undefined ? 'That size does not fit on the panel.' : 'That turn does not fit on the panel.'
    return { ok: false, message }
  }
  const next: ProductElement = { ...current, ...settled, depthCm, rotationDeg }
  if (overlaps(product.elements, next, current.id)) {
    return { ok: false, message: patch.widthCm !== undefined || patch.heightCm !== undefined ? 'That size overlaps another item.' : 'That spot is already used.' }
  }
  return { ok: true, product: replaceElement(product, next) }
}

export function setElementAttachment(
  product: ProjectFile['product'],
  elementId: string,
  attachment: Attachment,
): ProjectFile['product'] {
  return {
    ...product,
    elements: product.elements.map((item) => (item.id === elementId ? { ...item, attachment } : item)),
  }
}

export function setElementClosure(
  product: ProjectFile['product'],
  elementId: string,
  closure: Closure,
): ProjectFile['product'] {
  return {
    ...product,
    elements: product.elements.map((item) => (item.id === elementId ? { ...item, closure } : item)),
  }
}

export function setElementLocked(product: ProjectFile['product'], elementId: string, locked: boolean): ProjectFile['product'] {
  return {
    ...product,
    elements: product.elements.map((item) => (item.id === elementId ? { ...item, locked } : item)),
  }
}

export function duplicateElement(product: ProjectFile['product'], elementId: string): ElementEdit {
  const current = product.elements.find((item) => item.id === elementId)
  const panel = product.panels.find((item) => item.id === current?.panelId)
  if (!current || !panel) return { ok: false, message: 'That item is no longer on a panel.' }
  const size = contourSizeCm(panel.contourCm)
  const copyBase: ProductElement = { ...current, id: nextElementId(product.elements), locked: false }
  delete copyBase.surface
  for (let ring = 1; ring <= 40; ring += 1) {
    const shift = ring * 0.5
    const spots = [
      { xCm: current.xCm + shift, yCm: current.yCm },
      { xCm: current.xCm, yCm: current.yCm + shift },
      { xCm: current.xCm + shift, yCm: current.yCm + shift },
      { xCm: current.xCm - shift, yCm: current.yCm },
      { xCm: current.xCm, yCm: current.yCm - shift },
    ]
    for (const spot of spots) {
      const settled = settleRect(size, spot.xCm, spot.yCm, current.widthCm, current.heightCm, current.rotationDeg)
      if (!settled) continue
      const copy = { ...copyBase, ...settled }
      if (!overlaps(product.elements, copy)) {
        return { ok: true, product: { ...product, elements: [...product.elements, copy] } }
      }
    }
  }
  return { ok: false, message: 'That panel is full.' }
}

export function removeElement(product: ProjectFile['product'], elementId: string): ProjectFile['product'] {
  const current = product.elements.find((item) => item.id === elementId)
  if (current?.locked) return product
  return { ...product, elements: product.elements.filter((item) => item.id !== elementId) }
}

function addLaptopSleeve(product: ProjectFile['product'], xCm: number, yCm: number, panelId: string): ElementEdit {
  const back = product.panels.find((item) => item.id === 'back')
  if (!back) return { ok: false, message: 'This product has no back panel for a laptop sleeve.' }
  const size = contourSizeCm(back.contourCm)
  const { widthCm, heightCm, depthCm } = LAPTOP_SLEEVE_CM
  if (size.widthCm + 0.001 < widthCm || size.heightCm + 0.001 < heightCm) {
    return { ok: false, message: 'The back panel is too small for a 16-inch laptop sleeve (36 × 25 cm).' }
  }
  const preset = ELEMENT_PRESET['laptop-sleeve']
  const originX = panelId === 'back' ? xCm - widthCm / 2 : (size.widthCm - widthCm) / 2
  const originY = panelId === 'back' ? yCm - heightCm / 2 : (size.heightCm - heightCm) / 2
  const placed = settleRect(size, originX, originY, widthCm, heightCm, 0)
  if (!placed) return { ok: false, message: 'The back panel is too small for a 16-inch laptop sleeve (36 × 25 cm).' }
  const element: ProductElement = {
    id: nextElementId(product.elements),
    kind: 'laptop-sleeve',
    name: preset.name,
    panelId: 'back',
    attachment: preset.attachment,
    closure: preset.closure,
    placement: 'inside',
    depthCm,
    rotationDeg: 0,
    locked: false,
    ...placed,
  }
  if (overlaps(product.elements, element)) return { ok: false, message: 'That spot is already used.' }
  return { ok: true, product: { ...product, elements: [...product.elements, element] } }
}

function nextElementId(elements: ProductElement[]): string {
  const used = new Set(elements.map((item) => item.id))
  let index = elements.length + 1
  while (used.has(`element-${index}`)) index += 1
  return `element-${index}`
}

function replaceElement(product: ProjectFile['product'], element: ProductElement): ProjectFile['product'] {
  return {
    ...product,
    elements: product.elements.map((item) => (item.id === element.id ? element : item)),
  }
}

export function snapRotation(degrees: number): number {
  const turns = ((degrees + 180) % 360 + 360) % 360 - 180
  const snapped = Math.round(turns / 5) * 5
  return snapped === 180 ? -180 : snapped
}

function snapDepth(value: number): number {
  return Math.round(Math.min(MAX_DEPTH_CM, Math.max(MIN_DEPTH_CM, value)) * 10) / 10
}

function cavityLimit(product: ProjectFile['product'], panel: Panel, placement: Placement): number {
  if (placement !== 'inside') return MAX_DEPTH_CM
  if (panel.kind === 'front' || panel.kind === 'back') return product.depthCm
  if (panel.kind === 'side') return product.widthCm
  if (panel.kind === 'top' || panel.kind === 'bottom') return product.heightCm
  return MAX_DEPTH_CM
}

function clampDepth(product: ProjectFile['product'], panel: Panel, placement: Placement, depthCm: number): number {
  return snapDepth(Math.min(depthCm, cavityLimit(product, panel, placement)))
}

type Rect = { xCm: number; yCm: number; widthCm: number; heightCm: number }

function settleRect(
  panel: { widthCm: number; heightCm: number },
  xCm: number,
  yCm: number,
  widthCm: number,
  heightCm: number,
  rotationDeg: number,
): Rect | null {
  const width = snapCm(widthCm)
  const height = snapCm(heightCm)
  if (width < 0.5 || height < 0.5) return null
  const draft = { xCm, yCm, widthCm: width, heightCm: height, rotationDeg }
  const box = rotatedBounds(draft)
  if (box.width > panel.widthCm + 0.001 || box.height > panel.heightCm + 0.001) return null
  let shiftX = 0
  let shiftY = 0
  if (box.minX < 0) shiftX = -box.minX
  if (box.maxX + shiftX > panel.widthCm) shiftX = panel.widthCm - box.maxX
  if (box.minY < 0) shiftY = -box.minY
  if (box.maxY + shiftY > panel.heightCm) shiftY = panel.heightCm - box.maxY
  const candidates = [
    { xCm: snapCm(xCm + shiftX), yCm: snapCm(yCm + shiftY) },
    { xCm: snapCm(xCm + shiftX) - 0.5, yCm: snapCm(yCm + shiftY) },
    { xCm: snapCm(xCm + shiftX) + 0.5, yCm: snapCm(yCm + shiftY) },
    { xCm: snapCm(xCm + shiftX), yCm: snapCm(yCm + shiftY) - 0.5 },
    { xCm: snapCm(xCm + shiftX), yCm: snapCm(yCm + shiftY) + 0.5 },
  ]
  for (const candidate of candidates) {
    const next = { ...draft, ...candidate }
    if (fitsPanel(panel, next)) return { ...candidate, widthCm: width, heightCm: height }
  }
  return null
}

function rotatedBounds(element: { xCm: number; yCm: number; widthCm: number; heightCm: number; rotationDeg: number }): {
  minX: number
  minY: number
  maxX: number
  maxY: number
  width: number
  height: number
} {
  const points = corners(element)
  const xs = points.map((point) => point.x)
  const ys = points.map((point) => point.y)
  const minX = Math.min(...xs)
  const maxX = Math.max(...xs)
  const minY = Math.min(...ys)
  const maxY = Math.max(...ys)
  return { minX, minY, maxX, maxY, width: maxX - minX, height: maxY - minY }
}

function corners(element: { xCm: number; yCm: number; widthCm: number; heightCm: number; rotationDeg: number }): { x: number; y: number }[] {
  const radians = (element.rotationDeg * Math.PI) / 180
  const cosine = Math.cos(radians)
  const sine = Math.sin(radians)
  const cx = element.xCm + element.widthCm / 2
  const cy = element.yCm + element.heightCm / 2
  const halfW = element.widthCm / 2
  const halfH = element.heightCm / 2
  return [
    [-halfW, -halfH],
    [halfW, -halfH],
    [halfW, halfH],
    [-halfW, halfH],
  ].map(([x, y]) => ({ x: cx + x * cosine - y * sine, y: cy + x * sine + y * cosine }))
}

function fitsPanel(
  panel: { widthCm: number; heightCm: number },
  element: { xCm: number; yCm: number; widthCm: number; heightCm: number; rotationDeg: number },
): boolean {
  return corners(element).every(
    (point) => point.x >= -0.001 && point.y >= -0.001 && point.x <= panel.widthCm + 0.001 && point.y <= panel.heightCm + 0.001,
  )
}

function overlaps(elements: ProductElement[], element: ProductElement, ignoreId?: string): boolean {
  return elements.some((other) => {
    if (other.id === ignoreId || other.panelId !== element.panelId) return false
    return rotatedOverlap(element, other)
  })
}

function rotatedOverlap(a: ProductElement, b: ProductElement): boolean {
  const aPts = corners(a)
  const bPts = corners(b)
  const axes = [...edgeAxes(aPts), ...edgeAxes(bPts)]
  return axes.every((axis) => !separated(aPts, bPts, axis))
}

function edgeAxes(points: { x: number; y: number }[]): { x: number; y: number }[] {
  const axes: { x: number; y: number }[] = []
  for (let index = 0; index < points.length; index += 1) {
    const next = points[(index + 1) % points.length]
    const dx = next.x - points[index].x
    const dy = next.y - points[index].y
    const length = Math.hypot(dx, dy)
    if (length < 1e-6) continue
    axes.push({ x: -dy / length, y: dx / length })
  }
  return axes
}

function separated(a: { x: number; y: number }[], b: { x: number; y: number }[], axis: { x: number; y: number }): boolean {
  let aMin = Infinity
  let aMax = -Infinity
  let bMin = Infinity
  let bMax = -Infinity
  for (const point of a) {
    const value = point.x * axis.x + point.y * axis.y
    aMin = Math.min(aMin, value)
    aMax = Math.max(aMax, value)
  }
  for (const point of b) {
    const value = point.x * axis.x + point.y * axis.y
    bMin = Math.min(bMin, value)
    bMax = Math.max(bMax, value)
  }
  return aMax <= bMin + 0.001 || bMax <= aMin + 0.001
}

function retainElements(elements: ProductElement[], panels: Panel[]): ProductElement[] {
  const kept: ProductElement[] = []
  for (const element of elements) {
    const panel = panels.find((item) => item.id === element.panelId)
    if (!panel) continue
    if (!fitsPanel(contourSizeCm(panel.contourCm), element)) continue
    if (overlaps(kept, element)) continue
    kept.push(element)
  }
  return kept
}

function roundCm(value: number): number {
  return Math.round(value * 100) / 100
}

function clampShape(shape: PanelShape): PanelShape {
  const next = { ...shape }
  for (const key of Object.keys(SHAPE_LIMITS) as (keyof PanelShape)[]) {
    const [min, max] = SHAPE_LIMITS[key]
    const value = shape[key]
    const finite = typeof value === 'number' && Number.isFinite(value) ? value : min
    next[key] = roundCm(Math.min(max, Math.max(min, finite)))
  }
  return next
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

function shapedPanel(
  id: string,
  kind: ShapedKind,
  name: string,
  shape: PanelShape,
  material: string,
  mountHeightCm?: number,
): Panel {
  const clamped = clampShape(shape)
  return {
    id,
    kind,
    name,
    contourCm: shapeContour(kind, clamped),
    material,
    thicknessCm: THICKNESS_CM,
    seamAllowanceCm: SEAM_ALLOWANCE_CM,
    shape: clamped,
    ...(mountHeightCm === undefined ? {} : { mountHeightCm }),
  }
}

/**
 * Flat outline in centimeters. Y runs from the lower end to the upper end.
 * A strap is a tapered ribbon. A handle is a short loop with an opening at the bottom.
 */
export function shapeContour(kind: ShapedKind, shape: PanelShape): PointCm[] {
  const clamped = clampShape(shape)
  return kind === 'handle' ? handleLoop(clamped) : taperedRibbon(clamped)
}

export type HardwareStation = {
  xCm: number
  yCm: number
  widthCm: number
  thicknessCm: number
}

/** Centerline of a strap or handle, in the same centimeter space as its contour. */
export function hardwareStations(panel: Panel): HardwareStation[] | null {
  if (!panel.shape || (panel.kind !== 'strap' && panel.kind !== 'handle')) return null
  const contour = panel.contourCm
  if (contour.length < 4 || contour.length % 2 !== 0) return null
  const half = contour.length / 2
  const first = contour.slice(0, half)
  const second = contour.slice(half)
  const thicknessCm = Math.max(panel.shape.paddingCm, 0.15)
  if (panel.kind === 'strap') {
    const right = [...second].reverse()
    return first.map((left, index) => ({
      xCm: roundCm((left.xCm + right[index].xCm) / 2),
      yCm: roundCm((left.yCm + right[index].yCm) / 2),
      widthCm: roundCm(Math.max(Math.hypot(right[index].xCm - left.xCm, right[index].yCm - left.yCm), 0.4)),
      thicknessCm,
    }))
  }
  return first.map((outer, index) => {
    const inner = second[half - 1 - index]
    return {
      xCm: roundCm((outer.xCm + inner.xCm) / 2),
      yCm: roundCm((outer.yCm + inner.yCm) / 2),
      widthCm: roundCm(Math.max(Math.hypot(inner.xCm - outer.xCm, inner.yCm - outer.yCm), 0.4)),
      thicknessCm,
    }
  })
}

function taperedRibbon(shape: PanelShape): PointCm[] {
  const amp = shape.curvature * Math.max(shape.widthTopCm, shape.widthBottomCm) * 1.15
  const left: PointCm[] = []
  const right: PointCm[] = []
  for (let step = 0; step <= RIBBON_STEPS; step += 1) {
    const t = step / RIBBON_STEPS
    const yCm = roundCm(shape.lengthCm * t)
    const width = shape.widthBottomCm + (shape.widthTopCm - shape.widthBottomCm) * t
    const center = amp * Math.sin(2 * Math.PI * t)
    left.push({ xCm: roundCm(center - width / 2), yCm })
    right.push({ xCm: roundCm(center + width / 2), yCm })
  }
  return shiftToOrigin([...left, ...right.reverse()])
}

function handleLoop(shape: PanelShape): PointCm[] {
  const span = shape.lengthCm
  const bandTop = Math.min(shape.widthTopCm, span * 0.42)
  const bandBottom = Math.min(shape.widthBottomCm, span * 0.42)
  const rise = roundCm(Math.max(span * 0.48, bandTop + 0.8))
  const bow = shape.curvature * rise * 0.55
  const outer: PointCm[] = [
    { xCm: 0, yCm: 0 },
    { xCm: 0, yCm: roundCm(rise * 0.62) },
  ]
  for (let step = 0; step <= LOOP_STEPS; step += 1) {
    const t = step / LOOP_STEPS
    outer.push({
      xCm: roundCm(span * t),
      yCm: roundCm(rise + Math.sin(Math.PI * t) * bow),
    })
  }
  outer.push({ xCm: roundCm(span), yCm: roundCm(rise * 0.62) }, { xCm: roundCm(span), yCm: 0 })

  const innerLeft = bandBottom
  const innerRight = roundCm(span - bandBottom)
  const crown = Math.max(bandTop, 0.4)
  const innerRise = Math.max(rise - crown, 0.4)
  const innerBow = bow * 0.35
  const inner: PointCm[] = [
    { xCm: innerRight, yCm: 0 },
    { xCm: innerRight, yCm: roundCm(innerRise * 0.62) },
  ]
  for (let step = LOOP_STEPS; step >= 0; step -= 1) {
    const t = step / LOOP_STEPS
    const xCm = innerLeft + (innerRight - innerLeft) * t
    inner.push({
      xCm: roundCm(xCm),
      yCm: roundCm(innerRise + Math.sin(Math.PI * t) * innerBow),
    })
  }
  inner.push({ xCm: roundCm(innerLeft), yCm: roundCm(innerRise * 0.62) }, { xCm: roundCm(innerLeft), yCm: 0 })
  return shiftToOrigin([...outer, ...inner])
}

function shiftToOrigin(points: PointCm[]): PointCm[] {
  const minX = Math.min(...points.map((point) => point.xCm))
  const minY = Math.min(...points.map((point) => point.yCm))
  return points.map((point) => ({
    xCm: roundCm(point.xCm - minX),
    yCm: roundCm(point.yCm - minY),
  }))
}

/**
 * Body panels stay rectangles. Straps and handles follow the category.
 * Backpack: two padded S straps and one top loop. Sternum strap is optional and not in the template.
 * Bag: one flat shoulder strap and two loops.
 * Toiletry kit: one small hanging loop, no shoulder strap.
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
      shapedPanel('strap-shoulder', 'strap', 'Shoulder strap', {
        lengthCm: roundCm(heightCm * 2.2),
        widthTopCm: 3.2,
        widthBottomCm: 3.2,
        curvature: 0,
        paddingCm: 0.15,
      }, material),
      shapedPanel('handle-left', 'handle', 'Left handle', {
        lengthCm: roundCm(Math.min(14, widthCm * 0.38)),
        widthTopCm: 2.4,
        widthBottomCm: 2.2,
        curvature: 0.75,
        paddingCm: 0.25,
      }, material),
      shapedPanel('handle-right', 'handle', 'Right handle', {
        lengthCm: roundCm(Math.min(14, widthCm * 0.38)),
        widthTopCm: 2.4,
        widthBottomCm: 2.2,
        curvature: 0.75,
        paddingCm: 0.25,
      }, material),
    ]
  }
  const covered = [
    ...walls,
    panel('top', 'top', 'Top', widthCm, depthCm, material),
    panel('flap', 'flap', 'Flap', widthCm, depthCm + heightCm * 0.25, material),
  ]
  if (category === 'toiletry-kit') {
    return [
      ...covered,
      shapedPanel('handle', 'handle', 'Hanging loop', {
        lengthCm: roundCm(Math.min(8, widthCm * 0.36)),
        widthTopCm: 1.2,
        widthBottomCm: 1.2,
        curvature: 0.85,
        paddingCm: 0.15,
      }, material),
    ]
  }
  return [
    ...covered,
    shapedPanel('strap-left', 'strap', 'Left strap', {
      lengthCm: roundCm(heightCm * 1.5),
      widthTopCm: 6,
      widthBottomCm: 3.5,
      curvature: 0.65,
      paddingCm: 0.8,
    }, material),
    shapedPanel('strap-right', 'strap', 'Right strap', {
      lengthCm: roundCm(heightCm * 1.5),
      widthTopCm: 6,
      widthBottomCm: 3.5,
      curvature: 0.65,
      paddingCm: 0.8,
    }, material),
    shapedPanel('handle', 'handle', 'Top handle', {
      lengthCm: roundCm(Math.min(12, widthCm * 0.4)),
      widthTopCm: 2.5,
      widthBottomCm: 2.2,
      curvature: 0.8,
      paddingCm: 0.3,
    }, material),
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

function readUnitInterval(value: unknown, label: string): number {
  if (typeof value !== 'number' || !Number.isFinite(value) || value < 0 || value > 1) {
    throw new ProjectFileError(`${label} must be a number from 0 to 1.`)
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

function readMountHeight(value: unknown, label: string): number {
  const height = readFiniteCm(value, label)
  if (height < MOUNT_MIN_CM || height > MOUNT_MAX_CM) {
    throw new ProjectFileError(`${label} must be from ${MOUNT_MIN_CM} to ${MOUNT_MAX_CM} cm.`)
  }
  return height
}

function readShape(value: unknown, id: string): PanelShape {
  if (!isRecord(value)) {
    throw new ProjectFileError(`Panel ${id} needs a shape with length, widths, curve, and padding.`)
  }
  return {
    lengthCm: readDimension(value.lengthCm, `Panel ${id} length`),
    widthTopCm: readDimension(value.widthTopCm, `Panel ${id} top width`),
    widthBottomCm: readDimension(value.widthBottomCm, `Panel ${id} bottom width`),
    curvature: readUnitInterval(value.curvature, `Panel ${id} curve`),
    paddingCm: readNonNegativeCm(value.paddingCm, `Panel ${id} padding`),
  }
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
  const panelItem: Panel = {
    id,
    kind: value.kind,
    name: readName(value.name, `Panel ${id} name`),
    contourCm: readContour(value.contourCm, id),
    material: readName(value.material, `Panel ${id} material`),
    thicknessCm: readDimension(value.thicknessCm, `Panel ${id} thickness`),
    seamAllowanceCm: readNonNegativeCm(value.seamAllowanceCm, `Panel ${id} seam allowance`),
  }
  if (value.kind === 'strap' || value.kind === 'handle') {
    panelItem.shape = readShape(value.shape, id)
  }
  if (id === 'strap-sternum') {
    panelItem.mountHeightCm =
      value.mountHeightCm === undefined ? 18 : readMountHeight(value.mountHeightCm, `Panel ${id} mount height`)
  }
  return panelItem
}

function isElementKind(value: unknown): value is ElementKind {
  return typeof value === 'string' && ELEMENT_KINDS.some((kind) => kind === value)
}

function isAttachment(value: unknown): value is Attachment {
  return typeof value === 'string' && ATTACHMENTS.some((attachment) => attachment === value)
}

function readElement(value: unknown, seen: Set<string>, panels: Panel[]): ProductElement {
  if (!isRecord(value)) {
    throw new ProjectFileError('An element in this file is not an object.')
  }
  const id = readName(value.id, 'Element id')
  if (seen.has(id)) {
    throw new ProjectFileError(`Element ${id} is listed twice.`)
  }
  seen.add(id)
  if (!isElementKind(value.kind)) {
    throw new ProjectFileError(`Element ${id} has an unknown kind.`)
  }
  const panelId = readName(value.panelId, `Element ${id} panel`)
  if (!panels.some((panel) => panel.id === panelId)) {
    throw new ProjectFileError(`Element ${id} is not attached to a panel in this file.`)
  }
  if (!isAttachment(value.attachment)) {
    throw new ProjectFileError(`Element ${id} has an unknown attachment.`)
  }
  if (!isClosure(value.closure)) {
    throw new ProjectFileError(`Element ${id} has an unknown closure.`)
  }
  if (!isPlacement(value.placement)) {
    throw new ProjectFileError(`Element ${id} has an unknown placement.`)
  }
  if (typeof value.locked !== 'boolean') {
    throw new ProjectFileError(`Element ${id} has no lock flag.`)
  }
  const rotationDeg = readFiniteCm(value.rotationDeg, `Element ${id} rotation`)
  if (rotationDeg < -180 || rotationDeg > 180) {
    throw new ProjectFileError(`Element ${id} rotation must be from -180 to 180 degrees.`)
  }
  const element: ProductElement = {
    id,
    kind: value.kind,
    name: readName(value.name, `Element ${id} name`),
    panelId,
    attachment: value.attachment,
    closure: value.closure,
    placement: value.placement,
    xCm: readFiniteCm(value.xCm, `Element ${id} x`),
    yCm: readFiniteCm(value.yCm, `Element ${id} y`),
    widthCm: readDimension(value.widthCm, `Element ${id} width`),
    heightCm: readDimension(value.heightCm, `Element ${id} height`),
    depthCm: readDimension(value.depthCm, `Element ${id} depth`),
    rotationDeg,
    locked: value.locked,
    ...(value.surface === undefined || value.surface === null ? {} : { surface: readSurface(value.surface, id) }),
  }
  const panel = panels.find((item) => item.id === panelId)
  if (!panel || !fitsPanel(contourSizeCm(panel.contourCm), element)) {
    throw new ProjectFileError(`Element ${id} does not fit on its panel.`)
  }
  return element
}

function isClosure(value: unknown): value is Closure {
  return typeof value === 'string' && CLOSURES.some((closure) => closure === value)
}

function isPlacement(value: unknown): value is Placement {
  return typeof value === 'string' && PLACEMENTS.some((placement) => placement === value)
}

function readBox(product: Record<string, unknown>): { widthCm: number; heightCm: number; depthCm: number } {
  return {
    widthCm: readDimension(product.widthCm, 'Width'),
    heightCm: readDimension(product.heightCm, 'Height'),
    depthCm: readDimension(product.depthCm, 'Depth'),
  }
}

function shapeFromContour(kind: PanelKind, contour: PointCm[]): PanelShape {
  const size = contourSizeCm(contour)
  const width = roundCm(Math.max(size.widthCm, 0.4))
  const length = roundCm(Math.max(size.heightCm, 2))
  return {
    lengthCm: length,
    widthTopCm: width,
    widthBottomCm: width,
    curvature: 0,
    paddingCm: kind === 'handle' ? 0.2 : 0.4,
  }
}

function contourPoints(value: unknown): PointCm[] | null {
  if (!Array.isArray(value) || value.length < 3) return null
  const points: PointCm[] = []
  for (const point of value) {
    if (!isRecord(point) || typeof point.xCm !== 'number' || typeof point.yCm !== 'number') return null
    if (!Number.isFinite(point.xCm) || !Number.isFinite(point.yCm)) return null
    points.push({ xCm: point.xCm, yCm: point.yCm })
  }
  return points
}

function migrateV1(data: Record<string, unknown>): Record<string, unknown> {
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

function migrateV2ToV3(data: Record<string, unknown>): Record<string, unknown> {
  if (!isRecord(data.product)) {
    throw new ProjectFileError('This file has no product.')
  }
  const panels = Array.isArray(data.product.panels)
    ? data.product.panels.map((item) => {
        if (!isRecord(item)) return item
        if (item.kind !== 'strap' && item.kind !== 'handle') return item
        if (isRecord(item.shape)) return item
        const contour = contourPoints(item.contourCm)
        if (!contour) return item
        return { ...item, shape: shapeFromContour(item.kind, contour) }
      })
    : data.product.panels
  return {
    schemaVersion: 3,
    product: { ...data.product, panels },
  }
}

function migrateV3ToV4(data: Record<string, unknown>): Record<string, unknown> {
  if (!isRecord(data.product)) {
    throw new ProjectFileError('This file has no product.')
  }
  const elements = Array.isArray(data.product.elements) ? data.product.elements : []
  return {
    schemaVersion: 4,
    product: { ...data.product, elements },
  }
}

function migrateV4ToV5(data: Record<string, unknown>): Record<string, unknown> {
  if (!isRecord(data.product)) {
    throw new ProjectFileError('This file has no product.')
  }
  const elements = Array.isArray(data.product.elements) ? data.product.elements.map(upgradeElement) : []
  return {
    schemaVersion: 5,
    product: { ...data.product, elements },
  }
}

function migrateV5ToV6(data: Record<string, unknown>): Record<string, unknown> {
  if (!isRecord(data.product)) {
    throw new ProjectFileError('This file has no product.')
  }
  return {
    schemaVersion: 6,
    product: data.product,
    references: emptyReferences(),
  }
}

function migrateV6ToV7(data: Record<string, unknown>): Record<string, unknown> {
  if (!isRecord(data.product)) {
    throw new ProjectFileError('This file has no product.')
  }
  const product = data.product
  const references = isRecord(data.references) ? data.references : emptyReferences()
  const photo = upgradePhoto(references.photo, product)
  const panels = Array.isArray(product.panels)
    ? product.panels.map((item) => {
        if (!isRecord(item) || item.id !== 'strap-sternum' || typeof item.mountHeightCm === 'number') return item
        const heightCm = typeof product.heightCm === 'number' ? product.heightCm : DEFAULT_HEIGHT_CM
        return { ...item, mountHeightCm: clampMountHeight(heightCm * 0.38) }
      })
    : product.panels
  return {
    schemaVersion: 7,
    product: { ...product, panels },
    references: { ...references, photo: photo ?? null, silhouette: references.silhouette ?? null },
  }
}

function migrateV7ToV8(data: Record<string, unknown>): Record<string, unknown> {
  if (!isRecord(data.product)) {
    throw new ProjectFileError('This file has no product.')
  }
  const references = isRecord(data.references) ? { ...data.references } : emptyReferences()
  if (isRecord(references.silhouette)) {
    references.silhouette = {
      ...references.silhouette,
      role: references.silhouette.role === 'product' ? 'product' : 'trace',
      parts: Array.isArray(references.silhouette.parts) ? references.silhouette.parts : [],
    }
  }
  return {
    schemaVersion: 8,
    product: data.product,
    references,
  }
}

function migrateV8ToV9(data: Record<string, unknown>): Record<string, unknown> {
  if (!isRecord(data.product)) {
    throw new ProjectFileError('This file has no product.')
  }
  return {
    schemaVersion: 9,
    product: data.product,
    references: isRecord(data.references) ? data.references : emptyReferences(),
    fit: isRecord(data.fit) ? data.fit : defaultFit(),
  }
}

function migrateV9ToV10(data: Record<string, unknown>): Record<string, unknown> {
  if (!isRecord(data.product)) {
    throw new ProjectFileError('This file has no product.')
  }
  const references = isRecord(data.references) ? { ...data.references } : emptyReferences()
  if (isRecord(references.silhouette)) {
    references.silhouette = {
      ...references.silhouette,
      backSide: isBackSide(references.silhouette.backSide) ? references.silhouette.backSide : 'back',
      boxBefore: references.silhouette.boxBefore ?? null,
    }
  }
  return {
    schemaVersion: 10,
    product: data.product,
    references,
    fit: isRecord(data.fit) ? data.fit : defaultFit(),
  }
}

function migrateV10ToV11(data: Record<string, unknown>): Record<string, unknown> {
  if (!isRecord(data.product)) {
    throw new ProjectFileError('This file has no product.')
  }
  const fit = isRecord(data.fit) ? { ...data.fit } : defaultFit()
  if (Array.isArray(fit.items)) {
    fit.items = fit.items.map((item) => {
      if (!isRecord(item)) return item
      return {
        ...item,
        shape: item.shape === 'cylinder' || item.shape === 'rounded-box' || item.shape === 'box' ? item.shape : 'box',
        color: typeof item.color === 'string' ? item.color : '#6a8fbf',
        placed: typeof item.placed === 'boolean' ? item.placed : false,
        locked: typeof item.locked === 'boolean' ? item.locked : false,
        xCm: typeof item.xCm === 'number' ? item.xCm : 0,
        yCm: typeof item.yCm === 'number' ? item.yCm : 0,
        zCm: typeof item.zCm === 'number' ? item.zCm : 0,
        rotXDeg: typeof item.rotXDeg === 'number' ? item.rotXDeg : 0,
        rotYDeg: typeof item.rotYDeg === 'number' ? item.rotYDeg : 0,
        rotZDeg: typeof item.rotZDeg === 'number' ? item.rotZDeg : 0,
      }
    })
  }
  return {
    schemaVersion: 11,
    product: data.product,
    references: isRecord(data.references) ? data.references : emptyReferences(),
    fit,
  }
}

function upgradePhoto(value: unknown, product: Record<string, unknown>): unknown {
  if (!isRecord(value)) return value
  if (typeof value.xCm === 'number' && typeof value.yCm === 'number' && typeof value.zCm === 'number') return value
  const productWidth = typeof product.widthCm === 'number' ? product.widthCm : DEFAULT_WIDTH_CM
  const photoWidth = typeof value.widthCm === 'number' ? value.widthCm : 45
  return {
    ...value,
    xCm: photoBesideX(productWidth, photoWidth),
    yCm: 0,
    zCm: 0,
    rotationDeg: typeof value.rotationDeg === 'number' ? value.rotationDeg : 0,
  }
}

function upgradeElement(value: unknown): unknown {
  if (!isRecord(value)) return value
  const kind = typeof value.kind === 'string' ? value.kind : ''
  const attachment = typeof value.attachment === 'string' ? value.attachment : ''
  return {
    ...value,
    depthCm: typeof value.depthCm === 'number' ? value.depthCm : legacyDepth(kind),
    rotationDeg: typeof value.rotationDeg === 'number' ? value.rotationDeg : 0,
    locked: typeof value.locked === 'boolean' ? value.locked : false,
    placement: value.placement === 'inside' || value.placement === 'outside' ? value.placement : legacyPlacement(kind),
    closure: isClosure(value.closure) ? value.closure : legacyClosure(kind, attachment),
  }
}

function legacyPlacement(kind: string): Placement {
  if (
    kind === 'internal-pocket' ||
    kind === 'hidden-pocket' ||
    kind === 'organizer' ||
    kind === 'laptop-sleeve' ||
    kind === 'cable-elastics' ||
    kind === 'key-tab' ||
    kind === 'compartment' ||
    kind === 'divider'
  ) {
    return 'inside'
  }
  return 'outside'
}

function legacyClosure(kind: string, attachment: string): Closure {
  if (kind === 'hidden-pocket') return 'hidden-zipper'
  if (kind === 'zippered-pocket' || kind === 'zipper') return 'zipper'
  if (kind === 'cable-elastics') return 'elastic'
  if (attachment === 'velcro') return 'velcro'
  if (attachment === 'snap') return 'snap'
  return 'open'
}

function legacyDepth(kind: string): number {
  if (kind === 'zipper') return 0.4
  if (kind === 'carabiner-loop' || kind === 'key-tab') return 0.8
  return 2.5
}

function parseCurrent(data: Record<string, unknown>): ProjectFile {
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
  const seenPanels = new Set<string>()
  const panels = data.product.panels.map((item) => readPanel(item, seenPanels))
  if (!Array.isArray(data.product.elements)) {
    throw new ProjectFileError('This file has no element list.')
  }
  const seenElements = new Set<string>()
  const elements = data.product.elements.map((item) => readElement(item, seenElements, panels))
  for (let index = 0; index < elements.length; index += 1) {
    if (overlaps(elements.slice(0, index), elements[index])) {
      throw new ProjectFileError(`Element ${elements[index].id} overlaps another item.`)
    }
  }
  return {
    schemaVersion: SCHEMA_VERSION,
    product: {
      category: data.product.category,
      ...box,
      panels,
      elements,
    },
    references: readReferences(data.references),
    fit: readFit(data.fit),
  }
}

const MATERIALS_IDS = new Set(['nylon', 'waterproof-nylon', 'polyester', 'cordura', 'leather'])

function clampAngle(value: number): number {
  const rounded = Math.round(value)
  if (rounded > 180) return 180
  if (rounded < -180) return -180
  return rounded
}

function clampFitItem(item: FitItem): FitItem {
  const shape: CraftShape = item.shape === 'cylinder' || item.shape === 'rounded-box' ? item.shape : 'box'
  const color = /^#[0-9a-fA-F]{6}$/.test(item.color) ? item.color : '#6a8fbf'
  return {
    id: item.id,
    name: item.name,
    shape,
    color,
    lengthCm: Math.min(200, Math.max(0.5, item.lengthCm)),
    widthCm: Math.min(200, Math.max(0.5, item.widthCm)),
    heightCm: Math.min(200, Math.max(0.5, item.heightCm)),
    weightKg: Math.min(50, Math.max(0, item.weightKg)),
    space: item.space,
    placed: item.placed,
    locked: item.locked,
    xCm: clampPhotoOffset(item.xCm),
    yCm: clampPhotoOffset(item.yCm),
    zCm: clampPhotoOffset(item.zCm),
    rotXDeg: clampAngle(item.rotXDeg),
    rotYDeg: clampAngle(item.rotYDeg),
    rotZDeg: clampAngle(item.rotZDeg),
  }
}

function clampFit(fit: FitSettings): FitSettings {
  const freeRatio = Math.min(1.2, Math.max(0.5, fit.freeRatio))
  const tightRatio = Math.min(1.3, Math.max(freeRatio, fit.tightRatio))
  const zipRatio = Math.min(1.5, Math.max(tightRatio, fit.zipRatio))
  return {
    freeRatio: Math.round(freeRatio * 100) / 100,
    tightRatio: Math.round(tightRatio * 100) / 100,
    zipRatio: Math.round(zipRatio * 100) / 100,
    maxWeightKg: Math.min(80, Math.max(0.5, fit.maxWeightKg)),
    items: fit.items,
  }
}

function readFit(value: unknown): FitSettings {
  if (!isRecord(value) || !Array.isArray(value.items)) {
    throw new ProjectFileError('This file has no fit check.')
  }
  const seen = new Set<string>()
  const items = value.items.map((item) => {
    if (!isRecord(item)) throw new ProjectFileError('A fit item in this file is not an object.')
    const id = readName(item.id, 'Fit item id')
    if (seen.has(id)) throw new ProjectFileError(`Fit item ${id} is listed twice.`)
    seen.add(id)
    const shape: CraftShape = item.shape === 'cylinder' || item.shape === 'rounded-box' || item.shape === 'box' ? item.shape : 'box'
    return clampFitItem({
      id,
      name: readName(item.name, `Fit item ${id} name`),
      shape,
      color: typeof item.color === 'string' ? item.color : '#6a8fbf',
      lengthCm: readDimension(item.lengthCm, `Fit item ${id} length`),
      widthCm: readDimension(item.widthCm, `Fit item ${id} width`),
      heightCm: readDimension(item.heightCm, `Fit item ${id} height`),
      weightKg: readNonNegativeCm(item.weightKg, `Fit item ${id} weight`),
      space: readName(item.space, `Fit item ${id} space`),
      placed: item.placed === true,
      locked: item.locked === true,
      xCm: typeof item.xCm === 'number' ? item.xCm : 0,
      yCm: typeof item.yCm === 'number' ? item.yCm : 0,
      zCm: typeof item.zCm === 'number' ? item.zCm : 0,
      rotXDeg: typeof item.rotXDeg === 'number' ? item.rotXDeg : 0,
      rotYDeg: typeof item.rotYDeg === 'number' ? item.rotYDeg : 0,
      rotZDeg: typeof item.rotZDeg === 'number' ? item.rotZDeg : 0,
    })
  })
  if (typeof value.freeRatio !== 'number' || typeof value.tightRatio !== 'number' || typeof value.zipRatio !== 'number') {
    throw new ProjectFileError('Fit thresholds must be numbers.')
  }
  if (typeof value.maxWeightKg !== 'number') {
    throw new ProjectFileError('The weight limit must be a number.')
  }
  return clampFit({
    freeRatio: value.freeRatio,
    tightRatio: value.tightRatio,
    zipRatio: value.zipRatio,
    maxWeightKg: value.maxWeightKg,
    items,
  })
}

function readReferences(value: unknown): ProjectReferences {
  if (!isRecord(value)) {
    throw new ProjectFileError('This file has no reference list.')
  }
  return {
    photo: value.photo === null ? null : readPhoto(value.photo),
    silhouette: value.silhouette === null ? null : readSilhouette(value.silhouette),
  }
}

function readPhoto(value: unknown): PhotoReference {
  if (!isRecord(value)) {
    throw new ProjectFileError('This file has an invalid photo reference.')
  }
  const path = readReferencePath(value.path, 'Photo path')
  const name = readReferenceName(value.name, 'Photo name')
  if (name !== fileBaseName(path)) {
    throw new ProjectFileError('Photo name must match the file name.')
  }
  if (!PHOTO_EXTENSIONS.some((extension) => extension === fileExtension(path))) {
    throw new ProjectFileError('This file type cannot be used as a photo.')
  }
  const widthCm = readFiniteCm(value.widthCm, 'Photo width')
  if (widthCm < PHOTO_WIDTH_MIN_CM || widthCm > PHOTO_WIDTH_MAX_CM) {
    throw new ProjectFileError('Photo width must be from 5 to 200 cm.')
  }
  return {
    path,
    name,
    widthCm,
    opacity: readReferenceOpacity(value.opacity, 'Photo opacity'),
    xCm: readPhotoOffset(value.xCm, 'Photo x'),
    yCm: readPhotoOffset(value.yCm, 'Photo y'),
    zCm: readPhotoOffset(value.zCm, 'Photo z'),
    rotationDeg: readPhotoRotation(value.rotationDeg),
  }
}

function readPhotoOffset(value: unknown, label: string): number {
  const offset = readFiniteCm(value, label)
  if (Math.abs(offset) > PHOTO_OFFSET_MAX_CM) {
    throw new ProjectFileError(`${label} must stay within ${PHOTO_OFFSET_MAX_CM} cm of the product.`)
  }
  return offset
}

function readPhotoRotation(value: unknown): number {
  const rotation = readFiniteCm(value, 'Photo rotation')
  if (rotation < -180 || rotation > 180) {
    throw new ProjectFileError('Photo rotation must be from -180 to 180 degrees.')
  }
  return rotation
}

function readSilhouette(value: unknown): SilhouetteReference {
  if (!isRecord(value)) {
    throw new ProjectFileError('This file has an invalid model reference.')
  }
  const path = readReferencePath(value.path, 'Model path')
  const name = readReferenceName(value.name, 'Model name')
  if (name !== fileBaseName(path)) {
    throw new ProjectFileError('Model name must match the file name.')
  }
  const format = fileExtension(path)
  if (!isSilhouetteFormat(value.format) || value.format !== format) {
    throw new ProjectFileError('This file type cannot be used as a model.')
  }
  const scale = readFiniteCm(value.scale, 'Model scale')
  if (scale < SILHOUETTE_SCALE_MIN || scale > SILHOUETTE_SCALE_MAX) {
    throw new ProjectFileError('Model scale must be from 0.2 to 5.')
  }
  if (!isModelRole(value.role)) {
    throw new ProjectFileError('This model has an unknown role.')
  }
  if (!Array.isArray(value.parts)) {
    throw new ProjectFileError('This model has no part list.')
  }
  if (!isBackSide(value.backSide)) {
    throw new ProjectFileError('This model has an unknown back side.')
  }
  const seenParts = new Set<string>()
  return {
    path,
    name,
    format: value.format,
    scale,
    opacity: readReferenceOpacity(value.opacity, 'Model opacity'),
    role: value.role,
    parts: value.parts.map((item) => readPart(item, seenParts)),
    backSide: value.backSide,
    boxBefore: value.boxBefore === null || value.boxBefore === undefined ? null : readBoxSize(value.boxBefore),
  }
}

function readBoxSize(value: unknown): BoxSize {
  if (!isRecord(value)) {
    throw new ProjectFileError('The saved box size is missing.')
  }
  return {
    widthCm: readDimension(value.widthCm, 'Saved width'),
    heightCm: readDimension(value.heightCm, 'Saved height'),
    depthCm: readDimension(value.depthCm, 'Saved depth'),
  }
}

function isModelRole(value: unknown): value is ModelRole {
  return typeof value === 'string' && MODEL_ROLES.some((role) => role === value)
}

function readPart(value: unknown, seen: Set<string>): MeshPartEdit {
  if (!isRecord(value)) {
    throw new ProjectFileError('A model part in this file is not an object.')
  }
  const id = readName(value.id, 'Model part id')
  if (id.length > 200) {
    throw new ProjectFileError('A model part id is too long.')
  }
  if (seen.has(id)) {
    throw new ProjectFileError(`Model part ${id} is listed twice.`)
  }
  seen.add(id)
  if (typeof value.hidden !== 'boolean' || typeof value.deleted !== 'boolean') {
    throw new ProjectFileError(`Model part ${id} needs hidden and deleted flags.`)
  }
  const scale = readFiniteCm(value.scale, `Model part ${id} scale`)
  if (scale < PART_SCALE_MIN || scale > PART_SCALE_MAX) {
    throw new ProjectFileError(`Model part ${id} scale must be from ${PART_SCALE_MIN} to ${PART_SCALE_MAX}.`)
  }
  return {
    id,
    hidden: value.hidden,
    deleted: value.deleted,
    xCm: readPhotoOffset(value.xCm, `Model part ${id} x`),
    yCm: readPhotoOffset(value.yCm, `Model part ${id} y`),
    zCm: readPhotoOffset(value.zCm, `Model part ${id} z`),
    scale,
  }
}

function readSurface(value: unknown, id: string): SurfaceAnchor {
  if (!isRecord(value)) {
    throw new ProjectFileError(`Element ${id} has an invalid surface point.`)
  }
  const anchor = {
    partId: readName(value.partId, `Element ${id} surface part`),
    u: readFiniteCm(value.u, `Element ${id} surface u`),
    v: readFiniteCm(value.v, `Element ${id} surface v`),
    w: readFiniteCm(value.w, `Element ${id} surface w`),
    nx: readFiniteCm(value.nx, `Element ${id} surface normal`),
    ny: readFiniteCm(value.ny, `Element ${id} surface normal`),
    nz: readFiniteCm(value.nz, `Element ${id} surface normal`),
  }
  if ([anchor.u, anchor.v, anchor.w].some((item) => Math.abs(item) > 5)) {
    throw new ProjectFileError(`Element ${id} surface point is outside the model.`)
  }
  const length = Math.hypot(anchor.nx, anchor.ny, anchor.nz)
  if (length < 1e-4) {
    throw new ProjectFileError(`Element ${id} surface normal is missing.`)
  }
  return { ...anchor, nx: anchor.nx / length, ny: anchor.ny / length, nz: anchor.nz / length }
}

function readReferencePath(value: unknown, label: string): string {
  if (typeof value !== 'string' || value.trim().length === 0 || value.length > 1024 || value.includes('\0')) {
    throw new ProjectFileError(`${label} must be a file path.`)
  }
  return value
}

function readReferenceName(value: unknown, label: string): string {
  if (typeof value !== 'string' || value.trim().length === 0 || value.length > 255 || !isPlainFileName(value)) {
    throw new ProjectFileError(`${label} must be a file name.`)
  }
  return value
}

function isPlainFileName(value: string): boolean {
  if (value.includes('/') || value.includes('\\')) return false
  for (let index = 0; index < value.length; index += 1) {
    if (value.charCodeAt(index) <= 31) return false
  }
  return true
}

function readReferenceOpacity(value: unknown, label: string): number {
  if (typeof value !== 'number' || !Number.isFinite(value) || value < REFERENCE_OPACITY_MIN || value > REFERENCE_OPACITY_MAX) {
    throw new ProjectFileError(`${label} must be a number from 0.05 to 1.`)
  }
  return value
}

function isSilhouetteFormat(value: unknown): value is SilhouetteFormat {
  return typeof value === 'string' && SILHOUETTE_FORMATS.some((format) => format === value)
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

  const withPanels = version < 2 ? migrateV1(raw) : version < 3 ? migrateV2ToV3(raw) : raw
  const withElements = version < 4 ? migrateV3ToV4(withPanels) : withPanels
  const withClosures = version < 5 ? migrateV4ToV5(withElements) : withElements
  const withReferences = version < 6 ? migrateV5ToV6(withClosures) : withClosures
  const withPhotoPose = version < 7 ? migrateV6ToV7(withReferences) : withReferences
  const withModel = version < 8 ? migrateV7ToV8(withPhotoPose) : withPhotoPose
  const withFit = version < 9 ? migrateV8ToV9(withModel) : withModel
  const withBack = version < 10 ? migrateV9ToV10(withFit) : withFit
  const current = version < 11 ? migrateV10ToV11(withBack) : withBack
  return parseCurrent(current)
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
