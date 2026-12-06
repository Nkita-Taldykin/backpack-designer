import { app, BrowserWindow, dialog, ipcMain, Menu, type OpenDialogOptions, type SaveDialogOptions } from 'electron'
import { existsSync } from 'node:fs'
import { mkdir, readFile, writeFile } from 'node:fs/promises'
import path from 'node:path'
import type { MenuAction, ReferenceKind, SaveFilter } from '../shared/desktop'
import { pdfFromLines, workbookFromRows, type SheetRow } from './documents'
import { readReferenceFile } from './references'

let currentPath: string | null = null
let allowClose = false

function sendMenuAction(action: MenuAction): void {
  const window = BrowserWindow.getAllWindows()[0]
  if (!window || window.isDestroyed()) return
  window.webContents.send('menu:action', action)
}

function buildMenu(): Menu {
  return Menu.buildFromTemplate([
    {
      label: 'File',
      submenu: [
        { label: 'New', accelerator: 'CmdOrCtrl+N', click: () => sendMenuAction('new') },
        { label: 'Open', accelerator: 'CmdOrCtrl+O', click: () => sendMenuAction('open') },
        { type: 'separator' },
        { label: 'Save', accelerator: 'CmdOrCtrl+S', click: () => sendMenuAction('save') },
        { label: 'Save As', accelerator: 'CmdOrCtrl+Shift+S', click: () => sendMenuAction('save-as') },
        { type: 'separator' },
        { label: 'Export PDF', click: () => sendMenuAction('export-pdf') },
        { label: 'Export Excel', click: () => sendMenuAction('export-excel') },
        { label: 'Export PNG views', click: () => sendMenuAction('export-png') },
        { label: 'Export GLB', click: () => sendMenuAction('export-glb') },
        { type: 'separator' },
        { role: 'quit' },
      ],
    },
    {
      label: 'View',
      submenu: [
        { label: 'Light theme', click: () => sendMenuAction('theme-light') },
        { label: 'Dark theme', click: () => sendMenuAction('theme-dark') },
        { label: 'System theme', click: () => sendMenuAction('theme-system') },
      ],
    },
    {
      label: 'Help',
      submenu: [
        { label: 'How to use', click: () => sendMenuAction('help') },
        { label: 'About', click: () => sendMenuAction('about') },
      ],
    },
  ])
}

function preloadScript(): string {
  const js = path.join(__dirname, '../preload/index.js')
  const mjs = path.join(__dirname, '../preload/index.mjs')
  return existsSync(js) ? js : mjs
}

function focusedWindow(): BrowserWindow | undefined {
  return BrowserWindow.getFocusedWindow() ?? undefined
}

function isAllowedNavigation(url: string): boolean {
  return url.startsWith('file:') || url.startsWith('http://localhost') || url.startsWith('http://127.0.0.1')
}

function windowIcon(): string | undefined {
  const candidates = [
    path.join(process.cwd(), 'build/icon.ico'),
    path.join(app.getAppPath(), 'build/icon.ico'),
  ]
  return candidates.find((file) => existsSync(file))
}

function createWindow(): void {
  const window = new BrowserWindow({
    width: 1100,
    height: 760,
    minWidth: 860,
    minHeight: 600,
    show: false,
    title: 'Backpack Designer',
    backgroundColor: '#1a1c1e',
    icon: windowIcon(),
    webPreferences: {
      preload: preloadScript(),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
    },
  })

  window.webContents.setWindowOpenHandler(() => ({ action: 'deny' }))

  window.webContents.on('will-navigate', (event, url) => {
    if (!isAllowedNavigation(url)) {
      event.preventDefault()
    }
  })

  window.on('ready-to-show', () => {
    window.show()
  })

  window.on('close', (event) => {
    if (allowClose) {
      allowClose = false
      return
    }
    event.preventDefault()
    window.webContents.send('menu:action', 'close-request')
  })

  if (process.env.ELECTRON_RENDERER_URL) {
    void window.loadURL(process.env.ELECTRON_RENDERER_URL)
  } else {
    void window.loadFile(path.join(__dirname, '../renderer/index.html'))
  }
}

