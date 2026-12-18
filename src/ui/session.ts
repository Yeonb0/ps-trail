import { mkdir, readFile, writeFile } from 'node:fs/promises'
import * as path from 'node:path'
import * as vscode from 'vscode'
import { compareOutput } from '../core/compare'
import { withTrailingNewline } from '../core/verdict'
import { buildDraft, checkDraft, SiteRepo, SiteTiers, trialLog, type SiteTier } from '../export/draft'
import { createFilePr, draftBranch } from '../export/github'
import { SiteAlgoList, SiteAlgoSlugs } from '../export/tagMap'
import { anthropicProvider, DefaultAnthropicModel } from '../hints/anthropic'
import { requestHint, type HintProvider } from '../hints/service'
import { bojSubmitUrl, fetchBojSubmissions } from '../judges/bojStatus'
import { getLanguage, type LanguageDef } from '../languages/registry'
import { prepare, run } from '../languages/runner'
import { fetchSolvedProblem, searchSolvedProblems, SolvedAcBlockedError, solvedSearchUrl, tierOf, type SolvedProblem } from '../solvedac/client'
import { appendEvent, loadTrail, readSnapshot, saveSnapshot, updateTrail } from '../trail/store'
import type { Submission, Trail } from '../trail/types'
import { extractMemo, replaceLog, replaceMemo } from '../workspace/problemDoc'
import { trailView } from '../trail/view'
import { trackSubmission } from '../tracker/tracker'
import type { PanelTarget, ProblemPanel } from './problemPanel'

const AnthropicSecret = 'psTrail.anthropicKey'

export interface SessionDeps {
  context: vscode.ExtensionContext
  languages: () => LanguageDef[]
  timeMultiplier: () => number
  root: () => string | undefined
  openProblem: (ref: string) => Promise<void>
}

function config() {
  return vscode.workspace.getConfiguration('psTrail')
}

const now = () => new Date().toISOString()

// solved.ac 문제 정보 캐시 (.pstrail/cache/solved-<id>.json). API가 막혀 있으면 undefined
const SolvedMemo = new Map<string, SolvedProblem | null>()
// 실패한 시각 : 1분 안에는 다시 묻지 않는다 (예전에는 한 번 실패하면 VS Code를 다시 켤 때까지 다시 묻지 않았음)
const SolvedFailedAt = new Map<string, number>()
let SolvedLog: vscode.OutputChannel | undefined

export function solvedLog(): vscode.OutputChannel {
  SolvedLog ??= vscode.window.createOutputChannel('PS Trail')
  return SolvedLog
}

// API 키나 설정을 바꾸면 실패 기록을 지워 바로 다시 시도한다
export function resetSolvedMemo(): void {
  for (const [id, value] of SolvedMemo) if (value === null) SolvedMemo.delete(id)
  SolvedFailedAt.clear()
}

export async function solvedMeta(root: string, id: string): Promise<SolvedProblem | undefined> {
  const memo = SolvedMemo.get(id)
  if (memo) return memo
  if (Date.now() - (SolvedFailedAt.get(id) ?? 0) < 60_000) return undefined
  const file = path.join(root, '.pstrail', 'cache', `solved-${id}.json`)
  try {
    const cached = JSON.parse(await readFile(file, 'utf8')) as SolvedProblem
    SolvedMemo.set(id, cached)
    return cached
  } catch {
    // 아래에서 받는다
  }
  try {
    const fresh = await fetchSolvedProblem(id)
    SolvedMemo.set(id, fresh)
    await mkdir(path.dirname(file), { recursive: true })
    await writeFile(file, JSON.stringify(fresh, null, 2))
    return fresh
  } catch (err) {
    SolvedFailedAt.set(id, Date.now())
    solvedLog().appendLine(`[${new Date().toLocaleTimeString()}] solved.ac 문제 ${id} : ${err instanceof Error ? err.message : String(err)}`)
    return undefined
  }
}

