export const SCHEMA_VERSION = 4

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
] as const
export const ATTACHMENTS = ['stitched', 'zipper', 'velcro', 'snap', 'carabiner'] as const

export type ProductCategory = (typeof PRODUCT_CATEGORIES)[number]
export type PanelKind = (typeof PANEL_KINDS)[number]
export type ShapedKind = 'strap' | 'handle'
export type ElementKind = (typeof ELEMENT_KINDS)[number]
export type Attachment = (typeof ATTACHMENTS)[number]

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
}

/** Something fastened to a panel. Position is the lower-left corner on that panel, in centimeters. */
export type ProductElement = {
  id: string
  kind: ElementKind
  name: string
  panelId: string
  attachment: Attachment
  xCm: number
  yCm: number
  widthCm: number
  heightCm: number
}

/**
 * Schema 4 stores the outer box, flat panels, and fastened elements.
 * Strap and handle panels carry a parametric shape.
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
}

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
  const panels = buildPanels(product.category, widthCm, heightCm, depthCm)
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
      widthTopCm: 2.5,
      widthBottomCm: 2.5,
      curvature: 0.15,
      paddingCm: 0.25,
    },
    product.panels[0]?.material ?? 'nylon',
  )
  const handleAt = without.findIndex((item) => item.kind === 'handle')
  const panels = [...without]
  panels.splice(handleAt === -1 ? panels.length : handleAt, 0, sternum)
  return { ...product, panels }
}

const ELEMENT_PRESET: Record<ElementKind, { name: string; attachment: Attachment; widthCm: number; heightCm: number }> = {
  'patch-pocket': { name: 'Patch pocket', attachment: 'stitched', widthCm: 12, heightCm: 14 },
  'internal-pocket': { name: 'Internal pocket', attachment: 'stitched', widthCm: 12, heightCm: 16 },
  'zippered-pocket': { name: 'Zippered pocket', attachment: 'zipper', widthCm: 14, heightCm: 12 },
  'hidden-pocket': { name: 'Hidden pocket', attachment: 'zipper', widthCm: 10, heightCm: 12 },
  zipper: { name: 'Zipper', attachment: 'zipper', widthCm: 18, heightCm: 1.5 },
  organizer: { name: 'Organizer', attachment: 'stitched', widthCm: 10, heightCm: 16 },
  'carabiner-loop': { name: 'Carabiner loop', attachment: 'carabiner', widthCm: 2.5, heightCm: 3 },
  'shoe-bag': { name: 'Shoe bag', attachment: 'carabiner', widthCm: 8, heightCm: 6 },
  'laptop-sleeve': { name: 'Laptop sleeve', attachment: 'stitched', widthCm: 24, heightCm: 28 },
  'cable-elastics': { name: 'Cable elastics', attachment: 'stitched', widthCm: 8, heightCm: 3 },
  'key-tab': { name: 'Key tab', attachment: 'stitched', widthCm: 2, heightCm: 4 },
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
  const panel = product.panels.find((item) => item.id === input.panelId)
  if (!panel) return { ok: false, message: 'This side has no panel for that item.' }
  const size = contourSizeCm(panel.contourCm)
  const widthCm = Math.min(preset.widthCm, snapCm(size.widthCm))
  const heightCm = Math.min(preset.heightCm, snapCm(size.heightCm))
  if (widthCm < 0.5 || heightCm < 0.5) return { ok: false, message: 'That panel is too small for this item.' }
  const placed = clampRect(size, input.xCm - widthCm / 2, input.yCm - heightCm / 2, widthCm, heightCm)
  const element: ProductElement = {
    id: nextElementId(product.elements),
    kind: input.kind,
    name: preset.name,
    panelId: input.panelId,
    attachment: preset.attachment,
    ...placed,
  }
  if (!fitsPanel(size, element) || overlaps(product.elements, element)) {
    return { ok: false, message: 'That spot is already used.' }
  }
  return { ok: true, product: { ...product, elements: [...product.elements, element] } }
}

export function moveElement(product: ProjectFile['product'], elementId: string, xCm: number, yCm: number): ElementEdit {
  const current = product.elements.find((item) => item.id === elementId)
  const panel = product.panels.find((item) => item.id === current?.panelId)
  if (!current || !panel) return { ok: false, message: 'That item is no longer on a panel.' }
  const placed = clampRect(contourSizeCm(panel.contourCm), xCm, yCm, current.widthCm, current.heightCm)
  const next = { ...current, ...placed }
  if (overlaps(product.elements, next, current.id)) return { ok: false, message: 'That spot is already used.' }
  return { ok: true, product: replaceElement(product, next) }
}

export function resizeElement(
  product: ProjectFile['product'],
  elementId: string,
  widthCm: number,
  heightCm: number,
): ElementEdit {
  const current = product.elements.find((item) => item.id === elementId)
  const panel = product.panels.find((item) => item.id === current?.panelId)
  if (!current || !panel) return { ok: false, message: 'That item is no longer on a panel.' }
  const size = contourSizeCm(panel.contourCm)
  const width = snapCm(Math.min(20, Math.max(0.5, widthCm)))
  const height = snapCm(Math.min(80, Math.max(0.5, heightCm)))
  const placed = clampRect(size, current.xCm, current.yCm, Math.min(width, size.widthCm), Math.min(height, size.heightCm))
  const next = { ...current, ...placed }
  if (!fitsPanel(size, next) || overlaps(product.elements, next, current.id)) {
    return { ok: false, message: 'That size overlaps another item.' }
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

export function removeElement(product: ProjectFile['product'], elementId: string): ProjectFile['product'] {
  return { ...product, elements: product.elements.filter((item) => item.id !== elementId) }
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

function clampRect(
  panel: { widthCm: number; heightCm: number },
  xCm: number,
  yCm: number,
  widthCm: number,
  heightCm: number,
): { xCm: number; yCm: number; widthCm: number; heightCm: number } {
  const width = snapCm(widthCm)
  const height = snapCm(heightCm)
  const maxX = Math.max(0, snapCm(panel.widthCm - width))
  const maxY = Math.max(0, snapCm(panel.heightCm - height))
  return {
    xCm: Math.min(maxX, Math.max(0, snapCm(xCm))),
    yCm: Math.min(maxY, Math.max(0, snapCm(yCm))),
    widthCm: width,
    heightCm: height,
  }
}

function fitsPanel(panel: { widthCm: number; heightCm: number }, element: ProductElement): boolean {
  return (
    element.xCm >= -0.001 &&
    element.yCm >= -0.001 &&
    element.xCm + element.widthCm <= panel.widthCm + 0.001 &&
    element.yCm + element.heightCm <= panel.heightCm + 0.001
  )
}

function overlaps(elements: ProductElement[], element: ProductElement, ignoreId?: string): boolean {
  return elements.some((other) => {
    if (other.id === ignoreId || other.panelId !== element.panelId) return false
    return (
      element.xCm < other.xCm + other.widthCm - 0.001 &&
      element.xCm + element.widthCm > other.xCm + 0.001 &&
      element.yCm < other.yCm + other.heightCm - 0.001 &&
      element.yCm + element.heightCm > other.yCm + 0.001
    )
  })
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

function shapedPanel(id: string, kind: ShapedKind, name: string, shape: PanelShape, material: string): Panel {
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
  const element: ProductElement = {
    id,
    kind: value.kind,
    name: readName(value.name, `Element ${id} name`),
    panelId,
    attachment: value.attachment,
    xCm: readNonNegativeCm(value.xCm, `Element ${id} x`),
    yCm: readNonNegativeCm(value.yCm, `Element ${id} y`),
    widthCm: readDimension(value.widthCm, `Element ${id} width`),
    heightCm: readDimension(value.heightCm, `Element ${id} height`),
  }
  const panel = panels.find((item) => item.id === panelId)
  if (!panel || !fitsPanel(contourSizeCm(panel.contourCm), element)) {
    throw new ProjectFileError(`Element ${id} does not fit on its panel.`)
  }
  return element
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
    schemaVersion: SCHEMA_VERSION,
    product: { ...data.product, elements },
  }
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

  const withPanels = version < 2 ? migrateV1(raw) : version < 3 ? migrateV2ToV3(raw) : raw
  const current = version < 4 ? migrateV3ToV4(withPanels) : withPanels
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