function registerIpc(): void {
  ipcMain.handle('project:set-path', (_event, filePath: unknown) => {
    currentPath = typeof filePath === 'string' && filePath.length > 0 ? filePath : null
  })

  ipcMain.handle('window:set-title', (event, title: unknown) => {
    if (typeof title !== 'string') return
    BrowserWindow.fromWebContents(event.sender)?.setTitle(title)
  })

  ipcMain.handle('project:open', async () => {
    const options: OpenDialogOptions = {
      title: 'Open project',
      filters: [{ name: 'Backpack project', extensions: ['json'] }],
      properties: ['openFile'],
    }
    const parent = focusedWindow()
    const result = parent ? await dialog.showOpenDialog(parent, options) : await dialog.showOpenDialog(options)
    if (result.canceled || !result.filePaths[0]) {
      return { ok: false, canceled: true }
    }
    try {
      const content = await readFile(result.filePaths[0], 'utf8')
      return { ok: true, filePath: result.filePaths[0], content }
    } catch (error) {
      const message = error instanceof Error ? error.message : 'Could not read the file.'
      return { ok: false, error: message }
    }
  })

  ipcMain.handle('project:save', async (_event, content: unknown, saveAs: unknown) => {
    if (typeof content !== 'string') {
      return { ok: false, error: 'Nothing to save.' }
    }
    let target = saveAs === true ? null : currentPath
    if (!target) {
      const options: SaveDialogOptions = {
        title: 'Save project',
        defaultPath: 'backpack.json',
        filters: [{ name: 'Backpack project', extensions: ['json'] }],
      }
      const parent = focusedWindow()
      const result = parent ? await dialog.showSaveDialog(parent, options) : await dialog.showSaveDialog(options)
      if (result.canceled || !result.filePath) {
        return { ok: false, canceled: true }
      }
      target = result.filePath.toLowerCase().endsWith('.json') ? result.filePath : `${result.filePath}.json`
    }
    try {
      await writeFile(target, content, 'utf8')
      currentPath = target
      return { ok: true, filePath: target }
    } catch (error) {
      const message = error instanceof Error ? error.message : 'Could not save the file.'
      return { ok: false, error: message }
    }
  })

  ipcMain.handle('reference:pick-photo', async () => pickReference('photo', 'Photo', ['png', 'jpg', 'jpeg', 'webp']))
  ipcMain.handle('reference:pick-model', async () => pickReference('silhouette', 'Model', ['glb', 'gltf', 'obj', 'stl']))

  ipcMain.handle('reference:read', async (_event, kind: unknown, filePath: unknown) => {
    if ((kind !== 'photo' && kind !== 'silhouette') || typeof filePath !== 'string') {
      return { ok: false, error: 'This file type cannot be used.' }
    }
    return readReferenceFile(kind, filePath)
  })

  ipcMain.handle('library:load', async () => {
    const file = libraryPath()
    try {
      return await readFile(file, 'utf8')
    } catch {
      return '[]'
    }
  })

  ipcMain.handle('library:save', async (_event, content: unknown) => {
    if (typeof content !== 'string') return
    const file = libraryPath()
    await mkdir(path.dirname(file), { recursive: true })
    await writeFile(file, content, 'utf8')
  })

  ipcMain.handle('window:confirm-close', (event) => {
    allowClose = true
    BrowserWindow.fromWebContents(event.sender)?.close()
  })

  ipcMain.handle('asset:font', async () => {
    const file = fontPath()
    if (!file) return null
    return new Uint8Array(await readFile(file))
  })

  ipcMain.handle('file:save-bytes', async (_event, defaultName: unknown, filters: unknown, bytes: unknown) => {
    if (typeof defaultName !== 'string' || (!(bytes instanceof Uint8Array) && !isByteList(bytes))) {
      return { ok: false, error: 'Nothing to save.' }
    }
    const data = bytes instanceof Uint8Array ? bytes : new Uint8Array(bytes as ArrayBuffer)
    return writeChosen(defaultName, readFilters(filters), data)
  })

  ipcMain.handle('file:save-set', async (_event, files: unknown) => {
    if (!Array.isArray(files)) return { ok: false, error: 'Nothing to save.' }
    const parent = focusedWindow()
    const options: OpenDialogOptions = { title: 'Choose a folder', properties: ['openDirectory', 'createDirectory'] }
    const result = parent ? await dialog.showOpenDialog(parent, options) : await dialog.showOpenDialog(options)
    if (result.canceled || !result.filePaths[0]) return { ok: false, canceled: true as const }
    const folder = result.filePaths[0]
    try {
      for (const item of files) {
        if (typeof item !== 'object' || item === null) continue
        const file = item as { name?: unknown; bytes?: unknown }
        if (typeof file.name !== 'string' || !(file.bytes instanceof Uint8Array)) continue
        const safe = path.basename(file.name).replace(/[^a-zA-Z0-9._-]/g, '')
        if (!safe) continue
        await writeFile(path.join(folder, safe), file.bytes)
      }
      return { ok: true as const, filePath: folder }
    } catch (error) {
      const message = error instanceof Error ? error.message : 'Could not save the pictures.'
      return { ok: false as const, error: message }
    }
  })

  ipcMain.handle('export:pdf', async (_event, lines: unknown) => {
    if (!Array.isArray(lines) || lines.some((line) => typeof line !== 'string')) {
      return { ok: false, error: 'The document could not be built.' }
    }
    const file = fontPath()
    if (!file) return { ok: false, error: 'The Russian font file is missing.' }
    try {
      const bytes = await pdfFromLines(lines, new Uint8Array(await readFile(file)))
      return writeChosen('ryukzak.pdf', [{ name: 'PDF', extensions: ['pdf'] }], bytes)
    } catch {
      return { ok: false, error: 'The PDF could not be written.' }
    }
  })

  ipcMain.handle('export:excel', async (_event, rows: unknown) => {
    if (!Array.isArray(rows)) return { ok: false, error: 'The sheet could not be built.' }
    const clean = rows.filter(isSheetRow)
    try {
      const bytes = await workbookFromRows(clean)
      return writeChosen('vedomost.xlsx', [{ name: 'Excel', extensions: ['xlsx'] }], bytes)
    } catch {
      return { ok: false, error: 'The Excel file could not be written.' }
    }
  })
}

