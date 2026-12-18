import { tmpdir } from 'node:os'
import { buildVars, expandCommand, installHint, type LanguageDef } from '../languages/registry'
import type { RunResult } from '../languages/runner'

export interface DoctorRow {
  id: string
  name: string
  command: string
  ok: boolean
  version?: string
  error?: string
  install?: string
}

export type ExecFn = (Argv: string[], input: string, timeLimitMs: number, cwd: string) => Promise<RunResult>

const VersionTimeoutMs = 20_000

// 버전 출력에서 첫 의미 있는 줄 (JVM이 붙이는 "Picked up ..." 줄은 건너뜀)
export function firstVersionLine(output: string): string | undefined {
  return output
    .split(/\r?\n/)
    .map((line) => line.trim())
    .find((line) => line !== '' && !/^Picked up /.test(line) && !/^NOTE: Picked up/.test(line))
}

export async function diagnose(Languages: LanguageDef[], exec: ExecFn, platform: NodeJS.Platform = process.platform): Promise<DoctorRow[]> {
  const Vars = buildVars({ src: '', dir: '', platform })
  return Promise.all(Languages.map(async (lang): Promise<DoctorRow> => {
    const base = { id: lang.id, name: lang.name, install: installHint(lang, platform) }
    if (!lang.version) return { ...base, command: '', ok: false, error: '진단 명령이 없습니다 (version)' }
    const Argv = expandCommand(lang.version, Vars)
    const command = Argv.join(' ')
    const result = await exec(Argv, '', VersionTimeoutMs, tmpdir())
    const version = firstVersionLine(`${result.stdout}\n${result.stderr}`)
    if (result.kind === 'ok') return { ...base, command, ok: true, version }
    const error = result.kind === 'timeout' ? '응답이 없습니다 (시간 초과)' : (version ?? `종료 코드 ${result.exitCode}`)
    return { ...base, command, ok: false, error }
  }))
}
