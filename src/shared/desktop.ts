export type MenuAction =
  | 'new'
  | 'open'
  | 'save'
  | 'save-as'
  | 'theme-light'
  | 'theme-dark'
  | 'theme-system'
  | 'about'
  | 'help'
  | 'close-request'
  | 'export-pdf'
  | 'export-excel'
  | 'export-png'
  | 'export-glb'

export type SaveFilter = { name: string; extensions: string[] }

export type OpenResult =
  | { ok: true; filePath: string; content: string }
  | { ok: false; canceled: true }
  | { ok: false; error: string }

export type SaveResult =
  | { ok: true; filePath: string }
  | { ok: false; canceled: true }
  | { ok: false; error: string }

export type ReferenceKind = 'photo' | 'silhouette'

export type ReferenceResource = {
  name: string
  bytes: Uint8Array
}

export type ReferenceFile = {
  filePath: string
  name: string
  bytes: Uint8Array
  resources: ReferenceResource[]
}

export type ReferenceResult =
  | { ok: true; file: ReferenceFile }
  | { ok: false; canceled: true }
  | { ok: false; error: string }

export type DesktopApi = {
  openProject: () => Promise<OpenResult>
  saveProject: (content: string, saveAs: boolean) => Promise<SaveResult>
  setPath: (filePath: string | null) => Promise<void>
  setTitle: (title: string) => Promise<void>
  pickPhoto: () => Promise<ReferenceResult>
  pickModel: () => Promise<ReferenceResult>
  readReference: (kind: ReferenceKind, filePath: string) => Promise<ReferenceResult>
  loadLibrary: () => Promise<string>
  saveLibrary: (content: string) => Promise<void>
  confirmClose: () => Promise<void>
  saveBytes: (defaultName: string, filters: SaveFilter[], bytes: Uint8Array) => Promise<SaveResult>
  saveSet: (files: { name: string; bytes: Uint8Array }[]) => Promise<SaveResult>
  exportPdf: (lines: string[]) => Promise<SaveResult>
  exportExcel: (rows: { name: string; areaM2: string; weightKg: string; cost: string; note: string }[]) => Promise<SaveResult>
  readFont: () => Promise<Uint8Array | null>
  onMenuAction: (callback: (action: MenuAction) => void) => () => void
}
