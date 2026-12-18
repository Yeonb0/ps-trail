import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import * as path from 'node:path'
import { readFileSync } from 'node:fs'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import * as vscode from 'vscode'
import { activate } from '../extension'

const mock = vscode as unknown as typeof import('../../test/vscode-mock')
let root = ''

beforeAll(async () => {
  root = await mkdtemp(path.join(tmpdir(), 'pstrail-ext-'))
  await mkdir(path.join(root, '.pstrail', 'cache'), { recursive: true })
  await writeFile(path.join(root, '.pstrail', 'cache', 'boj-1000.json'), JSON.stringify({ judge: 'boj', id: '1000', title: 'A+B' }))
  ;(mock.workspace as { workspaceFolders: unknown }).workspaceFolders = [{ uri: { fsPath: root } }]
  mock.setConfig('languages', [{ id: 'oops' }])
  activate({ subscriptions: [], extensionUri: { fsPath: '/ext' }, secrets: { get: async () => undefined, store: async () => {}, delete: async () => {} }, globalState: { get: () => undefined, update: async () => {} } } as never)
})

afterAll(async () => {
  await rm(root, { recursive: true, force: true })
})

describe('activate', () => {
  it('package.json에 적은 명령을 모두 등록', () => {
    const pkg = JSON.parse(readFileSync(path.join(__dirname, '..', '..', 'package.json'), 'utf8'))
    const Declared = pkg.contributes.commands.map((c: { command: string }) => c.command).sort()
    expect([...mock.Registered.keys()].sort()).toEqual(Declared)
  })

  it('사이드바 뷰 id가 package.json과 같음', () => {
    const pkg = JSON.parse(readFileSync(path.join(__dirname, '..', '..', 'package.json'), 'utf8'))
    expect(pkg.contributes.views.psTrail[0].id).toBe('psTrail.home')
    expect(mock.TreeProviders.has('psTrail.home')).toBe(true)
  })

  it('잘못된 psTrail.languages 를 알림', () => {
    expect(mock.Messages.some((m) => m.includes('psTrail.languages'))).toBe(true)
  })

  it('사이드바 : 문제 열기 · 환경 진단 · 최근 문제', async () => {
    const provider = mock.TreeProviders.get('psTrail.home') as {
      getChildren: (node?: unknown) => Promise<{ kind: string }[]>
      getTreeItem: (node: unknown) => { label: string, command?: { command: string, arguments?: unknown[] } }
    }
    const Top = await provider.getChildren()
    expect(Top.map((node) => provider.getTreeItem(node).label)).toEqual(['문제 열기', '문제 검색 (번호 · solved.ac)', '환경 진단', '최근 문제'])
    const Recent = await provider.getChildren(Top[3])
    const item = provider.getTreeItem(Recent[0])
    expect(item.label).toBe('B1000  A+B')
    expect(item.command).toEqual({ command: 'psTrail.openProblem', title: '문제 열기', arguments: ['B1000'] })
  })
})
