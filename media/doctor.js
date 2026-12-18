// 환경 진단 웹뷰 스크립트
(function () {
  const vscode = acquireVsCodeApi()
  document.getElementById('refresh').addEventListener('click', () => vscode.postMessage({ type: 'refresh' }))
  document.querySelectorAll('button.install').forEach((button) => {
    button.addEventListener('click', () => vscode.postMessage({ type: 'install', command: button.dataset.command }))
  })
})()
