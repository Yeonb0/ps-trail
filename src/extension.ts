import { existsSync } from 'node:fs'
import { mkdir, readFile, rename, writeFile } from 'node:fs/promises'
import * as path from 'node:path'
import * as vscode from 'vscode'
import { parseProblemRef, UnsupportedJudgeError, type ProblemRef } from './core/problemRef'
import { Boj } from './judges/boj'
import type { Problem } from './judges/types'
import { DefaultLanguages, getLanguage, mergeLanguages, type LanguageDef } from './languages/registry'
import { loadProblem } from './workspace/cache'
import { tierOf } from './solvedac/client'
import { loadTrail } from './trail/store'
import { ensureProblemDoc, ensureProblemFile, findExistingProblemFile, findProblemFolder, legacyFolder, problemFolder, tierFolderName } from './workspace/files'
import { DoctorPanel } from './ui/doctorPanel'
import { ProblemPanel, type PanelHooks, type PanelTarget } from './ui/problemPanel'
import { checkSolvedConnection, parseAuthHeader, setSolvedAcApiBase, setSolvedAcAuth } from './solvedac/client'
import { buildAuthorizeUrl, createPkce, createState, DefaultOAuth, exchangeCode, needsRefresh, refreshToken, waitForCallback, type OAuthConfig, type Token } from './solvedac/oauth'
import { createSession, resetSolvedMemo, solvedLog, solvedMeta, type Session } from './ui/session'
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
      if (event.affectsConfiguration('psTrail.solvedAcAuthHeader') || event.affectsConfiguration('psTrail.solvedAcApiBase')) void applySolvedAuth()
      if (event.affectsConfiguration('psTrail.solvedAcClientId')) void context.globalState.update('solvedAcSecretAsked', false)
    }),
    vscode.commands.registerCommand('psTrail.loginSolvedAc', guard(loginSolvedAc)),
    vscode.commands.registerCommand('psTrail.logoutSolvedAc', guard(async () => {
      await context.secrets.delete(TokenSecret)
      await applySolvedAuth()
      void vscode.window.showInformationMessage('PS Trail : solved.ac에서 로그아웃했습니다')
    })),
    vscode.commands.registerCommand('psTrail.checkSolvedAc', guard(async () => {
      await applySolvedAuth()
      const result = await vscode.window.withProgress({ location: vscode.ProgressLocation.Notification, title: 'solved.ac 연결 확인 중' }, () => checkSolvedConnection())
      const log = solvedLog()
      log.appendLine(`[${new Date().toLocaleTimeString()}] 연결 확인 : ${result.url}`)
      const mode = (await context.secrets.get(TokenSecret)) ? 'OAuth 로그인' : (await context.secrets.get(SolvedSecret)) ? '예전 API 키 (로그인 안 됨)' : '없음 (로그인 안 됨)'
      log.appendLine(`  인증 : ${mode} → ${result.message}`)
      log.show(true)
      const text = `solved.ac ${result.ok ? '연결됨' : '연결 실패'} (인증 : ${mode}) : ${result.message}${mode.includes('로그인 안 됨') ? ' → PS Trail : solved.ac 로그인 을 실행하세요' : ''}`
      if (result.ok) void vscode.window.showInformationMessage(text)
      else void vscode.window.showErrorMessage(text)
    })),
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
    vscode.window.registerWebviewPanelSerializer('psTrail.problem', {
      async deserializeWebviewPanel(panel: vscode.WebviewPanel, state: unknown) {
        const ref = (state as { ref?: string } | undefined)?.ref
        if (!ref) {
          panel.dispose()
          return
        }
        await openProblemCommand(ref, panel)
        // 문제를 못 열었으면 빈 탭을 남기지 않는다
        if (!ProblemPanel.active?.owns(panel)) panel.dispose()
      },
    }),
    vscode.workspace.onDidSaveTextDocument((document) => {
      const panel = ProblemPanel.active
      if (panel && path.normalize(document.uri.fsPath) === path.normalize(panel.currentTarget.doc)) void panel.refreshTrail()
    }),
  )
  reportLanguageProblems()
  void applySolvedAuth()
}

export function deactivate(): void {}

const SolvedSecret = 'psTrail.solvedAcKey'

const TokenSecret = 'psTrail.solvedAcToken'
const ClientSecretKey = 'psTrail.solvedAcClientSecret'
// OAuth 로그인 뒤 기본 API 주소 (토큰 엔드포인트가 v4라서 v4로 둔다. 다르면 psTrail.solvedAcApiBase)
const OAuthApiBase = 'https://solved.ac/api/v4'

