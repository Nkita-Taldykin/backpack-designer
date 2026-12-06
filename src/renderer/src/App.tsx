import { useCallback, useEffect, useRef, useState } from 'react'
import {
  contourSizeCm,
  createDefaultProject,
  createTemplate,
  parseProjectJson,
  ProjectFileError,
  resizeProduct,
  serializeProject,
  volumeLiters,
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

export function App() {
  const [project, setProject] = useState<ProjectFile>(() => createDefaultProject())
  const [filePath, setFilePath] = useState<string | null>(null)
  const [themeChoice, setThemeChoice] = useState<ThemeChoice>(() => readStoredTheme())
  const [resolvedTheme, setResolvedTheme] = useState<'light' | 'dark'>('light')
  const [aboutOpen, setAboutOpen] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const projectRef = useRef(project)
  projectRef.current = project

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
      setProject(loaded)
      setFilePath(result.filePath)
      await window.desktop.setPath(result.filePath)
      setError(null)
    } catch (caught) {
      const message = caught instanceof ProjectFileError ? caught.message : 'Could not open this project.'
      setError(message)
    }
  }, [])

  const createNew = useCallback(async () => {
    setProject(createDefaultProject())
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
    if (!aboutOpen) return
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setAboutOpen(false)
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [aboutOpen])

  const { widthCm, heightCm, depthCm } = project.product
  const liters = volumeLiters(widthCm, heightCm, depthCm)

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
                  setProject((current) => ({ ...current, product: createTemplate(template.id) }))
                  setError(null)
                }}
              >
                {template.label}
              </button>
            ))}
          </div>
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
                </li>
              )
            })}
          </ul>
        </aside>
        <div className="viewport">
          {error ? <p className="banner">{error}</p> : null}
          <BackpackScene
            project={project}
            theme={resolvedTheme}
            onWidth={(width) =>
              setProject((current) => ({ ...current, product: resizeProduct(current.product, { widthCm: width }) }))
            }
            onHeight={(height) =>
              setProject((current) => ({ ...current, product: resizeProduct(current.product, { heightCm: height }) }))
            }
            onDepth={(depth) =>
              setProject((current) => ({ ...current, product: resizeProduct(current.product, { depthCm: depth }) }))
            }
          />
          <p className="hint">Drag the colored arrows. Left mouse rotates the view, wheel zooms.</p>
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
