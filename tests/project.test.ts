import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import { historyFrom, historyPush, historyRedo, historyUndo } from '../src/shared/history.ts'
import {
  addElement,
  buildPanels,
  contourSizeCm,
  createDefaultProject,
  createTemplate,
  migrateProject,
  parseProjectJson,
  ProjectFileError,
  resizeProduct,
  serializeProject,
  setSternumStrap,
  updatePanelShape,
  volumeLiters,
  type PointCm,
} from '../src/shared/project.ts'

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

    assert.equal(loaded.schemaVersion, 4)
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
    assert.equal(loaded.schemaVersion, 4)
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
    assert.equal(loaded.schemaVersion, 4)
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
        xCm: 0,
        yCm: 0,
        widthCm: 4,
        heightCm: 4,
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
})