async function oauthConfig(): Promise<OAuthConfig> {
  const c = config()
  return {
    clientId: c.get<string>('solvedAcClientId', ''),
    clientSecret: (await context.secrets.get(ClientSecretKey)) || undefined,
    authorizeUrl: c.get<string>('solvedAcAuthorizeUrl', '') || DefaultOAuth.authorizeUrl,
    tokenUrl: c.get<string>('solvedAcTokenUrl', '') || DefaultOAuth.tokenUrl,
    redirectUri: c.get<string>('solvedAcRedirectUri', '') || DefaultOAuth.redirectUri,
    scope: c.get<string>('solvedAcScope', '') || undefined,
  }
}

async function loadToken(): Promise<Token | undefined> {
  const raw = await context.secrets.get(TokenSecret)
  if (!raw) return undefined
  try {
    let token = JSON.parse(raw) as Token
    if (needsRefresh(token)) {
      token = await refreshToken(await oauthConfig(), token)
      await context.secrets.store(TokenSecret, JSON.stringify(token))
    }
    return token
  } catch (err) {
    solvedLog().appendLine(`[${new Date().toLocaleTimeString()}] solved.ac 토큰 갱신 실패 : ${err instanceof Error ? err.message : String(err)}`)
    return undefined
  }
}

// OAuth 토큰이 있으면 그것을, 없으면 예전 API 키 설정을 쓴다
async function applySolvedAuth(): Promise<void> {
  const token = await loadToken()
  const base = config().get<string>('solvedAcApiBase', '')
  if (token) {
    setSolvedAcAuth({ name: 'Authorization', value: `${token.tokenType === 'bearer' ? 'Bearer' : token.tokenType} ${token.accessToken}` })
    setSolvedAcApiBase(base || OAuthApiBase)
  } else {
    const key = await context.secrets.get(SolvedSecret)
    const template = config().get<string>('solvedAcAuthHeader', 'Authorization: Bearer {key}')
    setSolvedAcAuth(key ? parseAuthHeader(template, key) : undefined)
    setSolvedAcApiBase(base)
  }
  resetSolvedMemo()
}

