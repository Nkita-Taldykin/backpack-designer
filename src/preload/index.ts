import { contextBridge, ipcRenderer, type IpcRendererEvent } from 'electron'
import type { DesktopApi, MenuAction } from '../shared/desktop'

const desktop: DesktopApi = {
  openProject: () => ipcRenderer.invoke('project:open'),
  saveProject: (content, saveAs) => ipcRenderer.invoke('project:save', content, saveAs),
  setPath: (filePath) => ipcRenderer.invoke('project:set-path', filePath),
  setTitle: (title) => ipcRenderer.invoke('window:set-title', title),
  pickPhoto: () => ipcRenderer.invoke('reference:pick-photo'),
  pickModel: () => ipcRenderer.invoke('reference:pick-model'),
  readReference: (kind, filePath) => ipcRenderer.invoke('reference:read', kind, filePath),
  onMenuAction: (callback) => {
    const listener = (_event: IpcRendererEvent, action: MenuAction) => {
      callback(action)
    }
    ipcRenderer.on('menu:action', listener)
    return () => {
      ipcRenderer.removeListener('menu:action', listener)
    }
  },
}

contextBridge.exposeInMainWorld('desktop', desktop)
