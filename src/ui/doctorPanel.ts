import { randomBytes } from 'node:crypto'
import * as vscode from 'vscode'
import { diagnose } from '../doctor/doctor'
import type { LanguageDef } from '../languages/registry'
import { exec } from '../languages/runner'
import { renderDoctorHtml } from './render'

type Incoming = { type: 'refresh' } | { type: 'install', command: string }

export class DoctorPanel {
  private static current: DoctorPanel | undefined

  static async show(context: vscode.ExtensionContext, languages: () => { Languages: LanguageDef[], Problems: string[] }): Promise<void> {
    if (DoctorPanel.current) {
      DoctorPanel.current.panel.reveal()
      await DoctorPanel.current.refresh()
      return
    }
    const panel = vscode.window.createWebviewPanel('psTrail.doctor', 'PS Trail : 환경 진단', vscode.ViewColumn.Active, {
      enableScripts: true,
      localResourceRoots: [vscode.Uri.joinPath(context.extensionUri, 'media')],
    })
    DoctorPanel.current = new DoctorPanel(context, panel, languages)
    await DoctorPanel.current.refresh()
  }

  private constructor(
    private readonly context: vscode.ExtensionContext,
    private readonly panel: vscode.WebviewPanel,
    private readonly languages: () => { Languages: LanguageDef[], Problems: string[] },
  ) {
    panel.onDidDispose(() => {
      DoctorPanel.current = undefined
    })
    panel.webview.onDidReceiveMessage((message: Incoming) => {
      if (message.type === 'refresh') void this.refresh()
      if (message.type === 'install') this.typeInTerminal(message.command)
    })
  }

  private async refresh(): Promise<void> {
    this.panel.webview.html = '<!DOCTYPE html><html><body style="padding:16px">진단 중...</body></html>'
    const { Languages, Problems } = this.languages()
    const Rows = await vscode.window.withProgress(
      { location: vscode.ProgressLocation.Window, title: 'PS Trail : 환경 진단 중' },
      () => diagnose(Languages, exec),
    )
    const webview = this.panel.webview
    const media = (name: string) => webview.asWebviewUri(vscode.Uri.joinPath(this.context.extensionUri, 'media', name)).toString()
    webview.html = renderDoctorHtml({
      Rows,
      Problems,
      cspSource: webview.cspSource,
      nonce: randomBytes(16).toString('base64'),
      scriptUri: media('doctor.js'),
      styleUri: media('panel.css'),
    })
  }

  // 확장이 설치하지 않는다 : 명령을 터미널에 입력만 하고 실행은 관리자님이 Enter로
  private typeInTerminal(command: string): void {
    const terminal = vscode.window.terminals.find((t) => t.name === 'PS Trail 설치') ?? vscode.window.createTerminal('PS Trail 설치')
    terminal.show()
    terminal.sendText(command, false)
  }
}
