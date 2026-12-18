import * as vscode from 'vscode'

export function activate(context: vscode.ExtensionContext): void {
  context.subscriptions.push(
    vscode.commands.registerCommand('psTrail.openProblem', () => {
      vscode.window.showInformationMessage('PS Trail : 준비 중')
    }),
  )
}

export function deactivate(): void {}
