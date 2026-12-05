import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import {
  createDefaultProject,
  migrateProject,
  parseProjectJson,
  ProjectFileError,
  serializeProject,
  volumeLiters,
} from '../src/shared/project.ts'

describe('project file', () => {
  it('keeps dimensions through save and load', () => {
    const project = createDefaultProject()
    project.product.widthCm = 32.5
    project.product.heightCm = 40
    project.product.depthCm = 12.5

    const loaded = parseProjectJson(serializeProject(project))

    assert.deepEqual(loaded, {
      schemaVersion: 1,
      product: {
        category: 'backpack',
        widthCm: 32.5,
        heightCm: 40,
        depthCm: 12.5,
      },
    })
  })

  it('migrates a version 1 file without changing numbers', () => {
    const loaded = migrateProject({
      schemaVersion: 1,
      product: { category: 'backpack', widthCm: 28, heightCm: 50, depthCm: 16 },
      note: 'extra fields are ignored',
    })

    assert.deepEqual(loaded.product, {
      category: 'backpack',
      widthCm: 28,
      heightCm: 50,
      depthCm: 16,
    })
    assert.equal(serializeProject(loaded).includes('note'), false)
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

    assert.deepEqual(loaded.product, { category: 'backpack', widthCm: 100, heightCm: 4, depthCm: 0.5 })
    assert.deepEqual(parseProjectJson(serializeProject(loaded)).product, loaded.product)
  })

  it('computes volume in liters', () => {
    assert.ok(Math.abs(volumeLiters(30, 45, 18) - 24.3) < 0.001)
  })
})
