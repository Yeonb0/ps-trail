import { describe, expect, it } from 'vitest'
import type { Problem } from '../../judges/types'
import { escapeHtml, formatTime, renderPanelHtml } from '../render'

const problem: Problem = {
  judge: 'boj', id: '1000', title: 'A<B', timeLimitMs: 500, memoryLimitMb: 128, isSpecialJudge: false,
  Sections: [{ title: '문제', html: '<p>두 정수</p>' }],
  Samples: [{ input: '<1 2>', output: '3' }],
  url: 'https://www.acmicpc.net/problem/1000', fetchedAt: '',
}

const view = {
  problem, fileName: '1000.cpp', langId: 'cpp',
  Languages: [{ id: 'cpp', name: 'C++17' }, { id: 'py', name: 'Python 3' }],
  cspSource: 'vscode-resource:', nonce: 'abc', scriptUri: 's.js', styleUri: 's.css',
}

describe('render', () => {
  it('escapeHtml', () => {
    expect(escapeHtml(`<a href="x">'&'</a>`)).toBe('&lt;a href=&quot;x&quot;&gt;&#39;&amp;&#39;&lt;/a&gt;')
  })

  it('formatTime', () => {
    expect(formatTime(2000)).toBe('2초')
    expect(formatTime(500)).toBe('0.5초')
    expect(formatTime(250)).toBe('0.25초')
  })

  it('제목과 예제는 이스케이프, 본문 HTML은 그대로', () => {
    const html = renderPanelHtml(view)
    expect(html).toContain('A&lt;B')
    expect(html).toContain('&lt;1 2&gt;')
    expect(html).toContain('<p>두 정수</p>')
  })

  it('CSP : 이미지는 https만, 스크립트는 nonce만', () => {
    const html = renderPanelHtml(view)
    expect(html).toContain(`img-src https: vscode-resource:`)
    expect(html).toContain(`script-src 'nonce-abc'`)
    expect(html).not.toContain('unsafe-inline')
  })

  it('현재 언어가 선택됨', () => {
    expect(renderPanelHtml(view)).toContain('<option value="cpp" selected>')
  })

  it('스페셜 저지 안내', () => {
    expect(renderPanelHtml({ ...view, problem: { ...problem, isSpecialJudge: true } })).toContain('스페셜 저지')
  })
})

describe('renderDoctorHtml', () => {
  const base = { Problems: [], cspSource: 'c:', nonce: 'n', scriptUri: 's.js', styleUri: 's.css' }

  it('없는 도구에만 설치 명령과 버튼', async () => {
    const { renderDoctorHtml } = await import('../render')
    const html = renderDoctorHtml({
      ...base,
      Rows: [
        { id: 'cpp', name: 'C++17', command: 'g++ --version', ok: true, version: 'g++ 14', install: 'winget a' },
        { id: 'kt', name: 'Kotlin', command: 'kotlinc -version', ok: false, error: '없음', install: 'winget install -e --id JetBrains.Kotlin.Compiler' },
      ],
    })
    expect(html).toContain('g++ 14')
    expect(html).not.toContain('winget a')
    expect(html).toContain('data-command="winget install -e --id JetBrains.Kotlin.Compiler"')
    expect(html).toContain('1개 언어의 도구가 없습니다')
  })

  it('설정 문제 표시', async () => {
    const { renderDoctorHtml } = await import('../render')
    expect(renderDoctorHtml({ ...base, Rows: [], Problems: ['psTrail.languages[0] : id가 없습니다'] })).toContain('id가 없습니다')
  })
})
