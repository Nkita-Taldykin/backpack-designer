import { useCallback, useEffect, useRef, useState } from 'react'
import type { ReferenceFile } from '../../shared/desktop'
import { historyFrom, historyPush, historyRedo, historyUndo, type HistoryState } from '../../shared/history'
import {
  ATTACHMENT_LABELS,
  ATTACHMENTS,
  CLOSURE_LABELS,
  CLOSURES,
  ELEMENT_KINDS,
  ELEMENT_LABELS,
  addElement,
  addFitItem,
  contourSizeCm,
  createDefaultProject,
  createTemplate,
  duplicateElement,
  makePhotoReference,
  makeSilhouetteReference,
  parseProjectJson,
  placementForKind,
  ProjectFileError,
  removeElement,
  removeFitItem,
  resizeProduct,
  serializeProject,
  setElementAttachment,
  setElementClosure,
  setElementLocked,
  setElementSurface,
  setPanelMaterial,
  setSternumStrap,
  updateElement,
  updateFit,
  updateHardware,
  updateModelPart,
  updatePanelShape,
  updatePhoto,
  updateSilhouette,
  volumeLiters,
  withPhoto,
  withSilhouette,
  type Attachment,
  type Closure,
  type ElementKind,
  type ElementPatch,
  type HardwarePatch,
  type MeshPartEdit,
  type Panel,
  type PanelShape,
  type PhotoPatch,
  type ProductCategory,
  type ProductElement,
  type ProjectFile,
} from '../../shared/project'
import { checkFit, FIT_PRESETS, type FitSpace } from '../../shared/fit'
import { estimateMaterials, MATERIALS } from '../../shared/materials'
import type { VolumeReport } from '../../shared/meshVolume'
import { BackpackScene } from './scene/BackpackScene'
import type { ModelPartInfo, PhotoView, SilhouetteView, SurfacePick } from './scene/references'
import { applyTheme, readStoredTheme, storeTheme, type ThemeChoice } from './theme'

function cloneReference(file: ReferenceFile): ReferenceFile {
  return {
    filePath: file.filePath,
    name: file.name,
    bytes: new Uint8Array(file.bytes),
    resources: file.resources.map((item) => ({ name: item.name, bytes: new Uint8Array(item.bytes) })),
  }
}

function fileName(filePath: string): string {
  return filePath.split(/[/\\]/).pop() || filePath
}

function panelIdForNormal(
  product: ProjectFile['product'],
  nx: number,
  ny: number,
  nz: number,
): string {
  const ax = Math.abs(nx)
  const ay = Math.abs(ny)
  const az = Math.abs(nz)
  let panelId = 'front'
  if (ay >= ax && ay >= az) panelId = ny >= 0 ? 'top' : 'bottom'
  else if (ax >= az) panelId = nx >= 0 ? 'side-right' : 'side-left'
  else panelId = nz >= 0 ? 'front' : 'back'
  if (product.panels.some((panel) => panel.id === panelId)) return panelId
  return product.panels.find((panel) => panel.kind === 'front')?.id ?? product.panels[0]?.id ?? 'front'
}

function fitSpace(project: ProjectFile, spaceId: string): FitSpace | null {
  if (spaceId === 'product') {
    return {
      name: 'the whole product',
      lengthCm: project.product.widthCm,
      widthCm: project.product.depthCm,
      heightCm: project.product.heightCm,
    }
  }
  const element = project.product.elements.find((item) => item.id === spaceId)
  if (!element) return null
  return { name: element.name, lengthCm: element.widthCm, widthCm: element.heightCm, heightCm: element.depthCm }
}

function MaterialSummary({ project }: { project: ProjectFile }) {
  const estimate = estimateMaterials(project.product.panels, project.product.elements)
  const note = estimate.lines.reduce((best, line) => (line.cost > best.cost ? line : best), estimate.lines[0])
  return (
    <div className="panel-list">
      <p>
        About {estimate.weightKg.toFixed(2)} kg. Material cost about {estimate.cost.toFixed(0)} at the prices per square meter.
      </p>
      {note ? <p>{note.difficulty}</p> : null}
      <ul>
        {estimate.lines.map((line) => (
          <li key={line.id}>
            {line.name}: {line.areaM2.toFixed(2)} m² · {line.weightKg.toFixed(2)} kg
            {line.cost > 0 ? ` · ${line.cost.toFixed(0)}` : ''}
          </li>
        ))}
      </ul>
    </div>
  )
}

function formatCm(value: number): string {
  return value.toFixed(1)
}

const TEMPLATES: { id: ProductCategory; label: string }[] = [
  { id: 'backpack', label: 'Backpack' },
  { id: 'bag', label: 'Bag' },
  { id: 'toiletry-kit', label: 'Toiletry kit' },
]

const SHAPE_FIELDS: { key: keyof PanelShape; label: string; step: number; min: number; max: number }[] = [
  { key: 'lengthCm', label: 'Length', step: 0.5, min: 2, max: 300 },
  { key: 'widthTopCm', label: 'Top width', step: 0.1, min: 0.4, max: 20 },
  { key: 'widthBottomCm', label: 'Bottom width', step: 0.1, min: 0.4, max: 20 },
  { key: 'curvature', label: 'Curve', step: 0.05, min: 0, max: 1 },
  { key: 'paddingCm', label: 'Padding', step: 0.05, min: 0, max: 4 },
]

function hintFor(
  selected: ProductElement | null,
  hardware: Panel | null,
  preview: boolean,
  insideView: boolean,
): string {
  if (preview) return 'Preview: straps, handles, and a shoe bag swing as you rotate. Switch to Edit to change them.'
  if (hardware?.id === 'strap-sternum') {
    return 'Yellow handles set length and width. Blue sets the curve. The orange handle slides this strap along the shoulder straps.'
  }
  if (hardware) return 'Drag the yellow handles for length and width. The blue handle sets the curve. Numbers are in centimeters.'
  if (insideView && !selected) return 'Inside view. Click a wall to place a compartment, divider, or pocket. Esc leaves the selection.'
  if (!selected) return 'Click a pocket, strap, or handle. Choose an item, then click a face. Drag the colored arrows to resize the product.'
  if (selected.locked) return 'This item is locked. Press L or Unlock before you move, resize, rotate, or delete it.'
  return 'Drag to move. Corners resize. The blue ring rotates. The cone sets depth. Right-click for duplicate, delete, and lock.'
}