function libraryPath(): string {
  return path.join(app.getPath('userData'), 'craft-library.json')
}

function fontPath(): string | null {
  const candidates = [
    path.join(process.cwd(), 'assets/fonts/NotoSans-Regular.ttf'),
    path.join(app.getAppPath(), 'assets/fonts/NotoSans-Regular.ttf'),
    path.join(process.resourcesPath, 'fonts/NotoSans-Regular.ttf'),
  ]
  return candidates.find((file) => existsSync(file)) ?? null
}

function isByteList(value: unknown): value is ArrayBuffer {
  return value instanceof ArrayBuffer
}

function isSheetRow(value: unknown): value is SheetRow {
  if (typeof value !== 'object' || value === null) return false
  const row = value as SheetRow
  return [row.name, row.areaM2, row.weightKg, row.cost, row.note].every((item) => typeof item === 'string')
}

function readFilters(value: unknown): SaveFilter[] {
  if (!Array.isArray(value)) return [{ name: 'File', extensions: ['*'] }]
  return value.flatMap((item) => {
    if (typeof item !== 'object' || item === null) return []
    const filter = item as SaveFilter
    if (typeof filter.name !== 'string' || !Array.isArray(filter.extensions)) return []
    return [{ name: filter.name, extensions: filter.extensions.filter((entry) => typeof entry === 'string') }]
  })
}

async function writeChosen(defaultName: string, filters: SaveFilter[], bytes: Uint8Array) {
  const options: SaveDialogOptions = { title: 'Save', defaultPath: defaultName, filters }
  const parent = focusedWindow()
  const result = parent ? await dialog.showSaveDialog(parent, options) : await dialog.showSaveDialog(options)
  if (result.canceled || !result.filePath) return { ok: false, canceled: true as const }
  try {
    await writeFile(result.filePath, bytes)
    return { ok: true as const, filePath: result.filePath }
  } catch (error) {
    const message = error instanceof Error ? error.message : 'Could not save the file.'
    return { ok: false as const, error: message }
  }
}

async function pickReference(kind: ReferenceKind, label: string, extensions: string[]) {
  const options: OpenDialogOptions = {
    title: kind === 'photo' ? 'Open photo' : 'Open model',
    filters: [{ name: label, extensions }],
    properties: ['openFile'],
  }
  const parent = focusedWindow()
  const result = parent ? await dialog.showOpenDialog(parent, options) : await dialog.showOpenDialog(options)
  if (result.canceled || !result.filePaths[0]) {
    return { ok: false, canceled: true }
  }
  return readReferenceFile(kind, result.filePaths[0])
}

app.whenReady().then(() => {
  Menu.setApplicationMenu(buildMenu())
  registerIpc()
  createWindow()

  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) createWindow()
  })
})

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') app.quit()
})

app.on('web-contents-created', (_event, contents) => {
  contents.on('will-navigate', (event, url) => {
    if (!isAllowedNavigation(url)) event.preventDefault()
  })
  contents.setWindowOpenHandler(() => ({ action: 'deny' }))
})