// 문제 폴더 README.md를 고친다. 편집기에 열려 있으면 그 버퍼에 적용하고 저장 (관리자님이 쓰던 내용을 덮지 않게)
async function updateDoc(doc: string, change: (text: string) => string): Promise<void> {
  const document = await vscode.workspace.openTextDocument(doc)
  const before = document.getText()
  const after = change(before)
  if (after === before.replace(/\r\n/g, '\n') || after === before) return
  const edit = new vscode.WorkspaceEdit()
  edit.replace(document.uri, new vscode.Range(0, 0, document.lineCount, 0), document.eol === vscode.EndOfLine.CRLF ? after.replace(/\n/g, '\r\n') : after)
  await vscode.workspace.applyEdit(edit)
  await document.save()
}

async function readDoc(doc: string): Promise<string | undefined> {
  const open = vscode.workspace.textDocuments.find((d) => path.normalize(d.uri.fsPath) === path.normalize(doc))
  if (open) return open.getText()
  try {
    return await readFile(doc, 'utf8')
  } catch {
    return undefined
  }
}

async function snapshotsOf(root: string, trail: Trail): Promise<Record<string, string>> {
  const Snapshots: Record<string, string> = {}
  for (const e of trail.Events) {
    if (e.type === 'submit' && !(e.snapshot in Snapshots)) Snapshots[e.snapshot] = await readSnapshot(root, trail, e.snapshot, e.ext) ?? ''
  }
  return Snapshots
}

// 제출 · 힌트가 생길 때마다 README.md의 시행착오를 다시 쓴다
async function syncLog(target: PanelTarget): Promise<void> {
  const trail = await loadTrail(target.root, target.problem)
  const log = trialLog(trail, await snapshotsOf(target.root, trail))
  await updateDoc(target.doc, (text) => replaceLog(text, log)).catch(() => {})
}

