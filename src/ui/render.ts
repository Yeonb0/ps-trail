import type { Problem } from '../judges/types'
import type { TrailView } from '../trail/view'

export function escapeHtml(text: string): string {
  return text
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;')
}

export function formatTime(ms: number): string {
  const seconds = ms / 1000
  return `${Number.isInteger(seconds) ? seconds : seconds.toFixed(2).replace(/0+$/, '')}초`
}

export interface PanelView {
  problem: Problem
  fileName: string
  langId: string
  Languages: { id: string, name: string }[]
  cspSource: string
  nonce: string
  scriptUri: string
  styleUri: string
  trail?: TrailView
  // solved.ac 티어 표시 (예 : Silver II)
  tierLabel?: string
}

// <script type="application/json"> 안에 넣어도 닫는 태그로 끊기지 않게
export function jsonForHtml(value: unknown): string {
  return JSON.stringify(value).replace(/</g, '\\u003c')
}

// 웹뷰 HTML. 본문 섹션은 파서가 준 HTML을 그대로 넣고, 스크립트는 CSP로 막는다
export function renderPanelHtml(view: PanelView): string {
  const { problem } = view
  const csp = [
    `default-src 'none'`,
    `img-src https: ${view.cspSource}`,
    `style-src ${view.cspSource}`,
    `script-src 'nonce-${view.nonce}'`,
  ].join('; ')

  const Options = view.Languages
    .map((lang) => `<option value="${escapeHtml(lang.id)}"${lang.id === view.langId ? ' selected' : ''}>${escapeHtml(lang.name)}</option>`)
    .join('')

  const Sections = problem.Sections
    .map((section) => `<section class="section"><h2>${escapeHtml(section.title)}</h2><div class="problem-text">${section.html}</div></section>`)
    .join('')

  const Samples = problem.Samples.length === 0
    ? '<p class="muted">예제가 없습니다.</p>'
    : problem.Samples.map((sample, i) => `
      <div class="sample" data-index="${i}">
        <div class="sample-head">
          <span>예제 ${i + 1}</span>
          <button class="run" data-index="${i}">실행</button>
          <span class="badge" id="badge-${i}"></span>
          <span class="time muted" id="time-${i}"></span>
        </div>
        <div class="io">
          <div><div class="label">입력</div><pre>${escapeHtml(sample.input)}</pre></div>
          <div><div class="label">예상 출력</div><pre>${escapeHtml(sample.output)}</pre></div>
        </div>
        ${sample.explainHtml ? `<div class="problem-text explain">${sample.explainHtml}</div>` : ''}
        <div class="detail" id="detail-${i}" hidden></div>
      </div>`).join('')

  return `<!DOCTYPE html>
<html lang="ko">
<head>
<meta charset="UTF-8">
<meta http-equiv="Content-Security-Policy" content="${csp}">
<meta name="viewport" content="width=device-width, initial-scale=1.0">
<link rel="stylesheet" href="${view.styleUri}">
<title>${escapeHtml(problem.title)}</title>
</head>
<body data-ref="${escapeHtml(`B${problem.id}`)}">
<header>
  <h1><a href="${escapeHtml(problem.url)}">${escapeHtml(problem.id)}</a> ${escapeHtml(problem.title)}</h1>
  <div class="meta">
    <span>${formatTime(problem.timeLimitMs)}</span>
    <span>${problem.memoryLimitMb} MB</span>
    ${problem.isSpecialJudge ? '<span class="spj">스페셜 저지</span>' : ''}
    ${view.tierLabel ? `<span class="tier">${escapeHtml(view.tierLabel)}</span>` : ''}
  </div>
  <div class="toolbar">
    <span class="muted">${escapeHtml(view.fileName)}</span>
    <select id="lang" title="언어">${Options}</select>
    <button id="run-all">전체 실행</button>
  </div>
  ${problem.isSpecialJudge ? '<p class="muted">스페셜 저지 문제라 판정하지 않고 출력과 예상 출력을 나란히 보여 줍니다.</p>' : ''}
</header>
<main>
  <section class="samples">${Samples}</section>
  <section class="trail">
    <h2>제출 · 힌트</h2>
    <div class="toolbar">
      <button id="submit">제출하기</button>
      <span id="verdict" class="muted"></span>
    </div>
    <div id="hints"></div>
    <h2>메모</h2>
    <textarea id="memo" rows="6" placeholder="풀이 생각을 적어 두세요. 문제 폴더 README.md의 풀이 부분에 저장되고, 사이트 글의 풀이 과정이 됩니다."></textarea>
    <div class="toolbar"><span id="memo-state" class="muted"></span></div>
    <div id="draft" hidden><button id="make-draft">사이트 글 초안 만들기</button></div>
  </section>
  ${Sections}
</main>
<script type="application/json" id="initial-state">${jsonForHtml(view.trail ?? null)}</script>
<script nonce="${view.nonce}" src="${view.scriptUri}"></script>
</body>
</html>`
}

export interface DoctorView {
  Rows: {
    id: string
    name: string
    command: string
    ok: boolean
    version?: string
    error?: string
    install?: string
  }[]
  Problems: string[]
  cspSource: string
  nonce: string
  scriptUri: string
  styleUri: string
}

// 환경 진단 표. 설치 명령은 [터미널에 넣기] 로 입력만 해 두고 실행은 관리자님이 한다
export function renderDoctorHtml(view: DoctorView): string {
  const csp = [`default-src 'none'`, `style-src ${view.cspSource}`, `script-src 'nonce-${view.nonce}'`].join('; ')
  const missing = view.Rows.filter((row) => !row.ok).length
  const Body = view.Rows.map((row) => `
    <tr class="${row.ok ? 'ok' : 'missing'}">
      <td>${row.ok ? '✅' : '❌'}</td>
      <td>${escapeHtml(row.name)}</td>
      <td>${row.ok ? escapeHtml(row.version ?? '') : `<span class="muted">${escapeHtml(row.error ?? '')}</span>`}</td>
      <td>${!row.ok && row.install
        ? `<code>${escapeHtml(row.install)}</code> <button class="install" data-command="${escapeHtml(row.install)}">터미널에 넣기</button>`
        : ''}</td>
    </tr>`).join('')
  const Problems = view.Problems.length === 0
    ? ''
    : `<div class="problems"><strong>psTrail.languages 설정 문제</strong><ul>${view.Problems.map((p) => `<li>${escapeHtml(p)}</li>`).join('')}</ul></div>`

  return `<!DOCTYPE html>
<html lang="ko">
<head>
<meta charset="UTF-8">
<meta http-equiv="Content-Security-Policy" content="${csp}">
<link rel="stylesheet" href="${view.styleUri}">
<title>환경 진단</title>
</head>
<body>
<header>
  <h1>환경 진단</h1>
  <div class="toolbar">
    <span class="muted">${missing === 0 ? '모든 언어를 쓸 수 있습니다.' : `${missing}개 언어의 도구가 없습니다. 설치는 터미널에서 직접 실행하세요.`}</span>
    <button id="refresh">다시 진단</button>
  </div>
</header>
${Problems}
<table class="doctor">
  <thead><tr><th></th><th>언어</th><th>버전</th><th>설치</th></tr></thead>
  <tbody>${Body}</tbody>
</table>
<script nonce="${view.nonce}" src="${view.scriptUri}"></script>
</body>
</html>`
}
