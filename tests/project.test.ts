import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import { historyFrom, historyPush, historyRedo, historyUndo } from '../src/shared/history.ts'
import {
  addElement,
  addFitItem,
  backToBox,
  buildPanels,
  duplicateElement,
  hardwareStations,
  contourSizeCm,
  SCHEMA_VERSION,
  createDefaultProject,
  createTemplate,
  migrateProject,
  parseProjectJson,
  ProjectFileError,
  resizeProduct,
  serializeProject,
  setElementLocked,
  setElementSurface,
  setSternumStrap,
  updateElement,
  updatePanelShape,
  updatePhoto,
  updateSilhouette,
  adoptModel,
  volumeLiters,
  withPhoto,
  withSilhouette,
  makePhotoReference,
  makeSilhouetteReference,
  type PointCm,
} from '../src/shared/project.ts'
import { gltfSiblingNames } from '../src/shared/gltfFolder.ts'
import { checkFit, defaultFit, freshFitItem, FIT_PRESETS, packReport } from '../src/shared/fit.ts'
import { innerBox } from '../src/shared/cavity.ts'
import { shoulderLoop } from '../src/shared/strapPose.ts'
import { estimateMaterials } from '../src/shared/materials.ts'
import { measureModelVolume, shellVolumeLiters, type TriangleCm } from '../src/shared/meshVolume.ts'

function boxTriangles(size: number): TriangleCm[] {
  const h = size / 2
  const corners: [number, number, number][] = [
    [-h, -h, -h],
    [h, -h, -h],
    [h, h, -h],
    [-h, h, -h],
    [-h, -h, h],
    [h, -h, h],
    [h, h, h],
    [-h, h, h],
  ]
  const quads = [
    [1, 2, 6, 5],
    [4, 7, 3, 0],
    [3, 7, 6, 2],
    [4, 0, 1, 5],
    [5, 6, 7, 4],
    [0, 3, 2, 1],
  ]
  const triangles: TriangleCm[] = []
  for (const quad of quads) {
    const [a, b, c, d] = quad.map((index) => corners[index])
    triangles.push(outward(a, b, c), outward(a, c, d))
  }
  return triangles
}

function outward(
  a: [number, number, number] | undefined,
  b: [number, number, number] | undefined,
  c: [number, number, number] | undefined,
): TriangleCm {
  if (!a || !b || !c) return { ax: 0, ay: 0, az: 0, bx: 0, by: 0, bz: 0, cx: 0, cy: 0, cz: 0 }
  const ab = [b[0] - a[0], b[1] - a[1], b[2] - a[2]]
  const ac = [c[0] - a[0], c[1] - a[1], c[2] - a[2]]
  const nx = ab[1] * ac[2] - ab[2] * ac[1]
  const ny = ab[2] * ac[0] - ab[0] * ac[2]
  const nz = ab[0] * ac[1] - ab[1] * ac[0]
  const mx = (a[0] + b[0] + c[0]) / 3
  const my = (a[1] + b[1] + c[1]) / 3
  const mz = (a[2] + b[2] + c[2]) / 3
  const flip = nx * mx + ny * my + nz * mz < 0
  const p = flip ? c : b
  const q = flip ? b : c
  return { ax: a[0], ay: a[1], az: a[2], bx: p[0], by: p[1], bz: p[2], cx: q[0], cy: q[1], cz: q[2] }
}

function endWidths(contour: PointCm[]): { top: number; bottom: number; mid: number } {
  const minY = Math.min(...contour.map((point) => point.yCm))
  const maxY = Math.max(...contour.map((point) => point.yCm))
  const widthAt = (yCm: number) => {
    const xs = contour.filter((point) => Math.abs(point.yCm - yCm) < 0.02).map((point) => point.xCm)
    return { width: Math.max(...xs) - Math.min(...xs), mid: (Math.max(...xs) + Math.min(...xs)) / 2 }
  }
  return { top: widthAt(maxY).width, bottom: widthAt(minY).width, mid: widthAt(minY).mid }
}

function midlineAt(contour: PointCm[], yCm: number): number {
  const xs = contour.filter((point) => Math.abs(point.yCm - yCm) < 0.02).map((point) => point.xCm)
  return (Math.max(...xs) + Math.min(...xs)) / 2
}

