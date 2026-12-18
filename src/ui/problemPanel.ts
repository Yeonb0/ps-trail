import { randomBytes } from 'node:crypto'
import * as path from 'node:path'
import * as vscode from 'vscode'
import { judgeSample, sampleTimeLimit, withTrailingNewline, type SampleVerdict } from '../core/verdict'
import type { Problem } from '../judges/types'
import type { LanguageDef } from '../languages/registry'
import { prepare, run } from '../languages/runner'
import type { TrailView } from '../trail/view'
import { renderPanelHtml } from './render'

export interface PanelTarget {
  root: string
  problem: Problem
  file: string
  lang: LanguageDef
  // 문제 폴더 (BOJ/<티어>/<번호>/) 와 그 안의 README.md
  folder: string
  doc: string
}

export interface PanelHooks {
  Languages: () => LanguageDef[]
  timeMultiplier: () => number
  switchLanguage: (target: PanelTarget, langId: string) => Promise<void>
  setRunning: (running: boolean) => void
  // 제출 · 힌트 · 메모 (session.ts)
  trailView: (target: PanelTarget) => Promise<TrailView>
  tierLabel: (target: PanelTarget) => string | undefined
  submit: (panel: ProblemPanel) => Promise<void>
  hint: (panel: ProblemPanel) => Promise<void>
  memo: (panel: ProblemPanel, text: string) => Promise<void>
  runCustom: (panel: ProblemPanel, input: string, expected?: string) => Promise<void>
  makeDraft: (panel: ProblemPanel) => Promise<void>
}

type Incoming =
  | { type: 'run', index: number }
  | { type: 'runAll' }
  | { type: 'switchLang', lang: string }
  | { type: 'submit' }
  | { type: 'hint' }
  | { type: 'memo', text: string }
  | { type: 'runCustom', input: string, expected?: string }
  | { type: 'makeDraft' }

// 웹뷰 하나를 재사용하고, 문제를 바꾸면 내용만 교체한다
export class ProblemPanel implements vscode.Disposable {
  private static current: ProblemPanel | undefined

  private target: PanelTarget
  private busy = false
  private readonly Disposables: vscode.Disposable[] = []

  static show(context: vscode.ExtensionContext, target: PanelTarget, hooks: PanelHooks): ProblemPanel {
    if (ProblemPanel.current) {
      ProblemPanel.current.setTarget(target)
      ProblemPanel.current.panel.reveal(vscode.ViewColumn.Two, true)
      return ProblemPanel.current
    }
    const panel = vscode.window.createWebviewPanel(
      'psTrail.problem',
      target.problem.title,
      { viewColumn: vscode.ViewColumn.Two, preserveFocus: true },
      {
        enableScripts: true,
        retainContextWhenHidden: true,
        localResourceRoots: [vscode.Uri.joinPath(context.extensionUri, 'media')],
      },
    )
    ProblemPanel.current = new ProblemPanel(context, panel, target, hooks)
    return ProblemPanel.current
  }

  // VS Code를 다시 시작하거나 확장이 다시 켜진 뒤 남아 있던 패널 탭을 되살린다
  static restore(context: vscode.ExtensionContext, panel: vscode.WebviewPanel, target: PanelTarget, hooks: PanelHooks): ProblemPanel {
    panel.webview.options = {
      enableScripts: true,
      localResourceRoots: [vscode.Uri.joinPath(context.extensionUri, 'media')],
    }
    ProblemPanel.current?.dispose()
    ProblemPanel.current = new ProblemPanel(context, panel, target, hooks)
    return ProblemPanel.current
  }

  static get active(): ProblemPanel | undefined {
    return ProblemPanel.current
  }

  private constructor(
    private readonly context: vscode.ExtensionContext,
    private readonly panel: vscode.WebviewPanel,
    target: PanelTarget,
    private readonly hooks: PanelHooks,
  ) {
    this.target = target
    void this.render()
    this.Disposables.push(
      panel.onDidDispose(() => this.dispose()),
      panel.webview.onDidReceiveMessage((message: Incoming) => this.onMessage(message)),
    )
  }

  owns(panel: vscode.WebviewPanel): boolean {
    return this.panel === panel
  }

  get currentTarget(): PanelTarget {
    return this.target
  }

  setTarget(target: PanelTarget): void {
    this.target = target
    void this.render()
  }

