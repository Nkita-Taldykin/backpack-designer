import { useCallback, useEffect, useRef, useState } from 'react'
import { historyFrom, historyPush, historyRedo, historyUndo, type HistoryState } from '../../shared/history'
import {
  ATTACHMENT_LABELS,
  ATTACHMENTS,
  ELEMENT_KINDS,
  ELEMENT_LABELS,
  addElement,
  contourSizeCm,
  createDefaultProject,
  createTemplate,
  moveElement,
  parseProjectJson,
  ProjectFileError,
  removeElement,
  resizeElement,
  resizeProduct,
  serializeProject,
  setElementAttachment,
  setSternumStrap,
  updatePanelShape,
  volumeLiters,
  type Attachment,
  type ElementKind,
  type PanelShape,
  type ProductCategory,
  type ProjectFile,
} from '../../shared/project'
import { BackpackScene } from './scene/BackpackScene'
import { applyTheme, readStoredTheme, storeTheme, type ThemeChoice } from './theme'

function fileName(filePath: string): string {
  const parts = filePath.split(/[/\\]/)
  return parts[parts.length - 1] || filePath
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

export function App() {
  const [history, setHistory] = useState<HistoryState<ProjectFile>>(() => historyFrom(createDefaultProject()))
  const [filePath, setFilePath] = useState<string | null>(null)
  const [themeChoice, setThemeChoice] = useState<ThemeChoice>(() => readStoredTheme())
  const [resolvedTheme, setResolvedTheme] = useState<'light' | 'dark'>('light')
  const [aboutOpen, setAboutOpen] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [frontOpen, setFrontOpen] = useState(false)
  const [placeKind, setPlaceKind] = useState<ElementKind | null>(null)
  const [selectedId, setSelectedId] = useState<string | null>(null)
  const project = history.present
  const projectRef = useRef(project)
  projectRef.current = project
  const editOrigin = useRef<ProjectFile | null>(null)

  const live = useCallback((next: ProjectFile) => {
    projectRef.current = next
    setHistory((current) => ({ ...current, present: next }))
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

  useEffect(() => {
    setResolvedTheme(applyTheme(themeChoice))
    if (themeChoice !== 'system') return
    const media = window.matchMedia('(prefers-color-scheme: dark)')
    const onChange = () => setResolvedTheme(applyTheme('system'))
    media.addEventListener('change', onChange)
    return () => media.removeEventListener('change', onChange)
  }, [themeChoice])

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
      setFilePath(result.filePath)
      await window.desktop.setPath(result.filePath)
      setError(null)
    } catch (caught) {
      const message = caught instanceof ProjectFileError ? caught.message : 'Could not open this project.'
      setError(message)
    }
  }, [])

  const createNew = useCallback(async () => {
    const next = createDefaultProject()
    projectRef.current = next
    setHistory(historyFrom(next))
    setSelectedId(null)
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
      if (event.key === 'Escape') setAboutOpen(false)
      const target = event.target
      if (target instanceof HTMLInputElement || target instanceof HTMLTextAreaElement || target instanceof HTMLSelectElement) {
        return
      }
      const key = event.key.toLowerCase()
      if ((event.ctrlKey || event.metaKey) && key === 'z') {
        event.preventDefault()
        if (event.shiftKey) redo()
        else undo()
      } else if ((event.ctrlKey || event.metaKey) && key === 'y') {
        event.preventDefault()
        redo()
      }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [redo, undo])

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
      if (!placeKind) return
      const result = addElement(projectRef.current.product, { kind: placeKind, panelId, xCm, yCm })
      if (!result.ok) {
        setError(result.message)
        return
      }
      const added = result.product.elements[result.product.elements.length - 1]
      commit({ ...projectRef.current, product: result.product })
      setSelectedId(added?.id ?? null)
    },
    [commit, placeKind],
  )

  const onMove = useCallback(
    (id: string, xCm: number, yCm: number) => {
      const result = moveElement(projectRef.current.product, id, xCm, yCm)
      if (!result.ok) return
      live({ ...projectRef.current, product: result.product })
    },
    [live],
  )

  const { widthCm, heightCm, depthCm } = project.product
  const liters = volumeLiters(widthCm, heightCm, depthCm)
  const hasSternum = project.product.panels.some((panel) => panel.id === 'strap-sternum')
  const selected = project.product.elements.find((element) => element.id === selectedId) ?? null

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
          <h2>Add item</h2>
          <label className="element-add">
            Click a face to place
            <select
              aria-label="Item to add"
              value={placeKind ?? ''}
              onChange={(event) => setPlaceKind(event.target.value === '' ? null : (event.target.value as ElementKind))}
            >
              <option value="">Choose…</option>
              {ELEMENT_KINDS.map((kind) => (
                <option key={kind} value={kind}>
                  {ELEMENT_LABELS[kind]}
                </option>
              ))}
            </select>
          </label>
          <h2>Panels</h2>
          <ul className="panel-list">
            {project.product.panels.map((panel) => {
              const size = contourSizeCm(panel.contourCm)
              return (
                <li key={panel.id}>
                  <strong>{panel.name}</strong>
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
                </button>
                <span>
                  {formatCm(element.widthCm)} × {formatCm(element.heightCm)} cm · {ATTACHMENT_LABELS[element.attachment]}
                </span>
                {selected?.id === element.id ? (
                  <div className="shape-fields">
                    <label>
                      Attachment
                      <select
                        aria-label={`${element.name} attachment`}
                        value={element.attachment}
                        onChange={(event) =>
                          commit({
                            ...project,
                            product: setElementAttachment(project.product, element.id, event.target.value as Attachment),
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
                    <label>
                      Width
                      <input
                        type="number"
                        aria-label={`${element.name} width`}
                        step={0.5}
                        min={0.5}
                        value={element.widthCm}
                        onFocus={() => {
                          if (!editOrigin.current) editOrigin.current = projectRef.current
                        }}
                        onChange={(event) => {
                          const value = Number(event.target.value)
                          if (!Number.isFinite(value)) return
                          const result = resizeElement(projectRef.current.product, element.id, value, element.heightCm)
                          if (!result.ok) {
                            setError(result.message)
                            return
                          }
                          setError(null)
                          live({ ...projectRef.current, product: result.product })
                        }}
                        onBlur={() => finishEdit()}
                      />
                    </label>
                    <label>
                      Height
                      <input
                        type="number"
                        aria-label={`${element.name} height`}
                        step={0.5}
                        min={0.5}
                        value={element.heightCm}
                        onFocus={() => {
                          if (!editOrigin.current) editOrigin.current = projectRef.current
                        }}
                        onChange={(event) => {
                          const value = Number(event.target.value)
                          if (!Number.isFinite(value)) return
                          const result = resizeElement(projectRef.current.product, element.id, element.widthCm, value)
                          if (!result.ok) {
                            setError(result.message)
                            return
                          }
                          setError(null)
                          live({ ...projectRef.current, product: result.product })
                        }}
                        onBlur={() => finishEdit()}
                      />
                    </label>
                    <button
                      type="button"
                      className="item-delete"
                      onClick={() => {
                        commit({ ...project, product: removeElement(project.product, element.id) })
                        setSelectedId(null)
                      }}
                    >
                      Delete
                    </button>
                  </div>
                ) : null}
              </li>
            ))}
          </ul>
        </aside>
        <div className="viewport">
          {error ? <p className="banner">{error}</p> : null}
          <button
            type="button"
            className="front-toggle"
            aria-pressed={frontOpen}
            onClick={() => setFrontOpen((open) => !open)}
          >
            {frontOpen ? 'Close front' : 'Open front'}
          </button>
          <BackpackScene
            project={project}
            theme={resolvedTheme}
            frontOpen={frontOpen}
            placeKind={placeKind}
            selectedId={selectedId}
            onWidth={(width) => live({ ...projectRef.current, product: resizeProduct(projectRef.current.product, { widthCm: width }) })}
            onHeight={(height) =>
              live({ ...projectRef.current, product: resizeProduct(projectRef.current.product, { heightCm: height }) })
            }
            onDepth={(depth) => live({ ...projectRef.current, product: resizeProduct(projectRef.current.product, { depthCm: depth }) })}
            onDragChange={onDragChange}
            onPlace={onPlace}
            onSelect={setSelectedId}
            onMove={onMove}
          />
          <p className="hint">Choose an item, then click a face. Drag arrows to resize. Left mouse rotates, wheel zooms.</p>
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
              Pattern accuracy: this version shows a box you can resize. It is not a finished sewing
              pattern. Check every measurement before you cut fabric.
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
