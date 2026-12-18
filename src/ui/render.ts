import type { Problem } from '../judges/types'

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
<body>
<header>
  <h1><a href="${escapeHtml(problem.url)}">${escapeHtml(problem.id)}</a> ${escapeHtml(problem.title)}</h1>
  <div class="meta">
    <span>${formatTime(problem.timeLimitMs)}</span>
    <span>${problem.memoryLimitMb} MB</span>
    ${problem.isSpecialJudge ? '<span class="spj">스페셜 저지</span>' : ''}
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
  ${Sections}
</main>
<script nonce="${view.nonce}" src="${view.scriptUri}"></script>
</body>
</html>`
}