// "1000", "B1000", "boj 1000", "#1000" → "1000"
export function directProblemId(query: string): string | undefined {
  return /^\s*(?:boj\s*|b|#)?([1-9]\d*)\s*$/i.exec(query)?.[1]
}

export function createSession(deps: SessionDeps) {
  const Trackers = new Map<string, AbortController>()
  const decoration = vscode.window.createTextEditorDecorationType({
    isWholeLine: true,
    backgroundColor: new vscode.ThemeColor('editor.rangeHighlightBackground'),
    overviewRulerColor: new vscode.ThemeColor('editorWarning.foreground'),
    overviewRulerLane: vscode.OverviewRulerLane.Right,
  })
  deps.context.subscriptions.push(decoration, { dispose: () => Trackers.forEach((c) => c.abort()) })

  async function handle(): Promise<string | undefined> {
    const saved = config().get<string>('bojHandle', '')
    if (saved) return saved
    const input = await vscode.window.showInputBox({ title: 'PS Trail : BOJ 아이디', prompt: '제출 현황을 확인할 BOJ 아이디', ignoreFocusOut: true })
    if (!input?.trim()) return undefined
    await config().update('bojHandle', input.trim(), vscode.ConfigurationTarget.Global)
    return input.trim()
  }

  async function provider(): Promise<HintProvider> {
    if (config().get<string>('hintProvider', 'vscode-lm') === 'anthropic') {
      let key = await deps.context.secrets.get(AnthropicSecret)
      if (!key) {
        await vscode.commands.executeCommand('psTrail.setAnthropicKey')
        key = await deps.context.secrets.get(AnthropicSecret)
      }
      if (!key) throw new Error('Anthropic API 키가 없습니다')
      return anthropicProvider(key, config().get<string>('anthropicModel', DefaultAnthropicModel))
    }
    const [model] = await vscode.lm.selectChatModels({ vendor: 'copilot' })
    if (!model) throw new Error('VS Code 언어 모델 (Copilot) 을 찾지 못했습니다. Copilot에 로그인하거나 설정에서 psTrail.hintProvider 를 anthropic 으로 바꾸세요')
    return {
      id: `vscode-lm:${model.id}`,
      async complete(prompt, signal) {
        const source = new vscode.CancellationTokenSource()
        signal?.addEventListener('abort', () => source.cancel())
        // vscode.lm에는 system 역할이 없어 앞에 붙인다
        const response = await model.sendRequest([vscode.LanguageModelChatMessage.User(`${prompt.system}\n\n${prompt.user}`)], {}, source.token)
        let text = ''
        for await (const part of response.text) text += part
        return text
      },
    }
  }

  async function track(panel: ProblemPanel, since: Date): Promise<void> {
    const { root, problem } = panel.currentTarget
    const id = await handle()
    if (!id) return
    const key = `${problem.judge}-${problem.id}`
    Trackers.get(key)?.abort()
    const controller = new AbortController()
    Trackers.set(key, controller)

    const trail = await loadTrail(root, problem)
    const Seen = new Set(trail.Events.flatMap((e) => (e.type === 'verdict' ? [e.submission.id] : [])))
    const result = await trackSubmission({
      since,
      fetch: () => fetchBojSubmissions(id, problem.id),
      ignoreIds: Seen,
      signal: controller.signal,
      onProgress: (s) => void panel.refreshTrail(`${s.resultText}${s.progress !== undefined ? ` (${s.progress}%)` : ''}`),
    })
    Trackers.delete(key)

    if (result.kind === 'final') {
      const submission: Submission = result.submission
      await updateTrail(root, problem, (t) => {
        const snapshot = [...t.Events].reverse().find((e) => e.type === 'submit')
        const hash = snapshot?.type === 'submit' ? snapshot.snapshot : undefined
        t.Events.push({ type: 'verdict', at: now(), snapshot: hash, submission })
        if (submission.result === 'ac' || submission.result === 'pac') t.Events.push({ type: 'ac', at: now(), snapshot: hash, submissionId: submission.id })
      })
      await syncLog(panel.currentTarget)
      const ok = submission.result === 'ac' || submission.result === 'pac'
      vscode.window.setStatusBarMessage(`${ok ? '✅' : '❌'} BOJ ${problem.id} : ${submission.resultText}`, 15_000)
    } else if (result.kind === 'timeout') {
      void vscode.window.showWarningMessage(`PS Trail : 5분 동안 제출 결과를 찾지 못했습니다. BOJ 아이디 (${id}) 를 확인하거나 다시 제출하기를 누르세요.`)
    }
    await panel.refreshTrail()
  }

  return {
    // 메모는 README.md가 원본
    async trailView(target: PanelTarget) {
      const view = trailView(await loadTrail(target.root, target.problem, target.problem.title))
      const doc = await readDoc(target.doc)
      const memo = doc === undefined ? undefined : extractMemo(doc)
      return memo === undefined ? view : { ...view, memo }
    },

    tierLabel(target: PanelTarget) {
      const meta = SolvedMemo.get(target.problem.id)
      if (!meta) void solvedMeta(target.root, target.problem.id)
      return meta ? tierOf(meta.level)?.label : undefined
    },

    // 자동 제출은 하지 않는다 : 스냅숏 기록 → 코드 복사 → 제출 페이지 열기 → 결과 폴링
    async submit(panel: ProblemPanel) {
      const { root, problem, file, lang } = panel.currentTarget
      if (!(await handle())) return
      const document = vscode.workspace.textDocuments.find((d) => path.normalize(d.uri.fsPath) === path.normalize(file))
      if (document?.isDirty) await document.save()
      const code = await readFile(file, 'utf8')
      const ext = path.extname(file).slice(1)
      const snapshot = await saveSnapshot(root, problem, code, ext)
      const since = new Date()
      await appendEvent(root, problem, { type: 'submit', at: since.toISOString(), lang: lang.id, ext, snapshot }, problem.title)
      await syncLog(panel.currentTarget)
      await vscode.env.clipboard.writeText(code)
      await vscode.env.openExternal(vscode.Uri.parse(bojSubmitUrl(problem.id)))
      vscode.window.setStatusBarMessage('PS Trail : 코드를 복사했습니다. 브라우저에서 붙여 넣고 제출하세요', 10_000)
      await panel.refreshTrail('브라우저에서 제출하면 결과를 자동으로 가져옵니다')
      void track(panel, since)
    },

    async hint(panel: ProblemPanel) {
      const { root, problem } = panel.currentTarget
      const trail = await loadTrail(root, problem)
      const view = trailView(trail)
      if (!view.nextStage || !view.lastVerdict) return panel.refreshTrail()
      const verdictEvent = [...trail.Events].reverse().find((e) => e.type === 'verdict')
      const submitEvent = [...trail.Events].reverse().find((e) => e.type === 'submit')
      if (submitEvent?.type !== 'submit') throw new Error('제출 기록이 없습니다')
      const code = await readSnapshot(root, problem, submitEvent.snapshot, submitEvent.ext) ?? ''
      const lang = getLanguage(submitEvent.lang, deps.languages())
      const hint = await vscode.window.withProgress(
        { location: vscode.ProgressLocation.Notification, title: `PS Trail : 힌트 ${view.nextStage}단계를 받는 중`, cancellable: true },
        async (_, token) => {
          const controller = new AbortController()
          token.onCancellationRequested(() => controller.abort())
          return requestHint(await provider(), {
            problem, code, langName: lang?.name ?? submitEvent.lang, verdict: view.lastVerdict!, stage: view.nextStage!,
            PreviousVerdicts: view.Verdicts.slice(0, -1), PreviousHints: view.Hints,
          }, controller.signal)
        },
      )
      await appendEvent(root, problem, { type: 'hint', at: now(), snapshot: verdictEvent?.type === 'verdict' ? verdictEvent.snapshot : undefined, hint })
      await syncLog(panel.currentTarget)
      if (hint.lines) await highlight(panel.currentTarget.file, hint.lines)
      await panel.refreshTrail()
    },

    async memo(panel: ProblemPanel, text: string) {
      const { root, problem } = panel.currentTarget
      await updateTrail(root, problem, (t) => {
        t.memo = text
        // 메모 사건은 마지막 사건이 메모면 덮어써서 기록이 지저분해지지 않게
        const last = t.Events[t.Events.length - 1]
        if (last?.type === 'memo') {
          last.at = now()
          last.length = text.length
        } else {
          t.Events.push({ type: 'memo', at: now(), length: text.length })
        }
      }, problem.title)
      await updateDoc(panel.currentTarget.doc, (doc) => replaceMemo(doc, text))
      panel.memoSaved()
    },

    async runCustom(panel: ProblemPanel, input: string, expected?: string) {
      const { root, problem, file, lang } = panel.currentTarget
      const prepared = await prepare(file, lang, path.join(root, '.pstrail', 'build'))
      if (prepared.kind === 'compile-error') return panel.customResult(`🛠 컴파일 에러\n${prepared.message}`)
      const limit = Math.round(problem.timeLimitMs * lang.timeFactor * deps.timeMultiplier())
      const result = await run(prepared, withTrailingNewline(input), limit)
      const same = expected !== undefined && result.kind === 'ok' && compareOutput(result.stdout, expected).ok
      const head = result.kind === 'timeout' ? '⏱ 시간 초과' : result.kind === 'runtime-error' ? '💥 런타임 에러' : expected === undefined ? '실행 결과' : same ? '기대 출력 (AI 추정) 과 같음' : '기대 출력 (AI 추정) 과 다름'
      panel.customResult(`${head}\n${result.stdout}${result.stderr ? `\n${result.stderr}` : ''}`)
    },

    async makeDraft(panel: ProblemPanel) {
      const { root, problem } = panel.currentTarget
      const trail = await loadTrail(root, problem)
      const acEvent = [...trail.Events].reverse().find((e) => e.type === 'ac')
      const acSubmit = [...trail.Events].reverse().find((e) => e.type === 'submit' && (acEvent?.type !== 'ac' || e.snapshot === acEvent.snapshot))
      if (acSubmit?.type !== 'submit') throw new Error('맞힌 제출 기록이 없습니다')
      const code = await readSnapshot(root, problem, acSubmit.snapshot, acSubmit.ext) ?? ''
      const lang = getLanguage(acSubmit.lang, deps.languages())

      // 티어 · 태그 : solved.ac에서 가져오고, 막혀 있으면 직접 고른다
      const meta = await solvedMeta(root, problem.id)
      let tier: SiteTier | undefined = meta ? tierOf(meta.level)?.family : undefined
      let Tags = meta?.tags ?? []
      let ExtraAlgos: string[] = []
      if (!meta) {
        const picked = await vscode.window.showQuickPick([...SiteTiers, 'Unrated'], { title: 'solved.ac에 접속하지 못했습니다. 티어를 고르세요', ignoreFocusOut: true })
        if (picked === undefined) return
        tier = picked === 'Unrated' ? undefined : picked as SiteTier
        const algos = await vscode.window.showQuickPick(SiteAlgoList.map((a) => ({ label: a.name, description: a.slug })), {
          title: '사이트 알고리즘 방에 묶을 알고리즘 (여러 개)', canPickMany: true, ignoreFocusOut: true, matchOnDescription: true,
        })
        ExtraAlgos = (algos ?? []).map((a) => a.description!)
        Tags = (algos ?? []).map((a) => ({ key: a.description!, name: a.label }))
      }

      const Snapshots = await snapshotsOf(root, trail)
      // 사이트 글의 풀이 과정도 README.md의 메모가 원본
      const docMemo = extractMemo(await readDoc(panel.currentTarget.doc) ?? '')
      if (docMemo !== undefined) trail.memo = docMemo
      const draft = buildDraft({
        problem, trail, code, langId: acSubmit.lang, langName: lang?.name ?? acSubmit.lang,
        tier, Tags, ExtraAlgos, Snapshots, date: new Date(),
      })
      const file = path.join(root, '.pstrail', 'drafts', path.basename(draft.path))
      await mkdir(path.dirname(file), { recursive: true })
      await writeFile(file, draft.markdown)
      const document = await vscode.workspace.openTextDocument(file)
      await vscode.window.showTextDocument(document, { viewColumn: vscode.ViewColumn.One, preview: false })
      const choice = await vscode.window.showInformationMessage('초안을 만들었습니다. 다듬은 뒤 [PR 올리기] 를 누르세요 (명령 : PS Trail : 사이트 PR 올리기)', 'PR 올리기')
      if (choice === 'PR 올리기') await vscode.commands.executeCommand('psTrail.publishDraft', document.uri)
    },

    // 활성 편집기의 초안 (.pstrail/drafts/*.md) 을 사이트 저장소 PR로
    async publishDraft(uri?: vscode.Uri) {
      const document = uri
        ? await vscode.workspace.openTextDocument(uri)
        : vscode.window.activeTextEditor?.document
      if (!document || !/[\\/]\.pstrail[\\/]drafts[\\/][^\\/]+\.md$/.test(document.uri.fsPath)) {
        throw new Error('.pstrail/drafts 안의 초안 파일을 열고 실행하세요')
      }
      if (document.isDirty) await document.save()
      const markdown = document.getText().replace(/\r\n/g, '\n')
      const check = checkDraft(markdown, SiteAlgoSlugs)
      if (!check.ok) {
        const go = await vscode.window.showWarningMessage(`초안에 문제가 있습니다 : ${check.Problems.join(' / ')}`, { modal: true }, '그래도 올리기')
        if (go !== '그래도 올리기') return
      }
      const name = path.basename(document.uri.fsPath)
      const id = /-boj-(\d+)\.md$/.exec(name)?.[1] ?? 'post'
      const sitePath = `apps/site/src/content/posts/site/boj/${name}`
      const confirm = await vscode.window.showInformationMessage(
        `${SiteRepo.owner}/${SiteRepo.repo} 에 브랜치를 만들고 ${sitePath} 를 커밋한 뒤 PR을 엽니다. 글은 draft: true 라 머지 전까지 공개되지 않습니다.`,
        { modal: true }, 'PR 열기',
      )
      if (confirm !== 'PR 열기') return
      const session = await vscode.authentication.getSession('github', ['repo'], { createIfNone: true })
      const title = /^title: "(.*)"$/m.exec(markdown)?.[1]?.replace(/\\"/g, '"') ?? name
      const pr = await vscode.window.withProgress({ location: vscode.ProgressLocation.Notification, title: 'PS Trail : PR을 여는 중' }, () => createFilePr({
        token: session.accessToken, ...SiteRepo, branch: draftBranch(id, new Date()), path: sitePath, content: markdown,
        message: `post: BOJ ${id} 풀이 초안 (PS Trail)`,
        title: `BOJ ${id} 풀이 초안 : ${title}`,
        body: 'PS Trail이 만든 풀이 기록 초안입니다. `draft: true` 이므로 검토 후 직접 공개하세요.',
      }))
      const open = await vscode.window.showInformationMessage(`PR #${pr.number} 을 열었습니다.`, '브라우저에서 보기')
      if (open) await vscode.env.openExternal(vscode.Uri.parse(pr.url))
    },

    // solved.ac 검색 : API가 되면 목록, 막혀 있으면 브라우저에서 같은 검색
    async searchSolved() {
      const handleId = config().get<string>('bojHandle', '')
      const query = await vscode.window.showInputBox({
        title: 'PS Trail : solved.ac 검색',
        prompt: 'BOJ 번호 (예 : 1000) 를 넣으면 바로 열고, 그 밖에는 solved.ac 검색 문법 그대로 (예 : tier:g5..g1 #dp, -@아이디)',
        value: handleId ? `tier:s5..g1 -@${handleId}` : 'tier:s5..g1',
        ignoreFocusOut: true,
      })
      if (!query?.trim()) return
      // 번호만 넣었으면 검색하지 않고 바로 연다
      const direct = directProblemId(query)
      if (direct) return deps.openProblem(direct)
      try {
        const result = await vscode.window.withProgress({ location: vscode.ProgressLocation.Window, title: 'solved.ac 검색 중' }, () => searchSolvedProblems(query))
        const picked = await vscode.window.showQuickPick(result.Items.map((p) => ({
          label: `B${p.id}  ${p.title}`,
          description: tierOf(p.level)?.label ?? 'Unrated',
          detail: `${p.tags.map((t) => t.name).join(', ')}${p.acceptedUserCount !== undefined ? ` · ${p.acceptedUserCount.toLocaleString()}명 맞힘` : ''}`,
          id: p.id,
        })), { title: `solved.ac : ${query} (${result.count.toLocaleString()}개 중 ${result.Items.length}개)`, matchOnDescription: true, matchOnDetail: true })
        if (picked) await deps.openProblem(picked.id)
      } catch (err) {
        if (!(err instanceof SolvedAcBlockedError)) throw err
        void vscode.window.showInformationMessage('solved.ac API가 막혀 있어 브라우저에서 검색합니다. 문제 번호를 골라 PS Trail : 문제 열기 로 여세요.')
        await vscode.env.openExternal(vscode.Uri.parse(solvedSearchUrl(query)))
      }
    },
  }

  async function highlight(file: string, [start, end]: [number, number]) {
    const document = await vscode.workspace.openTextDocument(file)
    const editor = await vscode.window.showTextDocument(document, { viewColumn: vscode.ViewColumn.One, preserveFocus: true })
    const last = Math.min(end, document.lineCount) - 1
    const range = new vscode.Range(Math.max(0, start - 1), 0, Math.max(0, last), 0)
    editor.setDecorations(decoration, [range])
    editor.revealRange(range, vscode.TextEditorRevealType.InCenterIfOutsideViewport)
  }
}

export type Session = ReturnType<typeof createSession>
