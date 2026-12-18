import * as path from 'node:path'

export interface LanguageDef {
  id: string
  name: string
  ext: string[]
  compile?: string
  run: string
  template: string
  timeFactor: number
}

// 기본 명령은 BOJ 채점 명령을 따른다 (Phase 2에서 12종으로 늘림)
export const DefaultLanguages: LanguageDef[] = [
  { id: 'cpp', name: 'C++17', ext: ['cpp', 'cc'], compile: 'g++ -O2 -std=gnu++17 -o {out} {src}', run: '{out}', template: 'cpp', timeFactor: 1 },
  { id: 'py', name: 'Python 3', ext: ['py'], run: '{python} {src}', template: 'py', timeFactor: 3 },
]

export function getLanguage(id: string, Languages: LanguageDef[] = DefaultLanguages): LanguageDef | undefined {
  return Languages.find((lang) => lang.id === id)
}

export function findLanguageByExt(ext: string, Languages: LanguageDef[] = DefaultLanguages): LanguageDef | undefined {
  const key = ext.replace(/^\./, '').toLowerCase()
  return Languages.find((lang) => lang.ext.includes(key))
}

export interface VarInput {
  src: string
  dir: string
  platform?: NodeJS.Platform
}

export function buildVars({ src, dir, platform = process.platform }: VarInput): Record<string, string> {
  const isWindows = platform === 'win32'
  const p = isWindows ? path.win32 : path.posix
  return {
    src,
    dir,
    out: p.join(dir, isWindows ? 'main.exe' : 'main'),
    python: isWindows ? 'python' : 'python3',
    class: 'Main',
  }
}

// 셸 없이 실행하려고 명령 문자열을 인자 배열로 나눈다. 역슬래시는 이스케이프로 보지 않음
export function splitCommand(cmd: string): string[] {
  const Tokens: string[] = []
  let current = ''
  let hasToken = false
  let quote: '"' | "'" | null = null
  for (const ch of cmd) {
    if (quote) {
      if (ch === quote) quote = null
      else current += ch
    } else if (ch === '"' || ch === "'") {
      quote = ch
      hasToken = true
    } else if (/\s/.test(ch)) {
      if (hasToken) Tokens.push(current)
      current = ''
      hasToken = false
    } else {
      current += ch
      hasToken = true
    }
  }
  if (quote) throw new Error(`따옴표가 닫히지 않았습니다 : ${cmd}`)
  if (hasToken) Tokens.push(current)
  return Tokens
}

// 먼저 나누고 나서 치환하므로 공백이 있는 경로도 인자 하나로 남는다
export function expandCommand(cmd: string, Vars: Record<string, string>): string[] {
  return splitCommand(cmd).map((token) =>
    token.replace(/\{(\w+)\}/g, (_, key: string) => {
      if (!(key in Vars)) throw new Error(`알 수 없는 자리 표시자 : {${key}}`)
      return Vars[key]
    }),
  )
}
