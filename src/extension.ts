import * as vscode from 'vscode'
import { parseProblemRef, UnsupportedJudgeError, type ProblemRef } from './core/problemRef'
import { Boj } from './judges/boj'
import type { Problem } from './judges/types'
import { DefaultLanguages, getLanguage, mergeLanguages, type LanguageDef } from './languages/registry'
import { loadProblem } from './workspace/cache'
import { ensureProblemFile, findExistingProblemFile } from './workspace/files'
import { DoctorPanel } from './ui/doctorPanel'
import { ProblemPanel, type PanelHooks, type PanelTarget } from './ui/problemPanel'
import { parseAuthHeader, setSolvedAcAuth } from './solvedac/client'
import { createSession, type Session } from './ui/session'
import { SidebarProvider } from './ui/sidebar'

let context: vscode.ExtensionContext
let statusBar: vscode.StatusBarItem
let sidebar: SidebarProvider
let session: Session

export function activate(ctx: vscode.ExtensionContext): void {
  context = ctx
  statusBar = vscode.window.createStatusBarItem(vscode.StatusBarAlignment.Left, 100)
  statusBar.text = '$(sync~spin) 예제 실행 중'
  sidebar = new SidebarProvider(workspaceRoot)
  session = createSession({
    context: ctx,
    languages,
    timeMultiplier: () => config().get<number>('timeMultiplier', 2),
    root: workspaceRoot,
    openProblem: (ref) => openProblemCommand(ref),
  })
  const guard = (fn: (...args: never[]) => Promise<unknown>) => async (...args: never[]) => {
    try {
      await fn(...args)
    } catch (err) {
      void vscode.window.showErrorMessage(`PS Trail : ${err instanceof Error ? err.message : String(err)}`)
    }
  }
  ctx.subscriptions.push(
    vscode.commands.registerCommand('psTrail.publishDraft', guard((uri?: vscode.Uri) => session.publishDraft(uri))),
    vscode.commands.registerCommand('psTrail.searchSolved', guard(() => session.searchSolved())),
    vscode.commands.registerCommand('psTrail.setSolvedAcKey', guard(async () => {
      const key = await vscode.window.showInputBox({
        title: 'solved.ac API 키',
        prompt: 'backstage.solved.ac 에서 받은 키. SecretStorage에만 저장합니다. 비우고 Enter면 지웁니다',
        password: true,
        ignoreFocusOut: true,
      })
      if (key === undefined) return
      if (key.trim()) await ctx.secrets.store(SolvedSecret, key.trim())
      else await ctx.secrets.delete(SolvedSecret)
      await applySolvedAuth()
      void vscode.window.showInformationMessage(key.trim() ? 'PS Trail : solved.ac API 키를 저장했습니다' : 'PS Trail : solved.ac API 키를 지웠습니다')
    })),
    vscode.workspace.onDidChangeConfiguration((event) => {
      if (event.affectsConfiguration('psTrail.solvedAcAuthHeader')) void applySolvedAuth()
    }),
    vscode.commands.registerCommand('psTrail.setAnthropicKey', guard(async () => {
      const key = await vscode.window.showInputBox({ title: 'Anthropic API 키', prompt: 'SecretStorage에만 저장합니다', password: true, ignoreFocusOut: true })
      if (key?.trim()) {
        await ctx.secrets.store('psTrail.anthropicKey', key.trim())
        void vscode.window.showInformationMessage('PS Trail : Anthropic API 키를 저장했습니다')
      }
    })),
  )
  ctx.subscriptions.push(
    statusBar,
    vscode.window.registerTreeDataProvider('psTrail.home', sidebar),
    vscode.commands.registerCommand('psTrail.openProblem', (input?: string) => openProblemCommand(input)),
    vscode.commands.registerCommand('psTrail.doctor', () => DoctorPanel.show(ctx, languageConfig)),
    vscode.commands.registerCommand('psTrail.refreshSidebar', () => sidebar.refresh()),
    vscode.workspace.onDidChangeConfiguration((event) => {
      if (event.affectsConfiguration('psTrail.languages')) reportLanguageProblems()
    }),
  )
  reportLanguageProblems()
  void applySolvedAuth()
}

export function deactivate(): void {}

const SolvedSecret = 'psTrail.solvedAcKey'

async function applySolvedAuth(): Promise<void> {
  const key = await context.secrets.get(SolvedSecret)
  const template = config().get<string>('solvedAcAuthHeader', 'Authorization: Bearer {key}')
  setSolvedAcAuth(key ? parseAuthHeader(template, key) : undefined)
}

function config() {
  return vscode.workspace.getConfiguration('psTrail')
}

