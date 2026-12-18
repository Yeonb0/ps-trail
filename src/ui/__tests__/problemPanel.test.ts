import { readFileSync } from 'node:fs'
import * as path from 'node:path'
import { describe, expect, it } from 'vitest'
import * as vscode from 'vscode'
import { parseBojHtml } from '../../judges/boj'
import { getLanguage } from '../../languages/registry'
import { trailView } from '../../trail/view'
import { ProblemPanel, type PanelHooks } from '../problemPanel'

const mock = vscode as unknown as typeof import('../../../test/vscode-mock')
const html = readFileSync(path.join(__dirname, '..', '..', 'judges', '__fixtures__', 'boj', '1000.html'), 'utf8')
const problem = { ...parseBojHtml(html), judge: 'boj' as const, id: '1000', url: 'https://www.acmicpc.net/problem/1000', fetchedAt: '' }

const hooks = {
  Languages: () => [getLanguage('cpp')!],
  timeMultiplier: () => 2,
  switchLanguage: async () => {},
  setRunning: () => {},
  trailView: async () => trailView({ judge: 'boj', id: '1000', title: 'A+B', memo: '', Events: [] }),
  tierLabel: () => undefined,
} as unknown as PanelHooks

describe('ProblemPanel', () => {
  it('열면 제목 · 예제 · 본문이 들어간 HTML을 그린다', async () => {
    ProblemPanel.show({ extensionUri: { fsPath: '/ext' } } as never, {
      root: '/tmp', problem, file: '/tmp/BOJ/Bronze5/1000/1000.cpp', lang: getLanguage('cpp')!, folder: '/tmp/BOJ/Bronze5/1000', doc: '/tmp/BOJ/Bronze5/1000/README.md',
    }, hooks)
    await new Promise((r) => setTimeout(r, 20))
    const panel = mock.Panels[mock.Panels.length - 1]
    expect(panel.html).toContain('A+B')
    expect(panel.html).toContain('예제 1')
    expect(panel.html).toContain('두 정수 A와 B')
    expect(panel.html).toContain('id="initial-state"')
  })
})