async function loginSolvedAc(): Promise<void> {
  const c = config()
  if (!c.get<string>('solvedAcClientId', '')) {
    const id = await vscode.window.showInputBox({ title: 'solved.ac Client ID', prompt: 'backstage.solved.ac 에서 등록한 앱의 Client ID', ignoreFocusOut: true })
    if (!id?.trim()) return
    await c.update('solvedAcClientId', id.trim(), vscode.ConfigurationTarget.Global)
  }
  if (!context.globalState.get<boolean>('solvedAcSecretAsked')) {
    const secret = await vscode.window.showInputBox({
      title: 'solved.ac Client Secret', prompt: '앱에 Client Secret이 있으면 붙여 넣으세요 (SecretStorage에만 저장). 없으면 비우고 Enter',
      password: true, ignoreFocusOut: true,
    })
    if (secret === undefined) return
    if (secret.trim()) await context.secrets.store(ClientSecretKey, secret.trim())
    await context.globalState.update('solvedAcSecretAsked', true)
  }
  const oauth = await oauthConfig()
  const { verifier, challenge } = createPkce()
  const state = createState()
  const waiting = waitForCallback(oauth.redirectUri, state)
  await vscode.env.openExternal(vscode.Uri.parse(buildAuthorizeUrl(oauth, state, challenge)))
  const token = await vscode.window.withProgress(
    { location: vscode.ProgressLocation.Notification, title: `브라우저에서 solved.ac 로그인을 마치세요 (리디렉션 : ${oauth.redirectUri})`, cancellable: true },
    async (_, cancel) => {
      cancel.onCancellationRequested(() => waiting.close())
      const { code } = await waiting.result
      return exchangeCode(oauth, code, verifier)
    },
  )
  await context.secrets.store(TokenSecret, JSON.stringify(token))
  await applySolvedAuth()
  const result = await checkSolvedConnection()
  solvedLog().appendLine(`[${new Date().toLocaleTimeString()}] 로그인 후 확인 : ${result.url} → ${result.message}`)
  if (result.ok) void vscode.window.showInformationMessage(`PS Trail : solved.ac 로그인 완료. ${result.message}`)
  else void vscode.window.showWarningMessage(`PS Trail : 로그인은 됐지만 문제 정보를 받지 못했습니다 : ${result.message}. API 주소 (psTrail.solvedAcApiBase) 를 문서와 맞춰 주세요`)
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

async function openProblemCommand(given?: string, restoreInto?: vscode.WebviewPanel): Promise<void> {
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

  // 문제 폴더 : 이미 있으면 그대로 (티어가 바뀌어도 옮기지 않음), 없으면 solved.ac 티어로, 모르면 물어본다
  const meta = await solvedMeta(root, ref.id)
  let folder = await findProblemFolder(root, ref)
  // 티어를 몰라 Unrated에 넣었던 문제는, 이제 티어를 알면 제자리로 옮긴다 (티어가 바뀐 경우는 옮기지 않음)
  if (folder && meta && path.basename(path.dirname(folder)) === 'Unrated' && tierFolderName(meta.level) !== 'Unrated') {
    folder = await moveOutOfUnrated(folder, problemFolder(root, ref, tierFolderName(meta.level)), tierOf(meta.level)?.label)
  }
  if (!folder) {
    const tierFolder = meta ? tierFolderName(meta.level) : await askTierFolder(ref.id)
    if (!tierFolder) return
    folder = problemFolder(root, ref, tierFolder)
  }

  const preferred = config().get<string>('defaultLanguage', 'cpp')
  const existing = findExistingProblemFile([folder, legacyFolder(root, ref)], ref, languages(), preferred)
  const lang = existing?.lang ?? getLanguage(preferred, languages()) ?? languages()[0]
  const file = existing?.path ?? (await ensureProblemFile(folder, ref, lang, templateDir())).path
  const trail = await loadTrail(root, ref)
  const doc = await ensureProblemDoc(folder, problem, {
    tierLabel: meta ? tierOf(meta.level)?.label : folderTierLabel(folder),
    Tags: meta?.tags.map((t) => t.name),
  }, trail.memo)

  const target = { root, problem, file, lang, folder, doc }
  if (restoreInto) {
    ProblemPanel.restore(context, restoreInto, target, hooks)
    return
  }
  await showTarget(target)
  sidebar.refresh()
}

async function moveOutOfUnrated(from: string, to: string, tierLabel?: string): Promise<string> {
  if (existsSync(to)) return from
  try {
    await mkdir(path.dirname(to), { recursive: true })
    await rename(from, to)
  } catch {
    return from
  }
  // 열려 있던 편집기 탭은 옛 경로라 닫는다
  for (const tab of vscode.window.tabGroups.all.flatMap((g) => g.tabs)) {
    const uri = (tab.input as { uri?: vscode.Uri } | undefined)?.uri
    if (uri && path.normalize(uri.fsPath).startsWith(path.normalize(from) + path.sep)) await vscode.window.tabGroups.close(tab)
  }
  if (tierLabel) {
    const readme = path.join(to, 'README.md')
    try {
      const text = await readFile(readme, 'utf8')
      await writeFile(readme, text.replace(/^# \[Unrated \//, `# [${tierLabel} /`))
    } catch {
      // README가 없으면 넘어간다
    }
  }
  void vscode.window.showInformationMessage(`PS Trail : 티어를 알게 되어 ${path.basename(path.dirname(to))} 폴더로 옮겼습니다`)
  return to
}

// 폴더 이름 (Gold1) → 표시용 (Gold I)
function folderTierLabel(folder: string): string | undefined {
  const match = /[\\/](Bronze|Silver|Gold|Platinum|Diamond|Ruby)([1-5])[\\/][^\\/]+$/.exec(folder)
  return match ? `${match[1]} ${['', 'I', 'II', 'III', 'IV', 'V'][Number(match[2])]}` : undefined
}

// solved.ac에서 티어를 못 가져왔을 때 한 번만 묻는다
async function askTierFolder(id: string): Promise<string | undefined> {
  const Items = [...Array.from({ length: 30 }, (_, i) => tierFolderName(i + 1)).reverse(), 'Unrated']
  return vscode.window.showQuickPick(Items, {
    title: `BOJ ${id} 의 티어를 고르세요 (solved.ac에서 가져오지 못했습니다)`,
    placeHolder: '문제 폴더 BOJ/<티어>/<번호>/ 에 쓰입니다. 나중에 티어가 바뀌어도 폴더는 옮기지 않습니다',
    ignoreFocusOut: true,
  })
}

async function showTarget(target: PanelTarget): Promise<void> {
  const document = await vscode.workspace.openTextDocument(target.file)
  await vscode.window.showTextDocument(document, { viewColumn: vscode.ViewColumn.One, preview: false })
  ProblemPanel.show(context, target, hooks)
}

async function switchLanguage(target: PanelTarget, langId: string): Promise<void> {
  const lang = getLanguage(langId, languages())
  if (!lang || lang.id === target.lang.id) return
  const { path: file } = await ensureProblemFile(target.folder, target.problem, lang, templateDir())
  await showTarget({ ...target, file, lang })
}