function languageConfig(): { Languages: LanguageDef[], Problems: string[] } {
  return mergeLanguages(DefaultLanguages, config().get<unknown>('languages'))
}

function languages(): LanguageDef[] {
  return languageConfig().Languages
}

function reportLanguageProblems(): void {
  const { Problems } = languageConfig()
  if (Problems.length > 0) {
    void vscode.window.showWarningMessage(`PS Trail : psTrail.languages 설정 ${Problems.length}개 항목을 건너뜁니다. ${Problems[0]}`)
  }
}

function templateDir(): string | undefined {
  return config().get<string>('templateDir') || undefined
}

const hooks: PanelHooks = {
  Languages: languages,
  timeMultiplier: () => config().get<number>('timeMultiplier', 2),
  switchLanguage,
  setRunning: (running) => (running ? statusBar.show() : statusBar.hide()),
  trailView: (target) => session.trailView(target),
  tierLabel: (target) => session.tierLabel(target),
  submit: (panel) => session.submit(panel),
  hint: (panel) => session.hint(panel),
  memo: (panel, text) => session.memo(panel, text),
  runCustom: (panel, input, expected) => session.runCustom(panel, input, expected),
  makeDraft: (panel) => session.makeDraft(panel),
}

function workspaceRoot(): string | undefined {
  const active = vscode.window.activeTextEditor?.document.uri
  const folder = (active && vscode.workspace.getWorkspaceFolder(active)) ?? vscode.workspace.workspaceFolders?.[0]
  return folder?.uri.fsPath
}

// 활성 에디터 파일 이름이 문제 번호면 입력창 기본값으로
function defaultInput(): string {
  const file = vscode.window.activeTextEditor?.document.uri.fsPath
  if (!file) return ''
  try {
    const ref = parseProblemRef(file)
    return ref ? ref.id : ''
  } catch {
    return ''
  }
}

function tryParse(text: string): { ref?: ProblemRef, error?: string } {
  try {
    const ref = parseProblemRef(text)
    return ref ? { ref } : { error: '문제 번호를 읽지 못했습니다 (예 : 1000, B1000)' }
  } catch (err) {
    if (err instanceof UnsupportedJudgeError) return { error: err.message }
    throw err
  }
}

async function openProblemCommand(given?: string): Promise<void> {
  const root = workspaceRoot()
  if (!root) {
    void vscode.window.showErrorMessage('PS Trail : 먼저 작업 폴더를 여세요.')
    return
  }

  const input = typeof given === 'string' && given !== '' ? given : await vscode.window.showInputBox({
    title: 'PS Trail : 문제 열기',
    prompt: '문제 번호 (예 : 1000, B1000)',
    value: defaultInput(),
    validateInput: (text) => (text.trim() === '' ? undefined : tryParse(text).error),
  })
  if (input === undefined || input.trim() === '') return

  const { ref, error } = tryParse(input)
  if (!ref) {
    void vscode.window.showErrorMessage(`PS Trail : ${error}`)
    return
  }

  let problem: Problem
  try {
    const result = await vscode.window.withProgress(
      { location: vscode.ProgressLocation.Window, title: `PS Trail : ${ref.id} 불러오는 중` },
      () => loadProblem({
        root,
        ref,
        fetchProblem: (id) => Boj.fetchProblem(id),
        onUpdate: (fresh) => ProblemPanel.active?.updateProblem(fresh),
        onRefreshError: () => {
          // 캐시로 보여 주는 중이므로 조용히 넘어간다
        },
      }),
    )
    problem = result.problem
  } catch (err) {
    void vscode.window.showErrorMessage(`PS Trail : ${err instanceof Error ? err.message : String(err)}`)
    return
  }

  const preferred = config().get<string>('defaultLanguage', 'cpp')
  const existing = findExistingProblemFile(root, ref, languages(), preferred)
  const lang = existing?.lang ?? getLanguage(preferred, languages()) ?? languages()[0]
  const file = existing?.path ?? (await ensureProblemFile(root, ref, lang, templateDir())).path

  await showTarget({ root, problem, file, lang })
  sidebar.refresh()
}

async function showTarget(target: PanelTarget): Promise<void> {
  const document = await vscode.workspace.openTextDocument(target.file)
  await vscode.window.showTextDocument(document, { viewColumn: vscode.ViewColumn.One, preview: false })
  ProblemPanel.show(context, target, hooks)
}

async function switchLanguage(target: PanelTarget, langId: string): Promise<void> {
  const lang = getLanguage(langId, languages())
  if (!lang || lang.id === target.lang.id) return
  const { path: file } = await ensureProblemFile(target.root, target.problem, lang, templateDir())
  await showTarget({ ...target, file, lang })
}

