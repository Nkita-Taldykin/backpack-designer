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

export type DesktopApi = {
  openProject: () => Promise<OpenResult>
  saveProject: (content: string, saveAs: boolean) => Promise<SaveResult>
  setPath: (filePath: string | null) => Promise<void>
  setTitle: (title: string) => Promise<void>
  onMenuAction: (callback: (action: MenuAction) => void) => () => void
}
