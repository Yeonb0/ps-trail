// 테스트용 최소 vscode 모듈 : activate와 사이드바가 실제로 도는지 확인하는 정도만 흉내 냄
export const Registered = new Map<string, (...args: unknown[]) => unknown>()
export const TreeProviders = new Map<string, unknown>()
export const Messages: string[] = []

export class EventEmitter<T> {
  private Listeners: ((value: T) => void)[] = []
  event = (listener: (value: T) => void) => {
    this.Listeners.push(listener)
    return { dispose() {} }
  }

  fire(value: T): void {
    this.Listeners.forEach((listener) => listener(value))
  }
}

export class ThemeIcon {
  constructor(public id: string) {}
}

export enum TreeItemCollapsibleState { None = 0, Collapsed = 1, Expanded = 2 }

export class TreeItem {
  iconPath?: unknown
  command?: unknown
  tooltip?: string
  description?: string
  contextValue?: string
  constructor(public label: string, public collapsibleState = TreeItemCollapsibleState.None) {}
}

export enum StatusBarAlignment { Left = 1, Right = 2 }
export enum ViewColumn { Active = -1, One = 1, Two = 2 }
export enum ProgressLocation { Window = 10 }

const configValues: Record<string, unknown> = {}
export function setConfig(key: string, value: unknown): void {
  configValues[key] = value
}

export const workspace = {
  workspaceFolders: undefined as { uri: { fsPath: string } }[] | undefined,
  textDocuments: [],
  getWorkspaceFolder: () => undefined,
  getConfiguration: () => ({
    get: <T>(key: string, fallback?: T) => (key in configValues ? configValues[key] : fallback) as T,
  }),
  onDidChangeConfiguration: () => ({ dispose() {} }),
}

export const window = {
  activeTextEditor: undefined,
  terminals: [],
  createStatusBarItem: () => ({ text: '', show() {}, hide() {}, dispose() {} }),
  registerTreeDataProvider: (id: string, provider: unknown) => {
    TreeProviders.set(id, provider)
    return { dispose() {} }
  },
  showInformationMessage: (message: string) => { Messages.push(message) },
  showWarningMessage: (message: string) => { Messages.push(message) },
  showErrorMessage: (message: string) => { Messages.push(message) },
}

export const commands = {
  registerCommand: (id: string, fn: (...args: unknown[]) => unknown) => {
    Registered.set(id, fn)
    return { dispose() {} }
  },
}

export const Uri = {
  joinPath: (base: { fsPath: string }, ...parts: string[]) => ({ fsPath: [base.fsPath, ...parts].join('/') }),
  file: (fsPath: string) => ({ fsPath }),
}

export class ThemeColor {
  constructor(public id: string) {}
}

export enum OverviewRulerLane { Left = 1, Center = 2, Right = 4, Full = 7 }
;(window as Record<string, unknown>).createTextEditorDecorationType = () => ({ dispose() {} })
;(workspace as Record<string, unknown>).onDidSaveTextDocument = () => ({ dispose() {} })
export class WorkspaceEdit {}
export class Range {}
export const EndOfLine = { LF: 1, CRLF: 2 }
;(window as Record<string, unknown>).setStatusBarMessage = () => ({ dispose() {} })

// 웹뷰 패널 흉내 : html과 보낸 메시지를 모은다
export const Panels: { html: string, Posted: unknown[], title: string }[] = []
;(window as Record<string, unknown>).createWebviewPanel = (_id: string, title: string) => {
  const record = { html: '', Posted: [] as unknown[], title }
  Panels.push(record)
  const webview = {
    cspSource: 'vscode-webview:',
    asWebviewUri: (uri: { fsPath: string }) => ({ toString: () => `webview:${uri.fsPath}` }),
    onDidReceiveMessage: () => ({ dispose() {} }),
    postMessage: async (m: unknown) => { record.Posted.push(m); return true },
    get html() { return record.html },
    set html(value: string) { record.html = value },
  }
  return {
    webview,
    get title() { return record.title },
    set title(value: string) { record.title = value },
    reveal() {},
    dispose() {},
    onDidDispose: () => ({ dispose() {} }),
  }
}
;(window as Record<string, unknown>).registerWebviewPanelSerializer = () => ({ dispose() {} })
;(window as Record<string, unknown>).createOutputChannel = () => ({ appendLine() {}, show() {}, dispose() {} })
;(workspace as Record<string, unknown>).getConfiguration = () => ({
  get: <T>(key: string, fallback?: T) => (key in configValues ? configValues[key] : fallback) as T,
  update: async () => {},
})
