import { existsSync, statSync } from 'node:fs'
import * as path from 'node:path'

export interface ResolveOptions {
  platform?: NodeJS.Platform
  env?: NodeJS.ProcessEnv
  isFile?: (file: string) => boolean
}

function defaultIsFile(file: string): boolean {
  try {
    return existsSync(file) && statSync(file).isFile()
  } catch {
    return false
  }
}

// PATH · PATHEXT로 실행 파일을 찾는다. 경로가 들어 있는 명령은 그대로 확인
export function resolveCommand(cmd: string, { platform = process.platform, env = process.env, isFile = defaultIsFile }: ResolveOptions = {}): string | undefined {
  const isWindows = platform === 'win32'
  const p = isWindows ? path.win32 : path.posix
  const Exts = isWindows
    ? ['', ...(env.PATHEXT ?? env.Pathext ?? '.COM;.EXE;.BAT;.CMD').split(';').filter(Boolean).map((ext) => ext.toLowerCase())]
    : ['']
  const candidates = (base: string) => {
    // Windows에서 확장자가 이미 붙어 있으면 그대로 먼저 본다
    if (isWindows && p.extname(base) !== '') return [base, ...Exts.slice(1).map((ext) => base + ext)]
    return Exts.map((ext) => base + ext)
  }

  // 상대 경로는 지금 폴더 기준으로 절대 경로로 바꿔 둔다 (실행은 빌드 폴더에서 하므로)
  const absolute = (file: string | undefined) => (file === undefined ? undefined : p.resolve(file))

  if (cmd.includes('/') || (isWindows && cmd.includes('\\'))) {
    return absolute(candidates(cmd).find(isFile))
  }

  const Dirs = (env.PATH ?? env.Path ?? '').split(isWindows ? ';' : ':').filter(Boolean)
  for (const dir of Dirs) {
    const found = candidates(p.join(dir.replace(/^"(.*)"$/, '$1'), cmd)).find(isFile)
    if (found) return absolute(found)
  }
  return undefined
}

// cmd.exe 인자 따옴표 처리
export function quoteCmdArg(arg: string): string {
  if (arg === '') return '""'
  if (!/[\s"&|<>^()%!,;=]/.test(arg)) return arg
  return `"${arg.replace(/"/g, '""')}"`
}

export interface SpawnPlan {
  file: string
  args: string[]
  windowsVerbatimArguments: boolean
}

// .cmd · .bat (tsc, kotlinc 등) 은 셸 없이 바로 spawn할 수 없어 cmd.exe로 감싼다
export function planSpawn(Argv: string[], options: ResolveOptions = {}): SpawnPlan {
  const platform = options.platform ?? process.platform
  const env = options.env ?? process.env
  const resolved = resolveCommand(Argv[0], options) ?? Argv[0]
  if (platform === 'win32' && /\.(cmd|bat)$/i.test(resolved)) {
    const line = [resolved, ...Argv.slice(1)].map(quoteCmdArg).join(' ')
    return {
      file: env.ComSpec ?? env.COMSPEC ?? 'cmd.exe',
      args: ['/d', '/s', '/c', `"${line}"`],
      windowsVerbatimArguments: true,
    }
  }
  return { file: resolved, args: Argv.slice(1), windowsVerbatimArguments: false }
}
