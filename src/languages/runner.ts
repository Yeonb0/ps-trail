import { spawn } from 'node:child_process'
import { existsSync } from 'node:fs'
import { copyFile, mkdir, readFile, rm, writeFile } from 'node:fs/promises'
import * as path from 'node:path'
import { hashSource } from '../core/hash'
import { buildVars, expandCommand, type LanguageDef } from './registry'
import { planSpawn } from './resolve'

export const OutputLimit = 1024 * 1024
const CompileTimeoutMs = 60_000
const OkMarker = '.ok'

export interface Prepared {
  kind: 'ready'
  argv: string[]
  cwd: string
  hash: string
  compiled: boolean
}

export interface CompileError {
  kind: 'compile-error'
  message: string
}

export type PrepareResult = Prepared | CompileError

export interface RunResult {
  kind: 'ok' | 'runtime-error' | 'timeout'
  stdout: string
  stderr: string
  timeMs: number
  exitCode: number | null
}

// 같은 해시를 동시에 컴파일하지 않도록 진행 중인 작업을 공유
const InFlight = new Map<string, Promise<PrepareResult>>()

// 빌드 폴더가 필요한 언어 : 컴파일하거나, 정해진 파일 이름 · 보조 파일이 있는 경우
function needsBuildDir(lang: LanguageDef): boolean {
  return Boolean(lang.compile || lang.srcName || lang.files)
}

export async function prepare(src: string, lang: LanguageDef, buildRoot: string): Promise<PrepareResult> {
  const source = await readFile(src, 'utf8')
  const recipe = JSON.stringify({ compile: lang.compile ?? '', srcName: lang.srcName ?? '', files: lang.files ?? {} })
  const hash = hashSource(source, lang.id, recipe)
  const dir = path.join(buildRoot, hash)
  const cwd = path.dirname(src)
  const buildSrc = lang.srcName ? path.join(dir, lang.srcName) : src
  const Vars = buildVars({ src: buildSrc, dir })
  const ready = (compiled: boolean): Prepared => ({ kind: 'ready', argv: expandCommand(lang.run, Vars), cwd, hash, compiled })

  if (!needsBuildDir(lang)) return ready(false)
  if (existsSync(path.join(dir, OkMarker))) return ready(false)

  const pending = InFlight.get(dir)
  if (pending) return pending

  const job = (async (): Promise<PrepareResult> => {
    await rm(dir, { recursive: true, force: true })
    await mkdir(dir, { recursive: true })
    if (lang.srcName) await copyFile(src, buildSrc)
    for (const [name, body] of Object.entries(lang.files ?? {})) await writeFile(path.join(dir, name), body)

    if (lang.compile) {
      const result = await exec(expandCommand(lang.compile, Vars), '', CompileTimeoutMs, dir)
      if (result.kind !== 'ok') {
        await rm(dir, { recursive: true, force: true })
        const message = result.kind === 'timeout'
          ? '컴파일 시간이 초과되었습니다'
          : (result.stderr + result.stdout).trim() || `컴파일러 종료 코드 ${result.exitCode}`
        return { kind: 'compile-error', message }
      }
    }
    await writeFile(path.join(dir, OkMarker), '')
    return ready(Boolean(lang.compile))
  })()

  InFlight.set(dir, job)
  try {
    return await job
  } finally {
    InFlight.delete(dir)
  }
}

export function run(prepared: Prepared, input: string, timeLimitMs: number): Promise<RunResult> {
  return exec(prepared.argv, input, timeLimitMs, prepared.cwd)
}

// 셸 없이 실행하고 stdin을 닫는다. 시간이 넘으면 프로세스 트리를 끝낸다
export function exec(Argv: string[], input: string, timeLimitMs: number, cwd: string): Promise<RunResult> {
  return new Promise((resolve) => {
    const isWindows = process.platform === 'win32'
    const start = performance.now()
    const Stdout = new Collector()
    const Stderr = new Collector()
    let timedOut = false
    let settled = false

    const plan = planSpawn(Argv)
    const child = spawn(plan.file, plan.args, {
      cwd,
      shell: false,
      windowsVerbatimArguments: plan.windowsVerbatimArguments,
      windowsHide: true,
      detached: !isWindows,
      stdio: ['pipe', 'pipe', 'pipe'],
    })

    const finish = (result: Omit<RunResult, 'timeMs' | 'stdout' | 'stderr'> & { stderr?: string }) => {
      if (settled) return
      settled = true
      clearTimeout(timer)
      resolve({
        kind: result.kind,
        exitCode: result.exitCode,
        stdout: Stdout.text(),
        stderr: result.stderr ?? Stderr.text(),
        timeMs: Math.round(performance.now() - start),
      })
    }

    const timer = setTimeout(() => {
      timedOut = true
      killTree(child.pid, isWindows)
    }, timeLimitMs)

    child.stdout.on('data', (chunk: Buffer) => Stdout.push(chunk))
    child.stderr.on('data', (chunk: Buffer) => Stderr.push(chunk))

    child.on('error', (err: NodeJS.ErrnoException) => {
      const message = err.code === 'ENOENT' ? `실행 파일을 찾을 수 없습니다 : ${Argv[0]}` : err.message
      finish({ kind: 'runtime-error', exitCode: null, stderr: message })
    })

    child.on('close', (code, signal) => {
      if (timedOut) finish({ kind: 'timeout', exitCode: code })
      else if (code === 0) finish({ kind: 'ok', exitCode: 0 })
      else finish({ kind: 'runtime-error', exitCode: code ?? (signal ? -1 : null) })
    })

    // 프로그램이 입력을 다 읽기 전에 끝나면 EPIPE가 날 수 있으므로 무시
    child.stdin.on('error', () => {})
    child.stdin.end(input)
  })
}

function killTree(pid: number | undefined, isWindows: boolean): void {
  if (pid === undefined) return
  try {
    if (isWindows) {
      spawn('taskkill', ['/T', '/F', '/PID', String(pid)], { windowsHide: true, stdio: 'ignore' })
    } else {
      process.kill(-pid, 'SIGKILL')
    }
  } catch {
    // 이미 끝난 프로세스
  }
}

class Collector {
  private Chunks: Buffer[] = []
  private size = 0
  truncated = false

  push(chunk: Buffer): void {
    if (this.size >= OutputLimit) {
      this.truncated = true
      return
    }
    const room = OutputLimit - this.size
    const piece = chunk.length > room ? chunk.subarray(0, room) : chunk
    if (piece.length < chunk.length) this.truncated = true
    this.Chunks.push(piece)
    this.size += piece.length
  }

  text(): string {
    const body = Buffer.concat(this.Chunks).toString('utf8')
    return this.truncated ? `${body}\n… (1 MB에서 잘림)` : body
  }
}