describe('project file', () => {
  it('keeps a project through save and load', () => {
    const project = createDefaultProject()
    project.product = resizeProduct(project.product, { widthCm: 32.5, heightCm: 40, depthCm: 12.5 })

    const loaded = parseProjectJson(serializeProject(project))

    assert.deepEqual(loaded, project)
  })

  it('migrates a version 1 file without changing numbers', () => {
    const loaded = migrateProject({
      schemaVersion: 1,
      product: { category: 'backpack', widthCm: 28, heightCm: 50, depthCm: 16 },
      note: 'extra fields are ignored',
    })

    assert.equal(loaded.schemaVersion, SCHEMA_VERSION)
    assert.deepEqual(loaded.references, { photo: null, silhouette: null })
    assert.deepEqual(loaded.product.elements, [])
    assert.equal(loaded.product.category, 'backpack')
    assert.equal(loaded.product.widthCm, 28)
    assert.equal(loaded.product.heightCm, 50)
    assert.equal(loaded.product.depthCm, 16)
    assert.deepEqual(loaded.product.panels, buildPanels('backpack', 28, 50, 16))
    assert.equal(serializeProject(loaded).includes('note'), false)
  })

  it('keeps a hand-edited contour when a current file is opened', () => {
    const project = createDefaultProject()
    project.product.panels[0].contourCm = [
      { xCm: 0, yCm: 0 },
      { xCm: 12, yCm: 1 },
      { xCm: 11, yCm: 20 },
    ]

    const loaded = parseProjectJson(serializeProject(project))

    assert.deepEqual(loaded.product.panels[0].contourCm, project.product.panels[0].contourCm)
    assert.equal(loaded.product.widthCm, 30)
  })

  it('migrates a version 2 file without rewriting its contour', () => {
    const contour = [
      { xCm: 1, yCm: 2 },
      { xCm: 6, yCm: 2 },
      { xCm: 6, yCm: 20 },
      { xCm: 1, yCm: 20 },
    ]
    const loaded = migrateProject({
      schemaVersion: 2,
      product: {
        category: 'bag',
        widthCm: 36,
        heightCm: 30,
        depthCm: 14,
        panels: [
          {
            id: 'front',
            kind: 'front',
            name: 'Front',
            contourCm: [
              { xCm: 0, yCm: 0 },
              { xCm: 36, yCm: 0 },
              { xCm: 36, yCm: 30 },
              { xCm: 0, yCm: 30 },
            ],
            material: 'polyester',
            thicknessCm: 0.1,
            seamAllowanceCm: 1,
          },
          {
            id: 'strap-old',
            kind: 'strap',
            name: 'Old strap',
            contourCm: contour,
            material: 'polyester',
            thicknessCm: 0.1,
            seamAllowanceCm: 1,
          },
        ],
      },
    })

    const strap = loaded.product.panels[1]
    assert.equal(loaded.schemaVersion, SCHEMA_VERSION)
    assert.deepEqual(loaded.references, { photo: null, silhouette: null })
    assert.deepEqual(loaded.product.elements, [])
    assert.deepEqual(strap.contourCm, contour)
    assert.equal(loaded.product.panels[0].shape, undefined)
    assert.deepEqual(strap.shape, {
      lengthCm: 18,
      widthTopCm: 5,
      widthBottomCm: 5,
      curvature: 0,
      paddingCm: 0.4,
    })
    assert.equal(loaded.product.widthCm, 36)
  })

  it('rejects a file with no version', () => {
    assert.throws(
      () => migrateProject({ product: { category: 'backpack', widthCm: 1, heightCm: 1, depthCm: 1 } }),
      ProjectFileError,
    )
  })

  it('rejects a file from a newer app', () => {
    assert.throws(
      () =>
        migrateProject({
          schemaVersion: 99,
          product: { category: 'backpack', widthCm: 30, heightCm: 45, depthCm: 18 },
        }),
      /newer version/,
    )
  })

  it('rejects invalid JSON and bad dimensions', () => {
    assert.throws(() => parseProjectJson('{'), /not valid JSON/)
    assert.throws(
      () =>
        parseProjectJson(
          JSON.stringify({
            schemaVersion: 1,
            product: { category: 'backpack', widthCm: 0, heightCm: 45, depthCm: 18 },
          }),
        ),
      /Width/,
    )
  })

  it('loads sizes outside the drag limits without changing them', () => {
    const loaded = parseProjectJson(
      JSON.stringify({
        schemaVersion: 1,
        product: { category: 'backpack', widthCm: 100, heightCm: 4, depthCm: 0.5 },
      }),
    )

    assert.equal(loaded.product.widthCm, 100)
    assert.equal(loaded.product.heightCm, 4)
    assert.equal(loaded.product.depthCm, 0.5)
    assert.deepEqual(loaded.product.panels, buildPanels('backpack', 100, 4, 0.5))
    assert.deepEqual(parseProjectJson(serializeProject(loaded)).product, loaded.product)
  })

  it('builds the three category templates', () => {
    const backpack = createTemplate('backpack')
    assert.deepEqual([backpack.widthCm, backpack.heightCm, backpack.depthCm], [30, 45, 18])
    assert.deepEqual(
      backpack.panels.map((item) => item.kind),
      ['front', 'back', 'side', 'side', 'bottom', 'top', 'flap', 'strap', 'strap', 'handle'],
    )
    assert.equal(backpack.panels[0].material, 'nylon')
    assert.equal(backpack.panels[0].thicknessCm, 0.1)
    assert.equal(backpack.panels[0].seamAllowanceCm, 1)
    assert.equal(backpack.panels.some((item) => item.id === 'strap-sternum'), false)

    const left = backpack.panels.find((item) => item.id === 'strap-left')
    assert.ok(left?.shape)
    assert.equal(left.shape.curvature > 0, true)
    assert.equal(left.shape.widthTopCm > left.shape.widthBottomCm, true)
    assert.equal(left.contourCm.length > 4, true)
    const ends = endWidths(left.contourCm)
    assert.ok(ends.top > ends.bottom)
    assert.ok(Math.abs(midlineAt(left.contourCm, left.shape.lengthCm * 0.25) - ends.mid) > 0.5)

    const handle = backpack.panels.find((item) => item.id === 'handle')
    assert.ok(handle)
    assert.equal(handle.contourCm.length > 8, true)
    const handleSize = contourSizeCm(handle.contourCm)
    assert.equal(
      handle.contourCm.some(
        (point) =>
          point.xCm > 0.3 &&
          point.yCm > 0.3 &&
          point.xCm < handleSize.widthCm - 0.3 &&
          point.yCm < handleSize.heightCm - 0.3,
      ),
      true,
    )

    const bag = createTemplate('bag')
    assert.deepEqual([bag.widthCm, bag.heightCm, bag.depthCm], [36, 30, 14])
    assert.deepEqual(
      bag.panels.map((item) => item.kind),
      ['front', 'back', 'side', 'side', 'bottom', 'strap', 'handle', 'handle'],
    )
    assert.equal(bag.panels[0].material, 'polyester')
    assert.equal(bag.panels.some((item) => item.kind === 'flap' || item.kind === 'top'), false)
    const shoulder = bag.panels.find((item) => item.id === 'strap-shoulder')
    assert.ok(shoulder?.shape)
    assert.equal(shoulder.shape.widthTopCm, shoulder.shape.widthBottomCm)
    assert.equal(shoulder.shape.curvature, 0)
    assert.equal(bag.panels.filter((item) => item.kind === 'strap').length, 1)

    const kit = createTemplate('toiletry-kit')
    assert.deepEqual([kit.widthCm, kit.heightCm, kit.depthCm], [22, 12, 8])
    assert.deepEqual(
      kit.panels.map((item) => item.kind),
      ['front', 'back', 'side', 'side', 'bottom', 'top', 'flap', 'handle'],
    )
    assert.equal(
      kit.panels.some((item) => item.kind === 'strap'),
      false,
    )
    assert.equal(kit.panels.filter((item) => item.kind === 'handle').length, 1)
  })

  it('adds and removes the sternum strap without touching the box', () => {
    const backpack = createTemplate('backpack')
    const withSternum = setSternumStrap(backpack, true)
    assert.equal(withSternum.panels.some((item) => item.id === 'strap-sternum'), true)
    assert.equal(withSternum.widthCm, 30)
    const removed = setSternumStrap(withSternum, false)
    assert.equal(removed.panels.some((item) => item.id === 'strap-sternum'), false)
    assert.equal(setSternumStrap(createTemplate('bag'), true).panels.some((item) => item.kind === 'strap' && item.id === 'strap-sternum'), false)
    const sternum = withSternum.panels.find((item) => item.id === 'strap-sternum')
    assert.ok(sternum?.mountHeightCm && sternum.mountHeightCm > 2)
    const resized = resizeProduct(withSternum, { widthCm: 34 })
    assert.equal(resized.panels.find((item) => item.id === 'strap-sternum')?.mountHeightCm, sternum?.mountHeightCm)
    const reloaded = parseProjectJson(JSON.stringify({ schemaVersion: 6, product: withSternum }))
    assert.equal(reloaded.product.panels.find((item) => item.id === 'strap-sternum')?.mountHeightCm, sternum?.mountHeightCm)
  })

  it('rebuilds a strap contour when its shape changes', () => {
    const product = updatePanelShape(createTemplate('backpack'), 'strap-left', { lengthCm: 50, paddingCm: 1.2 })
    const strap = product.panels.find((item) => item.id === 'strap-left')
    assert.equal(strap?.shape?.lengthCm, 50)
    assert.equal(strap?.shape?.paddingCm, 1.2)
    assert.equal(contourSizeCm(strap?.contourCm ?? []).heightCm, 50)
    const again = parseProjectJson(JSON.stringify({ schemaVersion: 3, product }))
    assert.equal(again.product.panels.find((item) => item.id === 'strap-left')?.shape?.paddingCm, 1.2)
  })

  it('rejects a version 2 file with no panels or a repeated panel', () => {
    assert.throws(
      () =>
        migrateProject({
          schemaVersion: 2,
          product: { category: 'bag', widthCm: 36, heightCm: 30, depthCm: 14, panels: [] },
        }),
      /no panels/,
    )

    const project = createDefaultProject()
    const copy = structuredClone(project)
    copy.product.panels.push({ ...copy.product.panels[0] })
    assert.throws(() => migrateProject(copy), /listed twice/)
  })

  it('computes volume in liters', () => {
    assert.ok(Math.abs(volumeLiters(30, 45, 18) - 24.3) < 0.001)
  })

  it('migrates a version 3 file and keeps an added element', () => {
    const product = createTemplate('backpack')
    const added = addElement(product, { kind: 'patch-pocket', panelId: 'front', xCm: 15, yCm: 20 })
    assert.equal(added.ok, true)
    if (!added.ok) return
    const loaded = parseProjectJson(JSON.stringify({ schemaVersion: 3, product: added.product }))
    assert.equal(loaded.schemaVersion, SCHEMA_VERSION)
    assert.equal(loaded.product.elements.length, 1)
    assert.equal(loaded.product.elements[0].attachment, 'stitched')
    assert.equal(loaded.product.elements[0].kind, 'patch-pocket')
    assert.deepEqual(parseProjectJson(serializeProject(loaded)).product.elements, loaded.product.elements)
  })

  it('refuses a second element on the same spot and drops one that no longer fits', () => {
    const product = createTemplate('backpack')
    const first = addElement(product, { kind: 'patch-pocket', panelId: 'front', xCm: 10, yCm: 10 })
    assert.equal(first.ok, true)
    if (!first.ok) return
    const second = addElement(first.product, { kind: 'organizer', panelId: 'front', xCm: 12, yCm: 12 })
    assert.equal(second.ok, false)

    const bag = createTemplate('bag')
    bag.elements = [
      {
        id: 'element-1',
        kind: 'patch-pocket',
        name: 'Patch pocket',
        panelId: 'top',
        attachment: 'stitched',
        closure: 'open',
        placement: 'outside',
        xCm: 0,
        yCm: 0,
        widthCm: 4,
        heightCm: 4,
        depthCm: 2.5,
        rotationDeg: 0,
        locked: false,
      },
    ]
    assert.equal(resizeProduct(bag, { widthCm: 36 }).elements.length, 0)
  })

  it('undoes and redoes a project edit', () => {
    const start = historyFrom(createDefaultProject())
    const added = addElement(start.present.product, { kind: 'carabiner-loop', panelId: 'front', xCm: 8, yCm: 30 })
    assert.equal(added.ok, true)
    if (!added.ok) return
    const edited = historyPush(start, { ...start.present, product: added.product })
    const undone = historyUndo(edited)
    assert.equal(undone.present.product.elements.length, 0)
    const redone = historyRedo(undone)
    assert.equal(redone.present.product.elements[0].attachment, 'carabiner')
    assert.equal(historyUndo(start), start)
  })

  it('fills depth, closure, placement, and lock when an older element opens', () => {
    const loaded = migrateProject({
      schemaVersion: 4,
      product: {
        category: 'backpack',
        widthCm: 30,
        heightCm: 45,
        depthCm: 18,
        panels: buildPanels('backpack', 30, 45, 18),
        elements: [
          {
            id: 'element-1',
            kind: 'zippered-pocket',
            name: 'Zippered pocket',
            panelId: 'front',
            attachment: 'zipper',
            xCm: 4,
            yCm: 8,
            widthCm: 12,
            heightCm: 14,
          },
          {
            id: 'element-2',
            kind: 'hidden-pocket',
            name: 'Hidden pocket',
            panelId: 'back',
            attachment: 'velcro',
            xCm: 4,
            yCm: 8,
            widthCm: 10,
            heightCm: 12,
          },
          {
            id: 'element-3',
            kind: 'cable-elastics',
            name: 'Cable elastics',
            panelId: 'side-left',
            attachment: 'stitched',
            xCm: 1,
            yCm: 4,
            widthCm: 8,
            heightCm: 3,
          },
          {
            id: 'element-4',
            kind: 'key-tab',
            name: 'Key tab',
            panelId: 'side-right',
            attachment: 'snap',
            xCm: 2,
            yCm: 6,
            widthCm: 2,
            heightCm: 4,
          },
        ],
      },
    })

    assert.equal(loaded.schemaVersion, SCHEMA_VERSION)
    const [zip, hidden, elastic, key] = loaded.product.elements
    assert.equal(zip.closure, 'zipper')
    assert.equal(zip.placement, 'outside')
    assert.equal(zip.depthCm, 2.5)
    assert.equal(zip.rotationDeg, 0)
    assert.equal(zip.locked, false)
    assert.equal(hidden.closure, 'hidden-zipper')
    assert.equal(hidden.placement, 'inside')
    assert.equal(elastic.closure, 'elastic')
    assert.equal(elastic.placement, 'inside')
    assert.equal(key.closure, 'snap')
    assert.equal(key.depthCm, 0.8)
    assert.deepEqual(parseProjectJson(serializeProject(loaded)).product.elements, loaded.product.elements)
  })

  it('keeps a lock, refuses a move, and copies onto a free spot', () => {
    const product = createTemplate('backpack')
    const added = addElement(product, { kind: 'patch-pocket', panelId: 'front', xCm: 10, yCm: 12 })
    assert.equal(added.ok, true)
    if (!added.ok) return
    const id = added.product.elements[0].id
    const locked = setElementLocked(added.product, id, true)
    const moved = updateElement(locked, id, { xCm: 1, yCm: 1 })
    assert.equal(moved.ok, false)
    assert.equal(locked.elements[0].xCm, added.product.elements[0].xCm)
    const copied = duplicateElement(locked, id)
    assert.equal(copied.ok, true)
    if (!copied.ok) return
    assert.equal(copied.product.elements.length, 2)
    assert.equal(copied.product.elements[1].locked, false)
    assert.equal(copied.product.elements[1].closure, 'open')
    assert.notEqual(copied.product.elements[1].xCm, copied.product.elements[0].xCm)
  })

  it('rejects a rotated item that crosses another item', () => {
    const product = createTemplate('backpack')
    const first = addElement(product, { kind: 'zipper', panelId: 'front', xCm: 15, yCm: 10 })
    assert.equal(first.ok, true)
    if (!first.ok) return
    const second = addElement(first.product, { kind: 'zipper', panelId: 'front', xCm: 15, yCm: 14 })
    assert.equal(second.ok, true)
    if (!second.ok) return
    const turned = updateElement(second.product, second.product.elements[1].id, { rotationDeg: 90 })
    assert.equal(turned.ok, false)
    const saved = updateElement(second.product, second.product.elements[1].id, { rotationDeg: 12, depthCm: 4.24 })
    assert.equal(saved.ok, true)
    if (!saved.ok) return
    assert.equal(saved.product.elements[1].rotationDeg, 10)
    assert.equal(saved.product.elements[1].depthCm, 4.2)
    const loaded = parseProjectJson(JSON.stringify({ schemaVersion: 5, product: saved.product }))
    assert.equal(loaded.product.elements[1].rotationDeg, 10)
    assert.equal(loaded.product.elements[1].depthCm, 4.2)
  })

  it('refuses to clip a 16-inch laptop sleeve onto a small back', () => {
    const small = addElement(createTemplate('backpack'), { kind: 'laptop-sleeve', panelId: 'front', xCm: 10, yCm: 10 })
    assert.equal(small.ok, false)
    const wide = resizeProduct(createTemplate('backpack'), { widthCm: 40 })
    const added = addElement(wide, { kind: 'laptop-sleeve', panelId: 'front', xCm: 10, yCm: 10 })
    assert.equal(added.ok, true)
    if (!added.ok) return
    assert.equal(added.product.elements[0].panelId, 'back')
    assert.equal(added.product.elements[0].placement, 'inside')
    assert.equal(added.product.elements[0].widthCm, 36)
    assert.equal(added.product.elements[0].heightCm, 25)
    assert.equal(added.product.elements[0].depthCm, 2.5)
  })

  it('builds a thick centerline for a strap and a handle', () => {
    const backpack = createTemplate('backpack')
    const strap = backpack.panels.find((item) => item.id === 'strap-left')
    const handle = backpack.panels.find((item) => item.id === 'handle')
    assert.ok(strap && handle)
    const strapPath = hardwareStations(strap)
    const handlePath = hardwareStations(handle)
    assert.ok(strapPath && handlePath)
    assert.ok(strapPath.length > 4)
    assert.ok(handlePath.length > 4)
    assert.ok(strapPath[strapPath.length - 1].widthCm > strapPath[0].widthCm)
    assert.ok(strapPath.every((station) => station.thicknessCm > 0 && station.widthCm > 0))
    assert.equal(hardwareStations(backpack.panels[0]), null)
  })

  it('keeps a photo and a silhouette through save and load', () => {
    const start = createDefaultProject()
    const withPicture = withPhoto(start, makePhotoReference('C:\\photos\\side.jpg', start.product.heightCm))
    const traced = withSilhouette(withPicture, makeSilhouetteReference('C:\\models\\pack.glb', 'glb'))
    const edited = updateSilhouette(updatePhoto(traced, { widthCm: 40.24, opacity: 0.5 }), { scale: 1.25, opacity: 0.4 })
    const loaded = parseProjectJson(serializeProject(edited))
    assert.equal(loaded.schemaVersion, SCHEMA_VERSION)
    assert.equal(loaded.references.photo?.name, 'side.jpg')
    assert.equal(loaded.references.photo?.widthCm, 40.2)
    assert.equal(loaded.references.photo?.opacity, 0.5)
    assert.equal(loaded.references.photo?.yCm, 0)
    assert.equal(loaded.references.photo?.rotationDeg, 0)
    assert.ok((loaded.references.photo?.zCm ?? 0) < 0)
    assert.equal(loaded.references.silhouette?.format, 'glb')
    assert.equal(loaded.references.silhouette?.scale, 1.25)
    assert.deepEqual(loaded.product.panels, start.product.panels)
    const resized = { ...loaded, product: resizeProduct(loaded.product, { widthCm: 33 }) }
    assert.equal(resized.references.photo?.path, loaded.references.photo?.path)
    assert.equal(resized.product.widthCm, 33)
  })

  it('drops tracing files when an older project opens and refuses bad numbers', () => {
    const older = migrateProject({
      schemaVersion: 5,
      product: createTemplate('bag'),
      references: { photo: { path: 'C:\\secret.jpg', name: 'secret.jpg', widthCm: 40, opacity: 0.5 } },
    })
    assert.equal(older.references.photo, null)
    assert.equal(older.references.silhouette, null)
    const posed = migrateProject({
      schemaVersion: 6,
      product: createTemplate('backpack'),
      references: {
        photo: { path: 'C:\\photos\\side.jpg', name: 'side.jpg', widthCm: 40, opacity: 0.5 },
        silhouette: null,
      },
    })
    assert.equal(posed.schemaVersion, SCHEMA_VERSION)
    assert.equal(posed.references.photo?.rotationDeg, 0)
    assert.ok((posed.references.photo?.xCm ?? 0) < 0)
    assert.equal(older.product.category, 'bag')
    const saved = withPhoto(createDefaultProject(), makePhotoReference('C:\\photos\\side.jpg', 45))
    const badOpacity = JSON.parse(serializeProject(saved)) as { references: { photo: { opacity: number } } }
    badOpacity.references.photo.opacity = 0
    assert.throws(() => migrateProject(badOpacity), /Photo opacity/)
    const badScale = JSON.parse(serializeProject(withSilhouette(saved, makeSilhouetteReference('C:\\models\\pack.obj', 'obj')))) as {
      references: { silhouette: { scale: number; format: string } }
    }
    badScale.references.silhouette.scale = 9
    assert.throws(() => migrateProject(badScale), /Model scale/)
    badScale.references.silhouette.scale = 1
    badScale.references.silhouette.format = 'fbx'
    assert.throws(() => migrateProject(badScale), /cannot be used as a model/)
  })

  it('keeps an imported model as a path and can switch it to the product', () => {
    const start = withSilhouette(createDefaultProject(), makeSilhouetteReference('C:\\models\\pack.glb', 'glb'))
    assert.equal(start.references.silhouette?.role, 'trace')
    assert.deepEqual(start.references.silhouette?.parts, [])
    const used = updateSilhouette(start, { role: 'product' })
    const loaded = parseProjectJson(serializeProject(used))
    assert.equal(loaded.references.silhouette?.role, 'product')
    assert.equal(loaded.references.silhouette?.path, 'C:\\models\\pack.glb')
    const older = migrateProject({
      schemaVersion: 7,
      product: createTemplate('bag'),
      references: {
        photo: null,
        silhouette: {
          path: 'C:\\models\\pack.obj',
          name: 'pack.obj',
          format: 'obj',
          scale: 1,
          opacity: 0.35,
        },
      },
    })
    assert.equal(older.references.silhouette?.role, 'trace')
    assert.equal(older.references.silhouette?.backSide, 'back')
    assert.equal(older.references.silhouette?.boxBefore, null)
    assert.deepEqual(older.references.silhouette?.parts, [])
    const pocket = addElement(createTemplate('backpack'), { kind: 'patch-pocket', panelId: 'front', xCm: 4, yCm: 4 })
    assert.equal(pocket.ok, true)
    if (!pocket.ok) return
    const id = pocket.product.elements[0].id
    const placed = setElementSurface(pocket.product, id, { partId: 'Body#1', u: 0.1, v: 0.2, w: 0.3, nx: 0, ny: 0, nz: 1 })
    const saved = parseProjectJson(
      JSON.stringify({ schemaVersion: SCHEMA_VERSION, product: placed, references: { photo: null, silhouette: null }, fit: defaultFit() }),
    )
    assert.equal(saved.product.elements[0].surface?.partId, 'Body#1')
    assert.equal(saved.product.elements[0].panelId, 'front')
  })

  it('measures a closed box from its surface and an open sheet from the outer box', () => {
    const box = boxTriangles(10)
    assert.ok(Math.abs(shellVolumeLiters(box) - 1) < 0.02)
    const closed = measureModelVolume(box, 10, 10, 10)
    assert.equal(closed.method, 'shell')
    const sheet: TriangleCm[] = [
      { ax: 0, ay: 0, az: 0, bx: 10, by: 0, bz: 0, cx: 0, cy: 10, cz: 0 },
    ]
    const open = measureModelVolume(sheet, 10, 10, 10)
    assert.equal(open.method, 'box')
    assert.equal(open.liters, 1)
  })

  it('opens an older file with an empty fit list and checks a laptop', () => {
    const loaded = migrateProject({
      schemaVersion: 8,
      product: createTemplate('backpack'),
      references: { photo: null, silhouette: null },
    })
    assert.equal(loaded.schemaVersion, SCHEMA_VERSION)
    assert.deepEqual(loaded.fit.items, [])
    const space = { name: 'the whole product', lengthCm: 30, widthCm: 18, heightCm: 45 }
    const laptop = checkFit({ lengthCm: 36, widthCm: 25, heightCm: 2, weightKg: 1.8 }, space, loaded.fit, 0)
    assert.equal(laptop.verdict, 'Fits freely')
    const huge = checkFit({ lengthCm: 90, widthCm: 90, heightCm: 90, weightKg: 1 }, space, loaded.fit, 0)
    assert.equal(huge.verdict, 'Does not fit')
    assert.match(huge.note, /too long/)
    const oldFit = migrateProject({
      schemaVersion: 9,
      product: createTemplate('backpack'),
      references: { photo: null, silhouette: null },
      fit: {
        freeRatio: 0.85,
        tightRatio: 1,
        zipRatio: 1.08,
        maxWeightKg: 12,
        items: [{ id: 'fit-old', name: 'Book', lengthCm: 20, widthCm: 15, heightCm: 2, weightKg: 0.4, space: 'product' }],
      },
    })
    assert.equal(oldFit.fit.items[0]?.shape, 'box')
    assert.equal(oldFit.fit.items[0]?.placed, false)
    const dropped = addFitItem(createDefaultProject(), freshFitItem(FIT_PRESETS[0], 'fit-laptop'))
    const report = packReport(dropped.fit.items, innerBox(30, 45, 18), dropped.fit)
    assert.match(report.items[0]?.report.note ?? '', /turn it/)
    const loop = shoulderLoop({
      which: 'left',
      back: 'back',
      widthCm: 30,
      heightCm: 45,
      depthCm: 18,
      lengthCm: 70,
      widthTopCm: 6,
      widthBottomCm: 3.5,
      curvature: 0.65,
      paddingCm: 0.8,
    })
    const top = loop.points[0]
    const mid = loop.points[Math.floor(loop.points.length / 2)]
    const bottom = loop.points[loop.points.length - 1]
    assert.ok(top && mid && bottom)
    assert.ok(top.y > bottom.y)
    assert.ok(mid.z < top.z)
    assert.ok(loop.widths[0] > (loop.widths[loop.widths.length - 1] ?? 0))
    const used = adoptModel(withSilhouette(createDefaultProject(), makeSilhouetteReference('C:\\models\\pack.glb', 'glb')))
    assert.equal(used.references.silhouette?.boxBefore?.widthCm, 30)
    const restored = backToBox({ ...used, product: resizeProduct(used.product, { widthCm: 40 }) })
    assert.equal(restored.product.widthCm, 30)
    assert.equal(restored.references.silhouette?.role, 'trace')
    const heavy = checkFit({ lengthCm: 10, widthCm: 10, heightCm: 10, weightKg: 20 }, space, loaded.fit, 0)
    assert.equal(heavy.verdict, 'Overloaded')
    const estimate = estimateMaterials(loaded.product.panels, [])
    assert.ok(estimate.weightKg > 0)
    assert.ok(estimate.lines.some((line) => line.id === 'nylon'))
  })

  it('reads only glTF files that sit in the same folder', () => {
    const listed = gltfSiblingNames(
      JSON.stringify({
        buffers: [{ uri: 'pack.bin' }, { uri: 'data:application/octet-stream,AA==' }],
        images: [{ uri: 'cloth.png' }, {}],
      }),
    )
    assert.equal(listed.ok, true)
    if (!listed.ok) return
    assert.deepEqual(listed.names, ['pack.bin', 'cloth.png'])
    assert.equal(gltfSiblingNames(JSON.stringify({ buffers: [{ uri: '../secret.bin' }] })).ok, false)
    assert.equal(gltfSiblingNames(JSON.stringify({ buffers: [{ uri: 'https://example.com/a.bin' }] })).ok, false)
    assert.equal(gltfSiblingNames(JSON.stringify({ images: [{ uri: 'C:/models/a.png' }] })).ok, false)
    assert.equal(gltfSiblingNames(JSON.stringify({ buffers: [{ uri: '%2e%2e%2fsecret.bin' }] })).ok, false)
    assert.equal(gltfSiblingNames('{').ok, false)
  })
})
