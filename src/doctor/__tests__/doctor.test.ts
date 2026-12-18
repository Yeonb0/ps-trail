import { describe, expect, it } from 'vitest'
import type { LanguageDef } from '../../languages/registry'
import type { RunResult } from '../../languages/runner'
import { diagnose, firstVersionLine, type ExecFn } from '../doctor'

const result = (kind: RunResult['kind'], stdout: string, stderr = '', exitCode: number | null = 0): RunResult =>
  ({ kind, stdout, stderr, exitCode, timeMs: 1 })

const Langs: LanguageDef[] = [
  { id: 'cpp', name: 'C++17', ext: ['cpp'], run: '{out}', template: 'cpp', timeFactor: 1, version: 'g++ --version', install: { win32: 'winget install gcc' } },
  { id: 'java', name: 'Java', ext: ['java'], run: 'java Main', template: 'java', timeFactor: 2, version: 'javac -version' },
  { id: 'py', name: 'Python 3', ext: ['py'], run: '{python} {src}', template: 'py', timeFactor: 3, version: '{python} --version' },
  { id: 'kt', name: 'Kotlin', ext: ['kt'], run: 'x', template: 'kt', timeFactor: 1, version: 'kotlinc -version', install: { win32: 'winget install kotlin' } },
  { id: 'none', name: 'None', ext: ['n'], run: 'x', template: 'n', timeFactor: 1 },
]

describe('firstVersionLine', () => {
  it('JVM 안내 줄과 빈 줄을 건너뜀', () => {
    expect(firstVersionLine('\nPicked up JAVA_TOOL_OPTIONS: -X\njavac 21.0.1\n')).toBe('javac 21.0.1')
    expect(firstVersionLine('')).toBeUndefined()
  })
})

describe('diagnose', () => {
  it('있음 · 버전 · 없음 · 설치 안내', async () => {
    const Calls: string[][] = []
    const exec: ExecFn = async (Argv) => {
      Calls.push(Argv)
      if (Argv[0] === 'g++') return result('ok', 'g++ (MinGW) 14.2.0\nCopyright')
      if (Argv[0] === 'javac') return result('ok', '', 'javac 21.0.1')
      if (Argv[0] === 'python') return result('ok', 'Python 3.12.1')
      return result('runtime-error', '', '실행 파일을 찾을 수 없습니다 : kotlinc', null)
    }
    const Rows = await diagnose(Langs, exec, 'win32')
    expect(Calls.map((argv) => argv[0])).toEqual(['g++', 'javac', 'python', 'kotlinc'])
    expect(Rows[0]).toMatchObject({ ok: true, version: 'g++ (MinGW) 14.2.0', install: 'winget install gcc' })
    expect(Rows[1]).toMatchObject({ ok: true, version: 'javac 21.0.1' })
    expect(Rows[2]).toMatchObject({ ok: true, command: 'python --version' })
    expect(Rows[3]).toMatchObject({ ok: false, error: '실행 파일을 찾을 수 없습니다 : kotlinc', install: 'winget install kotlin' })
    expect(Rows[4]).toMatchObject({ ok: false, error: expect.stringMatching(/진단 명령/) })
  })

  it('시간 초과', async () => {
    const Rows = await diagnose([Langs[0]], async () => result('timeout', ''), 'linux')
    expect(Rows[0]).toMatchObject({ ok: false, error: expect.stringMatching(/시간 초과/) })
  })
})
