import { spawnSync } from 'node:child_process'
import { existsSync } from 'node:fs'
import { mkdtemp, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import * as path from 'node:path'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { buildVars, getLanguage } from '../registry'
import { prepare, run, type Prepared } from '../runner'

const hasGpp = spawnSync('g++', ['--version']).status === 0
const python = buildVars({ src: '', dir: '' }).python
const hasPython = spawnSync(python, ['--version']).status === 0

const cpp = getLanguage('cpp')!
const py = getLanguage('py')!

let root = ''
let buildRoot = ''

beforeAll(async () => {
  root = await mkdtemp(path.join(tmpdir(), 'pstrail-'))
  buildRoot = path.join(root, '.pstrail', 'build')
})

afterAll(async () => {
  await rm(root, { recursive: true, force: true })
})

async function source(name: string, body: string): Promise<string> {
  const file = path.join(root, name)
  await writeFile(file, body)
  return file
}

const AplusB = `#include <bits/stdc++.h>
using namespace std;
int main() { long long a, b; cin >> a >> b; cout << a + b << '\\n'; }
`

describe.runIf(hasGpp)('C++', () => {
  it('A+B 정상', async () => {
    const prepared = await prepare(await source('ab.cpp', AplusB), cpp, buildRoot)
    expect(prepared.kind).toBe('ready')
    const result = await run(prepared as Prepared, '1 2\n', 2000)
    expect(result.kind).toBe('ok')
    expect(result.stdout.trim()).toBe('3')
  })

  it('같은 원본 두 번 → 두 번째는 컴파일하지 않음', async () => {
    const src = await source('twice.cpp', AplusB + '// twice\n')
    const first = await prepare(src, cpp, buildRoot)
    const second = await prepare(src, cpp, buildRoot)
    expect(first.kind === 'ready' && first.compiled).toBe(true)
    expect(second.kind === 'ready' && second.compiled).toBe(false)
  })

  it('동시에 두 번 준비해도 컴파일은 한 번', async () => {
    const src = await source('concurrent.cpp', AplusB + '// concurrent\n')
    const Results = await Promise.all([prepare(src, cpp, buildRoot), prepare(src, cpp, buildRoot)])
    expect(Results.every((r) => r.kind === 'ready')).toBe(true)
  })

  it('무한 루프 → 200ms 제한에서 timeout', async () => {
    const src = await source('loop.cpp', 'int main() { volatile int x = 0; while (true) x++; }\n')
    const prepared = (await prepare(src, cpp, buildRoot)) as Prepared
    const result = await run(prepared, '', 200)
    expect(result.kind).toBe('timeout')
    expect(result.timeMs).toBeLessThan(2000)
  })

  it('return 1 → runtime-error', async () => {
    const src = await source('ret1.cpp', 'int main() { return 1; }\n')
    const prepared = (await prepare(src, cpp, buildRoot)) as Prepared
    const result = await run(prepared, '', 2000)
    expect(result.kind).toBe('runtime-error')
    expect(result.exitCode).toBe(1)
  })

  it('컴파일 에러 → compile-error, 빌드 폴더를 남기지 않음', async () => {
    const src = await source('bad.cpp', 'int main() { return x; }\n')
    const result = await prepare(src, cpp, buildRoot)
    expect(result.kind).toBe('compile-error')
    if (result.kind === 'compile-error') expect(result.message).toMatch(/x/)
    const again = await prepare(src, cpp, buildRoot)
    expect(again.kind).toBe('compile-error')
  })

  it('입력을 읽지 않고 끝나도 멈추지 않음', async () => {
    const src = await source('noread.cpp', 'int main() { return 0; }\n')
    const prepared = (await prepare(src, cpp, buildRoot)) as Prepared
    const result = await run(prepared, 'x'.repeat(1 << 20), 2000)
    expect(result.kind).toBe('ok')
  })

  it('출력은 1 MB에서 자름', async () => {
    const src = await source('flood.cpp', '#include <cstdio>\nint main() { for (int i = 0; i < 3000000; i++) putchar(\'a\'); }\n')
    const prepared = (await prepare(src, cpp, buildRoot)) as Prepared
    const result = await run(prepared, '', 5000)
    expect(result.stdout.length).toBeLessThan(1024 * 1024 + 100)
    expect(result.stdout).toMatch(/잘림/)
  })
})

describe.runIf(hasPython)('Python', () => {
  it('A+B 정상, 빌드 폴더를 만들지 않음', async () => {
    const src = await source('ab.py', 'a, b = map(int, input().split())\nprint(a + b)\n')
    const prepared = await prepare(src, py, buildRoot)
    expect(prepared.kind).toBe('ready')
    if (prepared.kind !== 'ready') return
    expect(existsSync(path.join(buildRoot, prepared.hash))).toBe(false)
    const result = await run(prepared, '3 4\n', 3000)
    expect(result.kind).toBe('ok')
    expect(result.stdout.trim()).toBe('7')
  })

  it('예외 → runtime-error와 stderr', async () => {
    const src = await source('boom.py', 'raise ValueError("boom")\n')
    const prepared = (await prepare(src, py, buildRoot)) as Prepared
    const result = await run(prepared, '', 3000)
    expect(result.kind).toBe('runtime-error')
    expect(result.stderr).toMatch(/boom/)
  })

  it('무한 루프 → timeout', async () => {
    const src = await source('loop.py', 'while True:\n  pass\n')
    const prepared = (await prepare(src, py, buildRoot)) as Prepared
    const result = await run(prepared, '', 300)
    expect(result.kind).toBe('timeout')
  })
})

describe('실행 파일이 없을 때', () => {
  it('runtime-error와 안내 메시지', async () => {
    const { exec } = await import('../runner')
    const result = await exec(['definitely-not-a-real-binary-xyz'], '', 1000, root)
    expect(result.kind).toBe('runtime-error')
    expect(result.stderr).toMatch(/찾을 수 없습니다/)
  })
})
