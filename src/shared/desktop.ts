export type MenuAction =
  | 'new'
  | 'open'
  | 'save'
  | 'save-as'
  | 'theme-light'
  | 'theme-dark'
  | 'theme-system'
  | 'about'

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
  onMenuAction: (callback: (action: MenuAction) => void) => () => void
}
