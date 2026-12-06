import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import {
  buildPanels,
  createDefaultProject,
  createTemplate,
  migrateProject,
  parseProjectJson,
  ProjectFileError,
  resizeProduct,
  serializeProject,
  volumeLiters,
} from '../src/shared/project.ts'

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

    assert.equal(loaded.schemaVersion, 2)
    assert.equal(loaded.product.category, 'backpack')
    assert.equal(loaded.product.widthCm, 28)
    assert.equal(loaded.product.heightCm, 50)
    assert.equal(loaded.product.depthCm, 16)
    assert.deepEqual(loaded.product.panels, buildPanels('backpack', 28, 50, 16))
    assert.equal(serializeProject(loaded).includes('note'), false)
  })

  it('keeps a hand-edited contour when a version 2 file is opened', () => {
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

    const bag = createTemplate('bag')
    assert.deepEqual([bag.widthCm, bag.heightCm, bag.depthCm], [36, 30, 14])
    assert.deepEqual(
      bag.panels.map((item) => item.kind),
      ['front', 'back', 'side', 'side', 'bottom', 'handle', 'handle'],
    )
    assert.equal(bag.panels[0].material, 'polyester')
    assert.equal(
      bag.panels.some((item) => item.kind === 'flap' || item.kind === 'strap' || item.kind === 'top'),
      false,
    )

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
})
