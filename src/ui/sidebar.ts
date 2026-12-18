import * as vscode from 'vscode'
import { formatProblemRef } from '../core/problemRef'
import { listRecentProblems, type RecentProblem } from '../workspace/recent'

type Node =
  | { kind: 'action', label: string, icon: string, command: string }
  | { kind: 'group', label: string }
  | { kind: 'recent', problem: RecentProblem }
  | { kind: 'empty', label: string }

// 액티비티 바 사이드바 : 문제 열기 · solved.ac 검색 · 환경 진단 · 최근 문제
export class SidebarProvider implements vscode.TreeDataProvider<Node> {
  private readonly changed = new vscode.EventEmitter<void>()
  readonly onDidChangeTreeData = this.changed.event

  constructor(private readonly root: () => string | undefined) {}

  refresh(): void {
    this.changed.fire()
  }

  getTreeItem(node: Node): vscode.TreeItem {
    if (node.kind === 'action') {
      const item = new vscode.TreeItem(node.label)
      item.iconPath = new vscode.ThemeIcon(node.icon)
      item.command = { command: node.command, title: node.label }
      return item
    }
    if (node.kind === 'group') {
      const item = new vscode.TreeItem(node.label, vscode.TreeItemCollapsibleState.Expanded)
      item.contextValue = 'recentGroup'
      return item
    }
    if (node.kind === 'empty') {
      const item = new vscode.TreeItem(node.label)
      item.description = ''
      return item
    }
    const ref = formatProblemRef(node.problem)
    const item = new vscode.TreeItem(`${ref}  ${node.problem.title}`)
    item.iconPath = new vscode.ThemeIcon('file-code')
    item.tooltip = `${node.problem.judge.toUpperCase()} ${node.problem.id} ${node.problem.title}`
    item.command = { command: 'psTrail.openProblem', title: '문제 열기', arguments: [ref] }
    return item
  }

  async getChildren(node?: Node): Promise<Node[]> {
    if (!node) {
      return [
        { kind: 'action', label: '문제 열기', icon: 'go-to-file', command: 'psTrail.openProblem' },
        { kind: 'action', label: '문제 검색 (번호 · solved.ac)', icon: 'search', command: 'psTrail.searchSolved' },
        { kind: 'action', label: '환경 진단', icon: 'pulse', command: 'psTrail.doctor' },
        { kind: 'group', label: '최근 문제' },
      ]
    }
    if (node.kind !== 'group') return []
    const root = this.root()
    if (!root) return [{ kind: 'empty', label: '작업 폴더를 열면 보입니다' }]
    const Items = await listRecentProblems(root)
    if (Items.length === 0) return [{ kind: 'empty', label: '아직 연 문제가 없습니다' }]
    return Items.map((problem) => ({ kind: 'recent', problem }))
  }
}