  // 화면을 다시 그리지 않고 제출 · 힌트 부분만 갱신 (메모 입력이 끊기지 않게)
  async refreshTrail(tracking?: string): Promise<void> {
    const state = await this.hooks.trailView(this.target)
    this.post({ type: 'trail', state: { ...state, tracking } })
  }

  memoSaved(): void {
    this.post({ type: 'memoSaved' })
  }

  customResult(text: string): void {
    this.post({ type: 'customResult', text })
  }

  get busyRunning(): boolean {
    return this.busy
  }

  // 뒤에서 새로 받은 문제가 지금 보고 있는 문제일 때만 바꾼다
  updateProblem(problem: Problem): void {
    if (problem.judge !== this.target.problem.judge || problem.id !== this.target.problem.id) return
    this.setTarget({ ...this.target, problem })
  }

  private async render(): Promise<void> {
    const trail = await this.hooks.trailView(this.target).catch(() => undefined)
    const webview = this.panel.webview
    const media = (name: string) => webview.asWebviewUri(vscode.Uri.joinPath(this.context.extensionUri, 'media', name)).toString()
    this.panel.title = `${this.target.problem.id} ${this.target.problem.title}`
    webview.html = renderPanelHtml({
      problem: this.target.problem,
      fileName: path.basename(this.target.file),
      langId: this.target.lang.id,
      Languages: this.hooks.Languages().map((lang) => ({ id: lang.id, name: lang.name })),
      cspSource: webview.cspSource,
      nonce: randomBytes(16).toString('base64'),
      scriptUri: media('panel.js'),
      styleUri: media('panel.css'),
      trail,
      tierLabel: this.hooks.tierLabel(this.target),
    })
  }

  private async onMessage(message: Incoming): Promise<void> {
    try {
      if (message.type === 'switchLang') return await this.hooks.switchLanguage(this.target, message.lang)
      if (message.type === 'submit') return await this.hooks.submit(this)
      if (message.type === 'hint') return await this.hooks.hint(this)
      if (message.type === 'memo') return await this.hooks.memo(this, message.text)
      if (message.type === 'runCustom') return await this.hooks.runCustom(this, message.input, message.expected)
      if (message.type === 'makeDraft') return await this.hooks.makeDraft(this)
    } catch (err) {
      void vscode.window.showErrorMessage(`PS Trail : ${err instanceof Error ? err.message : String(err)}`)
      await this.refreshTrail()
      return
    }
    const Indices = message.type === 'runAll'
      ? this.target.problem.Samples.map((_, i) => i)
      : [message.index]
    await this.runSamples(Indices)
  }

  private post(message: unknown): void {
    void this.panel.webview.postMessage(message)
  }

  private async runSamples(Indices: number[]): Promise<void> {
    if (this.busy || Indices.length === 0) return
    this.busy = true
    this.post({ type: 'busy', busy: true })
    this.hooks.setRunning(true)
    const { root, problem, file, lang } = this.target
    try {
      await saveIfDirty(file)
      for (const index of Indices) this.post({ type: 'running', index })

      const prepared = await prepare(file, lang, path.join(root, '.pstrail', 'build'))
      const limit = sampleTimeLimit(problem.timeLimitMs, lang.timeFactor, this.hooks.timeMultiplier())

      for (const index of Indices) {
        const sample = problem.Samples[index]
        if (!sample) continue
        const verdict: SampleVerdict = prepared.kind === 'compile-error'
          ? judgeSample(prepared, sample.output, problem.isSpecialJudge)
          : judgeSample(await run(prepared, withTrailingNewline(sample.input), limit), sample.output, problem.isSpecialJudge)
        this.post({ type: 'verdict', index, verdict })
      }
    } catch (err) {
      const message = err instanceof Error ? err.message : String(err)
      void vscode.window.showErrorMessage(`PS Trail : 실행하지 못했습니다 : ${message}`)
      for (const index of Indices) this.post({ type: 'verdict', index, verdict: { status: 're', stdout: '', stderr: message } })
    } finally {
      this.busy = false
      this.post({ type: 'busy', busy: false })
      this.hooks.setRunning(false)
    }
  }

  dispose(): void {
    if (ProblemPanel.current === this) ProblemPanel.current = undefined
    this.panel.dispose()
    while (this.Disposables.length > 0) this.Disposables.pop()?.dispose()
  }
}

async function saveIfDirty(file: string): Promise<void> {
  const document = vscode.workspace.textDocuments.find((doc) => path.normalize(doc.uri.fsPath) === path.normalize(file))
  if (document?.isDirty) await document.save()
}