export function App() {
  const [history, setHistory] = useState<HistoryState<ProjectFile>>(() => historyFrom(createDefaultProject()))
  const [filePath, setFilePath] = useState<string | null>(null)
  const [themeChoice, setThemeChoice] = useState<ThemeChoice>(() => readStoredTheme())
  const [resolvedTheme, setResolvedTheme] = useState<'light' | 'dark'>('light')
  const [aboutOpen, setAboutOpen] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [referenceWarning, setReferenceWarning] = useState<string | null>(null)
  const [decodeWarning, setDecodeWarning] = useState<string | null>(null)
  const [photoFile, setPhotoFile] = useState<ReferenceFile | null>(null)
  const [modelFile, setModelFile] = useState<ReferenceFile | null>(null)
  const [insideView, setInsideView] = useState(false)
  const [preview, setPreview] = useState(false)
  const [softMotion, setSoftMotion] = useState(true)
  const [fitDraft, setFitDraft] = useState({ name: 'Custom item', lengthCm: 20, widthCm: 10, heightCm: 5, weightKg: 0.3, space: 'product' })
  const [placeKind, setPlaceKind] = useState<ElementKind | null>(null)
  const [selectedId, setSelectedId] = useState<string | null>(null)
  const [modelParts, setModelParts] = useState<ModelPartInfo[]>([])
  const [modelVolume, setModelVolume] = useState<VolumeReport | null>(null)
  const [menu, setMenu] = useState<{ id: string; x: number; y: number } | null>(null)
  const project = history.present
  const projectRef = useRef(project)
  projectRef.current = project
  const editOrigin = useRef<ProjectFile | null>(null)
  const selectedIdRef = useRef(selectedId)
  selectedIdRef.current = selectedId

  const live = useCallback((next: ProjectFile) => {
    projectRef.current = next
    setHistory((current) => ({ ...current, present: next }))
    setError(null)
  }, [])

  const commit = useCallback((next: ProjectFile) => {
    projectRef.current = next
    setHistory((current) => historyPush(current, next))
    setError(null)
  }, [])

  const finishEdit = useCallback(() => {
    const origin = editOrigin.current
    editOrigin.current = null
    if (!origin) return
    const present = projectRef.current
    setHistory((current) => {
      if (current.past[current.past.length - 1] === origin) return { ...current, present }
      if (serializeProject(origin) === serializeProject(present)) return { ...current, present }
      return {
        past: [...current.past, origin].slice(-50),
        present,
        future: [],
      }
    })
  }, [])

  const undo = useCallback(() => {
    setHistory((current) => historyUndo(current))
    setError(null)
  }, [])

  const redo = useCallback(() => {
    setHistory((current) => historyRedo(current))
    setError(null)
  }, [])

  const applyPatch = useCallback(
    (id: string, patch: ElementPatch, mode: 'live' | 'commit') => {
      const result = updateElement(projectRef.current.product, id, patch)
      if (!result.ok) {
        if (mode === 'commit') setError(result.message)
        return false
      }
      const next = { ...projectRef.current, product: result.product }
      if (mode === 'live') live(next)
      else commit(next)
      return true
    },
    [commit, live],
  )

  const duplicateSelected = useCallback(
    (id: string) => {
      const result = duplicateElement(projectRef.current.product, id)
      if (!result.ok) {
        setError(result.message)
        return
      }
      const copy = result.product.elements[result.product.elements.length - 1]
      commit({ ...projectRef.current, product: result.product })
      setSelectedId(copy?.id ?? null)
      setMenu(null)
    },
    [commit],
  )

  const deleteSelected = useCallback(
    (id: string) => {
      const current = projectRef.current.product.elements.find((item) => item.id === id)
      if (!current) return
      if (current.locked) {
        setError('This item is locked.')
        return
      }
      commit({ ...projectRef.current, product: removeElement(projectRef.current.product, id) })
      setSelectedId(null)
      setMenu(null)
    },
    [commit],
  )

  const toggleLock = useCallback(
    (id: string) => {
      const current = projectRef.current.product.elements.find((item) => item.id === id)
      if (!current) return
      commit({ ...projectRef.current, product: setElementLocked(projectRef.current.product, id, !current.locked) })
      setMenu(null)
    },
    [commit],
  )

  useEffect(() => {
    setResolvedTheme(applyTheme(themeChoice))
    if (themeChoice !== 'system') return
    const media = window.matchMedia('(prefers-color-scheme: dark)')
    const onChange = () => setResolvedTheme(applyTheme('system'))
    media.addEventListener('change', onChange)
    return () => media.removeEventListener('change', onChange)
  }, [themeChoice])

  const photoPath = project.references.photo?.path ?? null
  const modelPath = project.references.silhouette?.path ?? null

  useEffect(() => {
    const photo = photoPath ? projectRef.current.references.photo : null
    const model = modelPath ? projectRef.current.references.silhouette : null
    let cancelled = false
    void (async () => {
      if (!window.desktop) return
      const warnings: string[] = []
      let nextPhoto: ReferenceFile | null = null
      let nextModel: ReferenceFile | null = null
      if (photo) {
        const result = await window.desktop.readReference('photo', photo.path)
        if (cancelled) return
        if (result.ok) nextPhoto = cloneReference(result.file)
        else if ('error' in result) warnings.push(result.error)
      }
      if (model) {
        const result = await window.desktop.readReference('silhouette', model.path)
        if (cancelled) return
        if (result.ok) nextModel = cloneReference(result.file)
        else if ('error' in result) warnings.push(result.error)
      }
      if (cancelled) return
      setPhotoFile(nextPhoto)
      setModelFile(nextModel)
      setReferenceWarning(warnings.length > 0 ? warnings.join(' ') : null)
    })()
    return () => {
      cancelled = true
    }
  }, [photoPath, modelPath])

  useEffect(() => {
    const title = filePath ? `Backpack Designer — ${fileName(filePath)}` : 'Backpack Designer'
    document.title = title
    if (!window.desktop) return
    void window.desktop.setTitle(title)
  }, [filePath])

  const chooseTheme = useCallback((choice: ThemeChoice) => {
    storeTheme(choice)
    setThemeChoice(choice)
  }, [])

  const save = useCallback(async (saveAs: boolean) => {
    if (!window.desktop) return
    const result = await window.desktop.saveProject(serializeProject(projectRef.current), saveAs)
    if (!result.ok) {
      if ('error' in result) setError(result.error)
      return
    }
    setFilePath(result.filePath)
    setError(null)
  }, [])

  const open = useCallback(async () => {
    if (!window.desktop) return
    const result = await window.desktop.openProject()
    if (!result.ok) {
      if ('error' in result) setError(result.error)
      return
    }
    try {
      const loaded = parseProjectJson(result.content)
      projectRef.current = loaded
      setHistory(historyFrom(loaded))
      setSelectedId(null)
      setMenu(null)
      setFilePath(result.filePath)
      await window.desktop.setPath(result.filePath)
      setError(null)
    } catch (caught) {
      const message = caught instanceof ProjectFileError ? caught.message : 'Could not open this project.'
      setError(message)
    }
  }, [])

  const pickPhoto = useCallback(async () => {
    if (!window.desktop) return
    const result = await window.desktop.pickPhoto()
    if (!result.ok) {
      if ('error' in result) setError(result.error)
      return
    }
    commit(
      withPhoto(
        projectRef.current,
        makePhotoReference(result.file.filePath, projectRef.current.product.heightCm, projectRef.current.product.widthCm),
      ),
    )
  }, [commit])

  const pickModel = useCallback(async () => {
    if (!window.desktop) return
    const result = await window.desktop.pickModel()
    if (!result.ok) {
      if ('error' in result) setError(result.error)
      return
    }
    const format = result.file.name.split('.').pop()?.toLowerCase()
    if (format !== 'glb' && format !== 'gltf' && format !== 'obj' && format !== 'stl') {
      setError('This file type cannot be used as a model.')
      return
    }
    commit(withSilhouette(projectRef.current, makeSilhouetteReference(result.file.filePath, format)))
  }, [commit])

  const createNew = useCallback(async () => {
    const next = createDefaultProject()
    projectRef.current = next
    setHistory(historyFrom(next))
    setSelectedId(null)
    setMenu(null)
    setFilePath(null)
    setError(null)
    if (window.desktop) await window.desktop.setPath(null)
  }, [])

  useEffect(() => {
    if (!window.desktop) return
    return window.desktop.onMenuAction((action) => {
      if (action === 'new') void createNew()
      if (action === 'open') void open()
      if (action === 'save') void save(false)
      if (action === 'save-as') void save(true)
      if (action === 'theme-light') chooseTheme('light')
      if (action === 'theme-dark') chooseTheme('dark')
      if (action === 'theme-system') chooseTheme('system')
      if (action === 'about') setAboutOpen(true)
    })
  }, [chooseTheme, createNew, open, save])

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        setAboutOpen(false)
        setMenu(null)
        setSelectedId(null)
      }
      const target = event.target
      if (target instanceof HTMLInputElement || target instanceof HTMLTextAreaElement || target instanceof HTMLSelectElement) {
        return
      }
      const key = event.key.toLowerCase()
      if ((event.ctrlKey || event.metaKey) && key === 'z') {
        event.preventDefault()
        if (event.shiftKey) redo()
        else undo()
        return
      }
      if ((event.ctrlKey || event.metaKey) && key === 'y') {
        event.preventDefault()
        redo()
        return
      }
      const id = selectedIdRef.current
      if (!id) return
      if ((event.ctrlKey || event.metaKey) && key === 'd') {
        event.preventDefault()
        duplicateSelected(id)
        return
      }
      if (key === 'l' && !event.ctrlKey && !event.metaKey) {
        event.preventDefault()
        toggleLock(id)
        return
      }
      if (event.key === 'Delete' || event.key === 'Backspace') {
        event.preventDefault()
        deleteSelected(id)
        return
      }
      const nudge: Record<string, [number, number]> = {
        ArrowLeft: [-0.5, 0],
        ArrowRight: [0.5, 0],
        ArrowDown: [0, -0.5],
        ArrowUp: [0, 0.5],
      }
      const step = nudge[event.key]
      if (!step) return
      event.preventDefault()
      const shaped = projectRef.current.product.panels.find((item) => item.id === id && item.shape)
      if (shaped?.shape) {
        const patch: HardwarePatch =
          shaped.id === 'strap-sternum' && event.shiftKey
            ? { mountHeightCm: (shaped.mountHeightCm ?? 18) - step[1] }
            : { lengthCm: shaped.shape.lengthCm + step[1] }
        commit({ ...projectRef.current, product: updateHardware(projectRef.current.product, id, patch) })
        return
      }
      const current = projectRef.current.product.elements.find((item) => item.id === id)
      if (!current) return
      applyPatch(id, { xCm: current.xCm + step[0], yCm: current.yCm + step[1] }, 'commit')
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [applyPatch, commit, deleteSelected, duplicateSelected, redo, toggleLock, undo])

  useEffect(() => {
    if (!menu) return
    const close = () => setMenu(null)
    window.addEventListener('pointerdown', close)
    return () => window.removeEventListener('pointerdown', close)
  }, [menu])

  const onDragChange = useCallback(
    (dragging: boolean) => {
      if (dragging) {
        if (!editOrigin.current) editOrigin.current = projectRef.current
        return
      }
      finishEdit()
    },
    [finishEdit],
  )

  const onPlace = useCallback(
    (panelId: string, xCm: number, yCm: number) => {
      if (!placeKind || placementForKind(placeKind) !== (insideView ? 'inside' : 'outside')) return
      const result = addElement(projectRef.current.product, { kind: placeKind, panelId, xCm, yCm })
      if (!result.ok) {
        setError(result.message)
        return
      }
      const added = result.product.elements[result.product.elements.length - 1]
      commit({ ...projectRef.current, product: result.product })
      setSelectedId(added?.id ?? null)
    },
    [commit, insideView, placeKind],
  )

  const onTransform = useCallback(
    (id: string, patch: ElementPatch) => {
      applyPatch(id, patch, 'live')
    },
    [applyPatch],
  )

  const onHardware = useCallback(
    (id: string, patch: HardwarePatch) => {
      live({ ...projectRef.current, product: updateHardware(projectRef.current.product, id, patch) })
    },
    [live],
  )

  const onPhotoChange = useCallback(
    (patch: PhotoPatch) => {
      live(updatePhoto(projectRef.current, patch))
    },
    [live],
  )

  const onPartChange = useCallback(
    (id: string, patch: Partial<MeshPartEdit>) => {
      live(updateModelPart(projectRef.current, id, patch))
    },
    [live],
  )

  const onSurface = useCallback(
    (id: string, next: { u: number; v: number; w: number }) => {
      const current = projectRef.current.product.elements.find((item) => item.id === id)?.surface
      if (!current) return
      live({ ...projectRef.current, product: setElementSurface(projectRef.current.product, id, { ...current, ...next }) })
    },
    [live],
  )

  const onPick = useCallback(
    (pick: SurfacePick) => {
      if (!placeKind) return
      const product = projectRef.current.product
      const panelId = panelIdForNormal(product, pick.nx, pick.ny, pick.nz)
      let result = addElement(product, { kind: placeKind, panelId, xCm: 4, yCm: 4 })
      if (!result.ok) result = addElement(product, { kind: placeKind, panelId, xCm: 8, yCm: 8 })
      if (!result.ok) {
        setError(result.message)
        return
      }
      const added = result.product.elements[result.product.elements.length - 1]
      if (!added) return
      commit({ ...projectRef.current, product: setElementSurface(result.product, added.id, pick) })
      setSelectedId(added.id)
      setPlaceKind(null)
    },
    [commit, placeKind],
  )

  const { widthCm, heightCm, depthCm } = project.product
  const selectedPart = modelParts.find((part) => part.id === selectedId) ?? null
  const selectedPartEdit = project.references.silhouette?.parts.find((part) => part.id === selectedId)
  const hasSternum = project.product.panels.some((panel) => panel.id === 'strap-sternum')
  const selected = project.product.elements.find((element) => element.id === selectedId) ?? null
  const selectedHardware =
    project.product.panels.find(
      (panel) => panel.id === selectedId && (panel.kind === 'strap' || panel.kind === 'handle') && panel.shape,
    ) ?? null
  const addable = ELEMENT_KINDS.filter((kind) => placementForKind(kind) === (insideView ? 'inside' : 'outside'))
  const photo = project.references.photo
  const silhouette = project.references.silhouette
  const photoView: PhotoView | null =
    photo && photoFile && photoFile.filePath === photo.path
      ? {
          bytes: photoFile.bytes,
          name: photo.name,
          widthCm: photo.widthCm,
          opacity: photo.opacity,
          xCm: photo.xCm,
          yCm: photo.yCm,
          zCm: photo.zCm,
          rotationDeg: photo.rotationDeg,
        }
      : null
  const silhouetteView: SilhouetteView | null =
    silhouette && modelFile && modelFile.filePath === silhouette.path
      ? {
          bytes: modelFile.bytes,
          resources: modelFile.resources,
          format: silhouette.format,
          scale: silhouette.scale,
          opacity: silhouette.opacity,
          role: silhouette.role,
          parts: silhouette.parts,
        }
      : null
  const productBody = project.references.silhouette?.role === 'product' && silhouetteView !== null
  const liters = productBody && modelVolume ? modelVolume.liters : volumeLiters(widthCm, heightCm, depthCm)

  const editNumber = (patch: ElementPatch) => {
    if (!selected) return
    if (!editOrigin.current) editOrigin.current = projectRef.current
    const result = updateElement(projectRef.current.product, selected.id, patch)
    if (!result.ok) {
      setError(result.message)
      return
    }
    live({ ...projectRef.current, product: result.product })
  }

  if (!window.desktop) {
    return (
      <main className="app">
        <p className="banner">Open this screen from the Backpack Designer window.</p>
      </main>
    )
  }

  return (
    <main className="app">
      <header className="toolbar">
        <div className="brand">Backpack Designer</div>
        <div className="readout">
          <strong>Volume {liters.toFixed(1)} L</strong>
          {productBody && modelVolume ? <span>{modelVolume.note}</span> : null}
          <span>
            {formatCm(widthCm)} cm wide · {formatCm(heightCm)} cm high · {formatCm(depthCm)} cm deep
          </span>
        </div>
        <div className="toolbar-spacer" />
        <div className="file-name">{filePath ? fileName(filePath) : 'Not saved yet'}</div>
        <div className="file-actions">
          <button type="button" onClick={() => undo()} disabled={history.past.length === 0}>
            Undo
          </button>
          <button type="button" onClick={() => redo()} disabled={history.future.length === 0}>
            Redo
          </button>
          <button type="button" onClick={() => void open()}>
            Open
          </button>
          <button type="button" onClick={() => void save(false)}>
            Save
          </button>
        </div>
        <div className="themes" role="group" aria-label="Theme">
          {(['light', 'dark', 'system'] as const).map((choice) => (
            <button
              key={choice}
              type="button"
              aria-pressed={themeChoice === choice}
              onClick={() => chooseTheme(choice)}
            >
              {choice === 'light' ? 'Light' : choice === 'dark' ? 'Dark' : 'System'}
            </button>
          ))}
        </div>
      </header>
      <div className="workspace">
        <aside className="panels">
          <div className="templates" role="group" aria-label="Template">
            {TEMPLATES.map((template) => (
              <button
                key={template.id}
                type="button"
                aria-pressed={project.product.category === template.id}
                onClick={() => {
                  commit({ ...project, product: createTemplate(template.id) })
                  setSelectedId(null)
                  setMenu(null)
                }}
              >
                {template.label}
              </button>
            ))}
          </div>
          {project.product.category === 'backpack' ? (
            <button
              type="button"
              className="sternum-button"
              onClick={() => commit({ ...project, product: setSternumStrap(project.product, !hasSternum) })}
            >
              {hasSternum ? 'Remove sternum strap' : 'Add sternum strap'}
            </button>
          ) : null}
          <h2>Reference</h2>
          <div className="reference-card">
            <div className="reference-row">
              <button type="button" onClick={() => void pickPhoto()}>
                Photo
              </button>
              <span className="reference-name">{project.references.photo ? project.references.photo.name : 'No photo'}</span>
              {project.references.photo ? (
                <button type="button" onClick={() => commit(withPhoto(projectRef.current, null))}>
                  Remove
                </button>
              ) : null}
            </div>
            {project.references.photo ? (
              <div className="shape-fields">
                <label>
                  Width
                  <input
                    type="number"
                    aria-label="Photo width"
                    step={0.5}
                    min={5}
                    max={200}
                    value={project.references.photo.widthCm}
                    onFocus={() => {
                      if (!editOrigin.current) editOrigin.current = projectRef.current
                    }}
                    onChange={(event) => {
                      const value = Number(event.target.value)
                      if (!Number.isFinite(value)) return
                      if (!editOrigin.current) editOrigin.current = projectRef.current
                      live(updatePhoto(projectRef.current, { widthCm: value }))
                    }}
                    onBlur={() => finishEdit()}
                  />
                </label>
                <label>
                  Opacity
                  <input
                    type="number"
                    aria-label="Photo opacity"
                    step={0.05}
                    min={0.05}
                    max={1}
                    value={project.references.photo.opacity}
                    onFocus={() => {
                      if (!editOrigin.current) editOrigin.current = projectRef.current
                    }}
                    onChange={(event) => {
                      const value = Number(event.target.value)
                      if (!Number.isFinite(value)) return
                      if (!editOrigin.current) editOrigin.current = projectRef.current
                      live(updatePhoto(projectRef.current, { opacity: value }))
                    }}
                    onBlur={() => finishEdit()}
                  />
                </label>
                {(
                  [
                    ['Move X', 'xCm', project.references.photo.xCm],
                    ['Move Y', 'yCm', project.references.photo.yCm],
                    ['Move Z', 'zCm', project.references.photo.zCm],
                  ] as const
                ).map(([label, key, value]) => (
                  <label key={key}>
                    {label}
                    <input
                      type="number"
                      aria-label={`Photo ${label}`}
                      step={0.5}
                      min={-400}
                      max={400}
                      value={value}
                      onFocus={() => {
                        if (!editOrigin.current) editOrigin.current = projectRef.current
                      }}
                      onChange={(event) => {
                        const next = Number(event.target.value)
                        if (!Number.isFinite(next)) return
                        if (!editOrigin.current) editOrigin.current = projectRef.current
                        live(updatePhoto(projectRef.current, { [key]: next }))
                      }}
                      onBlur={() => finishEdit()}
                    />
                  </label>
                ))}
                <label>
                  Rotate
                  <input
                    type="number"
                    aria-label="Photo rotation"
                    step={1}
                    min={-180}
                    max={180}
                    value={project.references.photo.rotationDeg}
                    onFocus={() => {
                      if (!editOrigin.current) editOrigin.current = projectRef.current
                    }}
                    onChange={(event) => {
                      const next = Number(event.target.value)
                      if (!Number.isFinite(next)) return
                      if (!editOrigin.current) editOrigin.current = projectRef.current
                      live(updatePhoto(projectRef.current, { rotationDeg: next }))
                    }}
                    onBlur={() => finishEdit()}
                  />
                </label>
              </div>
            ) : null}
          </div>
          <div className="reference-card">
            <div className="reference-row">
              <button type="button" onClick={() => void pickModel()}>
                Model
              </button>
              <span className="reference-name">{project.references.silhouette ? project.references.silhouette.name : 'No model'}</span>
              {project.references.silhouette ? (
                <button type="button" onClick={() => commit(withSilhouette(projectRef.current, null))}>
                  Remove
                </button>
              ) : null}
            </div>
            {project.references.silhouette ? (
              <div className="shape-fields">
                <label>
                  Scale
                  <input
                    type="number"
                    aria-label="Model scale"
                    step={0.1}
                    min={0.2}
                    max={5}
                    value={project.references.silhouette.scale}
                    onFocus={() => {
                      if (!editOrigin.current) editOrigin.current = projectRef.current
                    }}
                    onChange={(event) => {
                      const value = Number(event.target.value)
                      if (!Number.isFinite(value)) return
                      if (!editOrigin.current) editOrigin.current = projectRef.current
                      live(updateSilhouette(projectRef.current, { scale: value }))
                    }}
                    onBlur={() => finishEdit()}
                  />
                </label>
                <label>
                  Opacity
                  <input
                    type="number"
                    aria-label="Model opacity"
                    step={0.05}
                    min={0.05}
                    max={1}
                    value={project.references.silhouette.opacity}
                    onFocus={() => {
                      if (!editOrigin.current) editOrigin.current = projectRef.current
                    }}
                    onChange={(event) => {
                      const value = Number(event.target.value)
                      if (!Number.isFinite(value)) return
                      if (!editOrigin.current) editOrigin.current = projectRef.current
                      live(updateSilhouette(projectRef.current, { opacity: value }))
                    }}
                    onBlur={() => finishEdit()}
                  />
                </label>
              </div>
            ) : null}
            {project.references.silhouette ? (
              <button
                type="button"
                onClick={() =>
                  commit(
                    updateSilhouette(projectRef.current, {
                      role: projectRef.current.references.silhouette?.role === 'product' ? 'trace' : 'product',
                    }),
                  )
                }
              >
                {project.references.silhouette.role === 'product' ? 'Back to box' : 'Use as product'}
              </button>
            ) : null}
            {project.references.silhouette?.role === 'product' && modelParts.length === 1 ? (
              <p className="empty-items">This model is a single piece. You can hide, move, and scale the whole model.</p>
            ) : null}
            {project.references.silhouette?.role === 'product' && modelParts.length > 1 ? (
              <ul className="panel-list">
                {modelParts.map((part) => {
                  const edit = project.references.silhouette?.parts.find((item) => item.id === part.id)
                  if (edit?.deleted) return null
                  return (
                    <li key={part.id} data-selected={part.id === selectedId}>
                      <button type="button" className="item-name" onClick={() => setSelectedId(part.id)}>
                        {part.name}
                        {edit?.hidden ? ' · hidden' : ''}
                      </button>
                    </li>
                  )
                })}
              </ul>
            ) : null}
            {selectedPart && project.references.silhouette?.role === 'product' ? (
              <div className="shape-fields">
                {(
                  [
                    ['Move X', 'xCm', selectedPartEdit?.xCm ?? 0],
                    ['Move Y', 'yCm', selectedPartEdit?.yCm ?? 0],
                    ['Move Z', 'zCm', selectedPartEdit?.zCm ?? 0],
                  ] as const
                ).map(([label, key, value]) => (
                  <label key={key}>
                    {label}
                    <input
                      type="number"
                      aria-label={`${selectedPart.name} ${label}`}
                      step={0.5}
                      min={-400}
                      max={400}
                      value={value}
                      onFocus={() => {
                        if (!editOrigin.current) editOrigin.current = projectRef.current
                      }}
                      onChange={(event) => {
                        const next = Number(event.target.value)
                        if (!Number.isFinite(next)) return
                        if (!editOrigin.current) editOrigin.current = projectRef.current
                        live(updateModelPart(projectRef.current, selectedPart.id, { [key]: next }))
                      }}
                      onBlur={() => finishEdit()}
                    />
                  </label>
                ))}
                <label>
                  Scale
                  <input
                    type="number"
                    aria-label={`${selectedPart.name} scale`}
                    step={0.1}
                    min={0.2}
                    max={5}
                    value={selectedPartEdit?.scale ?? 1}
                    onFocus={() => {
                      if (!editOrigin.current) editOrigin.current = projectRef.current
                    }}
                    onChange={(event) => {
                      const next = Number(event.target.value)
                      if (!Number.isFinite(next)) return
                      if (!editOrigin.current) editOrigin.current = projectRef.current
                      live(updateModelPart(projectRef.current, selectedPart.id, { scale: next }))
                    }}
                    onBlur={() => finishEdit()}
                  />
                </label>
                <button type="button" onClick={() => commit(updateModelPart(projectRef.current, selectedPart.id, { hidden: !selectedPartEdit?.hidden }))}>
                  {selectedPartEdit?.hidden ? 'Show' : 'Hide'}
                </button>
                <button
                  type="button"
                  disabled={modelParts.filter((part) => !project.references.silhouette?.parts.find((item) => item.id === part.id)?.deleted).length < 2}
                  onClick={() => {
                    commit(updateModelPart(projectRef.current, selectedPart.id, { deleted: true }))
                    setSelectedId(null)
                  }}
                >
                  Delete
                </button>
              </div>
            ) : null}
          </div>
          <h2>Add item</h2>
          <label className="element-add">
            {insideView ? 'Click an inside wall to place' : 'Click a face to place'}
            <select
              aria-label="Item to add"
              value={placeKind && addable.includes(placeKind) ? placeKind : ''}
              onChange={(event) => setPlaceKind(event.target.value === '' ? null : (event.target.value as ElementKind))}
            >
              <option value="">Choose…</option>
              {addable.map((kind) => (
                <option key={kind} value={kind}>
                  {ELEMENT_LABELS[kind]}
                </option>
              ))}
            </select>
          </label>
          <h2>Panels</h2>
          <p className="empty-items">Flat patterns come from the template. They are not taken from an imported model.</p>
          <ul className="panel-list">
            {project.product.panels.map((panel) => {
              const size = contourSizeCm(panel.contourCm)
              return (
                <li key={panel.id} data-selected={panel.id === selectedId}>
                  {panel.shape ? (
                    <button type="button" className="item-name" onClick={() => setSelectedId(panel.id)}>
                      {panel.name}
                    </button>
                  ) : (
                    <strong>{panel.name}</strong>
                  )}
                  <span>
                    {formatCm(size.widthCm)} × {formatCm(size.heightCm)} cm
                  </span>
                  <span>
                    {panel.material} · {formatCm(panel.thicknessCm)} cm thick · {formatCm(panel.seamAllowanceCm)} cm seam
                  </span>
                  {panel.shape ? (
                    <div className="shape-fields">
                      {SHAPE_FIELDS.map((field) => (
                        <label key={field.key}>
                          {field.label}
                          <input
                            type="number"
                            aria-label={`${panel.name} ${field.label}`}
                            step={field.step}
                            min={field.min}
                            max={field.max}
                            value={panel.shape?.[field.key] ?? 0}
                            onFocus={() => {
                              if (!editOrigin.current) editOrigin.current = projectRef.current
                            }}
                            onChange={(event) => {
                              const value = Number(event.target.value)
                              if (!Number.isFinite(value)) return
                              live({
                                ...projectRef.current,
                                product: updatePanelShape(projectRef.current.product, panel.id, { [field.key]: value }),
                              })
                            }}
                            onBlur={() => finishEdit()}
                          />
                        </label>
                      ))}
                    </div>
                  ) : null}
                </li>
              )
            })}
          </ul>
          <h2>Items</h2>
          {project.product.elements.length === 0 ? <p className="empty-items">No items yet.</p> : null}
          <ul className="panel-list">
            {project.product.elements.map((element) => (
              <li key={element.id} data-selected={element.id === selectedId}>
                <button type="button" className="item-name" onClick={() => setSelectedId(element.id)}>
                  {element.name}
                  {element.locked ? ' · locked' : ''}
                </button>
                <span>
                  {formatCm(element.widthCm)} × {formatCm(element.heightCm)} × {formatCm(element.depthCm)} cm ·{' '}
                  {CLOSURE_LABELS[element.closure]} · {element.placement === 'inside' ? 'Inside' : 'Outside'}
                </span>
              </li>
            ))}
          </ul>
          <h2>Will it fit</h2>
          <div className="shape-fields">
            {(
              [
                ['Free under', 'freeRatio', project.fit.freeRatio],
                ['Tight under', 'tightRatio', project.fit.tightRatio],
                ['Zip under', 'zipRatio', project.fit.zipRatio],
                ['Max kg', 'maxWeightKg', project.fit.maxWeightKg],
              ] as const
            ).map(([label, key, value]) => (
              <label key={key}>
                {label}
                <input
                  type="number"
                  aria-label={label}
                  step={0.05}
                  value={value}
                  onChange={(event) => {
                    const next = Number(event.target.value)
                    if (!Number.isFinite(next)) return
                    commit(updateFit(projectRef.current, { [key]: next }))
                  }}
                />
              </label>
            ))}
            <label>
              Preset
              <select
                aria-label="Fit preset"
                value=""
                onChange={(event) => {
                  const preset = FIT_PRESETS.find((item) => item.name === event.target.value)
                  if (!preset) return
                  setFitDraft({ ...preset, space: fitDraft.space })
                }}
              >
                <option value="">Choose…</option>
                {FIT_PRESETS.map((preset) => (
                  <option key={preset.name} value={preset.name}>
                    {preset.name}
                  </option>
                ))}
              </select>
            </label>
            {(
              [
                ['Name', 'name'],
                ['Length cm', 'lengthCm'],
                ['Width cm', 'widthCm'],
                ['Height cm', 'heightCm'],
                ['Weight kg', 'weightKg'],
              ] as const
            ).map(([label, key]) => (
              <label key={key}>
                {label}
                <input
                  aria-label={`Fit ${label}`}
                  type={key === 'name' ? 'text' : 'number'}
                  step={key === 'weightKg' ? 0.1 : 0.5}
                  value={fitDraft[key]}
                  onChange={(event) => {
                    const next = key === 'name' ? event.target.value : Number(event.target.value)
                    setFitDraft((current) => ({ ...current, [key]: next }))
                  }}
                />
              </label>
            ))}
            <label>
              Space
              <select
                aria-label="Fit space"
                value={fitDraft.space}
                onChange={(event) => setFitDraft((current) => ({ ...current, space: event.target.value }))}
              >
                <option value="product">Whole product</option>
                {project.product.elements
                  .filter((element) => element.kind === 'compartment')
                  .map((element) => (
                    <option key={element.id} value={element.id}>
                      {element.name}
                    </option>
                  ))}
              </select>
            </label>
            <button
              type="button"
              onClick={() => {
                const id = `fit-${Date.now()}`
                commit(
                  addFitItem(projectRef.current, {
                    id,
                    name: fitDraft.name.trim() || 'Custom item',
                    lengthCm: Number(fitDraft.lengthCm),
                    widthCm: Number(fitDraft.widthCm),
                    heightCm: Number(fitDraft.heightCm),
                    weightKg: Number(fitDraft.weightKg),
                    space: fitDraft.space,
                  }),
                )
              }}
            >
              Check item
            </button>
          </div>
          <ul className="panel-list">
            {project.fit.items.map((item) => {
              const space = fitSpace(project, item.space)
              const used = project.fit.items
                .filter((other) => other.space === item.space && other.id !== item.id)
                .reduce((sum, other) => sum + other.weightKg, 0)
              const result = space
                ? checkFit(item, space, project.fit, used)
                : { verdict: 'Does not fit' as const, note: 'That compartment is gone.', freeLengthCm: 0, freeWidthCm: 0, freeHeightCm: 0, freeLiters: 0 }
              return (
                <li key={item.id}>
                  <strong>{item.name}</strong>
                  <span>
                    {formatCm(item.lengthCm)} × {formatCm(item.widthCm)} × {formatCm(item.heightCm)} cm · {item.weightKg.toFixed(1)} kg
                  </span>
                  <span>{result.note}</span>
                  <span>
                    Free space {formatCm(result.freeLengthCm)} × {formatCm(result.freeWidthCm)} × {formatCm(result.freeHeightCm)} cm (
                    {result.freeLiters.toFixed(1)} L)
                  </span>
                  <button type="button" onClick={() => commit(removeFitItem(projectRef.current, item.id))}>
                    Remove
                  </button>
                </li>
              )
            })}
          </ul>
          <h2>Materials</h2>
          {productBody ? (
            <p className="empty-items">This weight uses the template panels, not the surface of the imported model.</p>
          ) : null}
          <ul className="panel-list">
            {project.product.panels.map((panel) => (
              <li key={`material-${panel.id}`}>
                <label>
                  {panel.name}
                  <select
                    aria-label={`${panel.name} material`}
                    value={MATERIALS.some((item) => item.id === panel.material) ? panel.material : 'nylon'}
                    onChange={(event) =>
                      commit({ ...project, product: setPanelMaterial(project.product, panel.id, event.target.value) })
                    }
                  >
                    {MATERIALS.map((material) => (
                      <option key={material.id} value={material.id}>
                        {material.name}
                      </option>
                    ))}
                  </select>
                </label>
              </li>
            ))}
          </ul>
          <MaterialSummary project={project} />
        </aside>
        <div className="viewport">
          {error || referenceWarning || decodeWarning ? (
            <p className="banner">{[error, referenceWarning, decodeWarning].filter((item) => item).join(' ')}</p>
          ) : null}
          <div className="view-controls">
            <button type="button" aria-pressed={insideView} onClick={() => setInsideView((open) => !open)}>
              {insideView ? 'Outside' : 'Inside'}
            </button>
            <div role="group" aria-label="Mode">
              <button type="button" aria-pressed={!preview} onClick={() => setPreview(false)}>
                Edit
              </button>
              <button type="button" aria-pressed={preview} onClick={() => setPreview(true)}>
                Preview
              </button>
            </div>
            <button type="button" aria-pressed={softMotion} onClick={() => setSoftMotion((value) => !value)}>
              {softMotion ? 'Motion on' : 'Motion off'}
            </button>
          </div>
          {selectedHardware?.shape ? (
            <form className="inspector" onSubmit={(event) => event.preventDefault()}>
              <h2>{selectedHardware.name}</h2>
              <div className="shape-fields">
                {SHAPE_FIELDS.map((field) => (
                  <label key={field.key}>
                    {field.label}
                    <input
                      type="number"
                      aria-label={`${selectedHardware.name} ${field.label}`}
                      step={field.step}
                      min={field.min}
                      max={field.max}
                      value={selectedHardware.shape?.[field.key] ?? 0}
                      onFocus={() => {
                        if (!editOrigin.current) editOrigin.current = projectRef.current
                      }}
                      onChange={(event) => {
                        const next = Number(event.target.value)
                        if (!Number.isFinite(next)) return
                        if (!editOrigin.current) editOrigin.current = projectRef.current
                        live({
                          ...projectRef.current,
                          product: updateHardware(projectRef.current.product, selectedHardware.id, { [field.key]: next }),
                        })
                      }}
                      onBlur={() => finishEdit()}
                    />
                  </label>
                ))}
                {selectedHardware.id === 'strap-sternum' ? (
                  <label>
                    Height on straps
                    <input
                      type="number"
                      aria-label="Sternum strap height"
                      step={0.5}
                      min={2}
                      max={80}
                      value={selectedHardware.mountHeightCm ?? 18}
                      onFocus={() => {
                        if (!editOrigin.current) editOrigin.current = projectRef.current
                      }}
                      onChange={(event) => {
                        const next = Number(event.target.value)
                        if (!Number.isFinite(next)) return
                        if (!editOrigin.current) editOrigin.current = projectRef.current
                        live({
                          ...projectRef.current,
                          product: updateHardware(projectRef.current.product, selectedHardware.id, { mountHeightCm: next }),
                        })
                      }}
                      onBlur={() => finishEdit()}
                    />
                  </label>
                ) : null}
              </div>
            </form>
          ) : null}
          {selected ? (
            <form
              className="inspector"
              onSubmit={(event) => event.preventDefault()}
            >
              <h2>{selected.name}</h2>
              <div className="shape-fields">
                {(
                  [
                    ['X', 'xCm', selected.xCm, 0.5],
                    ['Y', 'yCm', selected.yCm, 0.5],
                    ['Rotation', 'rotationDeg', selected.rotationDeg, 5],
                    ['Width', 'widthCm', selected.widthCm, 0.5],
                    ['Height', 'heightCm', selected.heightCm, 0.5],
                    ['Depth', 'depthCm', selected.depthCm, 0.1],
                  ] as const
                ).map(([label, key, value, step]) => (
                  <label key={key}>
                    {label}
                    <input
                      type="number"
                      aria-label={`${selected.name} ${label}`}
                      step={step}
                      disabled={selected.locked}
                      value={value}
                      onFocus={() => {
                        if (!editOrigin.current) editOrigin.current = projectRef.current
                      }}
                      onChange={(event) => {
                        const next = Number(event.target.value)
                        if (!Number.isFinite(next)) return
                        editNumber({ [key]: next })
                      }}
                      onBlur={() => finishEdit()}
                    />
                  </label>
                ))}
                <label>
                  Closure
                  <select
                    aria-label={`${selected.name} closure`}
                    value={selected.closure}
                    onChange={(event) =>
                      commit({
                        ...project,
                        product: setElementClosure(project.product, selected.id, event.target.value as Closure),
                      })
                    }
                  >
                    {CLOSURES.map((closure) => (
                      <option key={closure} value={closure}>
                        {CLOSURE_LABELS[closure]}
                      </option>
                    ))}
                  </select>
                </label>
                <label>
                  Attachment
                  <select
                    aria-label={`${selected.name} attachment`}
                    value={selected.attachment}
                    onChange={(event) =>
                      commit({
                        ...project,
                        product: setElementAttachment(project.product, selected.id, event.target.value as Attachment),
                      })
                    }
                  >
                    {ATTACHMENTS.map((attachment) => (
                      <option key={attachment} value={attachment}>
                        {ATTACHMENT_LABELS[attachment]}
                      </option>
                    ))}
                  </select>
                </label>
              </div>
              <div className="inspector-actions">
                <button type="button" onClick={() => toggleLock(selected.id)}>
                  {selected.locked ? 'Unlock' : 'Lock'}
                </button>
                <button type="button" onClick={() => duplicateSelected(selected.id)}>
                  Duplicate
                </button>
                <button type="button" className="item-delete" disabled={selected.locked} onClick={() => deleteSelected(selected.id)}>
                  Delete
                </button>
              </div>
            </form>
          ) : null}
          <BackpackScene
            project={project}
            theme={resolvedTheme}
            insideView={insideView}
            preview={preview}
            animate={preview && softMotion}
            placeKind={placeKind}
            selectedId={selectedId}
            onWidth={(width) => live({ ...projectRef.current, product: resizeProduct(projectRef.current.product, { widthCm: width }) })}
            onHeight={(height) =>
              live({ ...projectRef.current, product: resizeProduct(projectRef.current.product, { heightCm: height }) })
            }
            onDepth={(depth) => live({ ...projectRef.current, product: resizeProduct(projectRef.current.product, { depthCm: depth }) })}
            onDragChange={onDragChange}
            onPlace={onPlace}
            onSelect={(id) => {
              setSelectedId(id)
              setMenu(null)
            }}
            onTransform={onTransform}
            onHardware={onHardware}
            onPhotoChange={onPhotoChange}
            productBody={productBody}
            onParts={setModelParts}
            onVolume={setModelVolume}
            onPick={onPick}
            onSelectPart={(id) => setSelectedId(id)}
            onPartChange={onPartChange}
            onSurface={onSurface}
            onContextMenu={(id, x, y) => {
              setSelectedId(id)
              setMenu({ id, x, y })
            }}
            photo={photoView}
            silhouette={silhouetteView}
            onReferenceIssue={setDecodeWarning}
          />
          {menu ? (
            <div className="context-menu" style={{ left: menu.x, top: menu.y }} role="menu" onPointerDown={(event) => event.stopPropagation()}>
              <button type="button" role="menuitem" onClick={() => duplicateSelected(menu.id)}>
                Duplicate
              </button>
              <button
                type="button"
                role="menuitem"
                disabled={project.product.elements.find((item) => item.id === menu.id)?.locked}
                onClick={() => deleteSelected(menu.id)}
              >
                Delete
              </button>
              <button type="button" role="menuitem" onClick={() => toggleLock(menu.id)}>
                {project.product.elements.find((item) => item.id === menu.id)?.locked ? 'Unlock' : 'Lock'}
              </button>
            </div>
          ) : null}
          <p className="hint">{hintFor(selected, selectedHardware, preview, insideView)}</p>
        </div>
      </div>
      {aboutOpen ? (
        <div className="backdrop" onClick={() => setAboutOpen(false)}>
          <div
            className="dialog"
            role="dialog"
            aria-labelledby="about-title"
            onClick={(event) => event.stopPropagation()}
          >
            <h2 id="about-title">About</h2>
            <p>Use only images and models you have the right to use.</p>
            <p>
              Pattern accuracy: this version shows a backpack you can resize and fit with pockets. It is
              not a finished sewing pattern. Check every measurement before you cut fabric.
            </p>
            <p>
              License: this app is free software under the MIT License. It is provided as is, without
              warranty.
            </p>
            <button type="button" onClick={() => setAboutOpen(false)}>
              Close
            </button>
          </div>
        </div>
      ) : null}
    </main>
  )
}
