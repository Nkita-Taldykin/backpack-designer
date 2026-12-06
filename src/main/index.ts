import { app, BrowserWindow, dialog, ipcMain, Menu, type OpenDialogOptions, type SaveDialogOptions } from 'electron'
import { existsSync } from 'node:fs'
import { readFile, writeFile } from 'node:fs/promises'
import path from 'node:path'
import type { MenuAction, ReferenceKind } from '../shared/desktop'
import { readReferenceFile } from './references'

let currentPath: string | null = null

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
      submenu: [{ label: 'About', click: () => sendMenuAction('about') }],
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
