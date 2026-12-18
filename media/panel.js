// 문제 패널 웹뷰 스크립트
(function () {
  const vscode = acquireVsCodeApi()

  const Badges = {
    ac: ['✅', '맞음'],
    wa: ['❌', '틀림'],
    tle: ['⏱', '시간 초과'],
    re: ['💥', '런타임 에러'],
    ce: ['🛠', '컴파일 에러'],
    check: ['👀', '직접 확인'],
    running: ['⏳', '실행 중'],
  }

  const expected = Array.from(document.querySelectorAll('.sample')).map(
    (el) => el.querySelectorAll('pre')[1].textContent,
  )

  document.querySelectorAll('button.run').forEach((button) => {
    button.addEventListener('click', () => vscode.postMessage({ type: 'run', index: Number(button.dataset.index) }))
  })
  document.getElementById('run-all').addEventListener('click', () => vscode.postMessage({ type: 'runAll' }))
  document.getElementById('lang').addEventListener('change', (event) => {
    vscode.postMessage({ type: 'switchLang', lang: event.target.value })
  })

  function setBusy(busy) {
    document.querySelectorAll('button').forEach((button) => { button.disabled = busy })
    document.getElementById('lang').disabled = busy
  }

  function setBadge(index, status) {
    const badge = document.getElementById(`badge-${index}`)
    const [icon, label] = Badges[status] || ['', '']
    badge.textContent = `${icon} ${label}`
    badge.className = `badge ${status}`
  }

  function linesWithDiff(text, diffLine) {
    const pre = document.createElement('pre')
    const Lines = text.replace(/\r\n?/g, '\n').split('\n')
    Lines.forEach((line, i) => {
      const span = document.createElement('span')
      span.className = i + 1 === diffLine ? 'line diff' : 'line'
      span.textContent = line + (i < Lines.length - 1 ? '\n' : '')
      pre.appendChild(span)
    })
    return pre
  }

  function column(label, child) {
    const div = document.createElement('div')
    const head = document.createElement('div')
    head.className = 'label'
    head.textContent = label
    div.append(head, child)
    return div
  }

  function showDetail(index, verdict) {
    const detail = document.getElementById(`detail-${index}`)
    detail.replaceChildren()
    detail.hidden = true

    if (verdict.status === 'wa' || verdict.status === 'check') {
      const io = document.createElement('div')
      io.className = 'io'
      io.append(
        column('실제 출력', linesWithDiff(verdict.stdout, verdict.firstDiffLine)),
        column('예상 출력', linesWithDiff(expected[index], verdict.firstDiffLine)),
      )
      if (verdict.firstDiffLine) {
        const note = document.createElement('p')
        note.className = 'muted'
        note.textContent = `${verdict.firstDiffLine}번째 줄부터 다릅니다.`
        detail.appendChild(note)
      }
      detail.appendChild(io)
      detail.hidden = false
    }

    if (verdict.status === 're' || verdict.status === 'ce' || verdict.status === 'tle') {
      const Parts = []
      if (verdict.status === 're' && verdict.exitCode !== null && verdict.exitCode !== undefined) Parts.push(`종료 코드 ${verdict.exitCode}`)
      if (verdict.stderr) Parts.push(verdict.stderr)
      if (verdict.status === 'tle' && verdict.stdout) Parts.push(`출력 (일부)\n${verdict.stdout}`)
      if (Parts.length > 0) {
        const pre = document.createElement('pre')
        pre.className = 'error'
        pre.textContent = Parts.join('\n')
        detail.appendChild(pre)
        detail.hidden = false
      }
    }
  }

  window.addEventListener('message', (event) => {
    const message = event.data
    if (message.type === 'busy') setBusy(message.busy)
    if (message.type === 'running') {
      setBadge(message.index, 'running')
      document.getElementById(`time-${message.index}`).textContent = ''
    }
    if (message.type === 'verdict') {
      setBadge(message.index, message.verdict.status)
      const time = message.verdict.timeMs
      document.getElementById(`time-${message.index}`).textContent = time === undefined ? '' : `${time} ms`
      showDetail(message.index, message.verdict)
    }
  })
})()
