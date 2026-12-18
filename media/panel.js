// 문제 패널 웹뷰 스크립트
(function () {
  const vscode = acquireVsCodeApi()
  // 다시 시작한 뒤 이 패널을 되살릴 때 쓸 문제 번호
  vscode.setState({ ref: document.body.dataset.ref })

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

  // 제출 · 힌트 · 메모
  const ResultText = { ac: '맞았습니다', pac: '맞았습니다 (부분 점수)', wa: '틀렸습니다', pe: '출력 형식이 잘못되었습니다', tle: '시간 초과', mle: '메모리 초과', ole: '출력 초과', re: '런타임 에러', ce: '컴파일 에러', waiting: '기다리는 중', judging: '채점 중' }
  const StageName = { 1: '① 방향', 2: '② 위치', 3: '③ 반례' }
  const memo = document.getElementById('memo')
  let memoTimer

  document.getElementById('submit').addEventListener('click', () => vscode.postMessage({ type: 'submit' }))
  document.getElementById('make-draft').addEventListener('click', () => vscode.postMessage({ type: 'makeDraft' }))
  memo.addEventListener('input', () => {
    document.getElementById('memo-state').textContent = '저장 전'
    clearTimeout(memoTimer)
    memoTimer = setTimeout(() => vscode.postMessage({ type: 'memo', text: memo.value }), 600)
  })

  function el(tag, className, text) {
    const node = document.createElement(tag)
    if (className) node.className = className
    if (text !== undefined) node.textContent = text
    return node
  }

  function verdictText(s) {
    const base = ResultText[s.result] || s.resultText
    const progress = s.progress !== undefined && s.result !== 'ac' ? ` (${s.progress}%)` : ''
    return `${base}${progress} · ${s.language}`
  }

  function renderTrail(state) {
    if (!state) return
    const verdict = document.getElementById('verdict')
    if (state.tracking) verdict.textContent = `⏳ ${state.tracking}`
    else if (state.pending) verdict.textContent = '⏳ 제출 결과를 기다리는 중'
    else if (state.lastVerdict) verdict.textContent = (state.lastVerdict.result === 'ac' ? '✅ ' : '❌ ') + verdictText(state.lastVerdict)
    else verdict.textContent = '아직 제출하지 않았습니다'

    const box = document.getElementById('hints')
    box.replaceChildren()
    for (const hint of state.Hints) {
      const card = el('div', 'hint')
      card.appendChild(el('div', 'label', StageName[hint.stage] + (hint.lines ? ` · ${hint.lines[0]} ~ ${hint.lines[1]}번 줄` : '') + (hint.stripped ? ' · 코드 블록을 지웠습니다' : '')))
      card.appendChild(el('p', '', hint.text))
      if (hint.input !== undefined) {
        const io = el('div', 'io')
        const input = el('div')
        input.append(el('div', 'label', '반례 입력'), el('pre', '', hint.input))
        const expected = el('div')
        expected.append(el('div', 'label', '기대 출력 (AI 추정)'), el('pre', '', hint.expected || ''))
        io.append(input, expected)
        card.appendChild(io)
        const run = el('button', '', '이 입력으로 실행')
        run.addEventListener('click', () => vscode.postMessage({ type: 'runCustom', input: hint.input, expected: hint.expected }))
        card.append(run, el('pre', 'custom-result', ''))
      }
      box.appendChild(card)
    }
    if (state.nextStage) {
      const button = el('button', 'hint-next', `힌트 ${StageName[state.nextStage]} 보기`)
      button.addEventListener('click', () => {
        button.disabled = true
        button.textContent = '힌트를 받는 중...'
        vscode.postMessage({ type: 'hint' })
      })
      box.appendChild(button)
    }
    // README.md가 원본 : 메모 칸을 편집 중이 아닐 때만 바꾼다
    if (state.memo !== undefined && document.activeElement !== memo && memo.value !== state.memo) memo.value = state.memo
    document.getElementById('draft').hidden = !state.solved
  }

  const initial = JSON.parse(document.getElementById('initial-state').textContent || 'null')
  renderTrail(initial)

  window.addEventListener('message', (event) => {
    const message = event.data
    if (message.type === 'trail') renderTrail(message.state)
    if (message.type === 'memoSaved') document.getElementById('memo-state').textContent = '저장함'
    if (message.type === 'customResult') {
      document.querySelectorAll('.custom-result').forEach((pre) => { pre.textContent = message.text })
    }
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
