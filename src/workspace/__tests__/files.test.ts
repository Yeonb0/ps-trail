import { mkdtemp, readFile, rm, writeFile, mkdir } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import * as path from 'node:path'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { DefaultLanguages, getLanguage } from '../../languages/registry'
import { ensureProblemFile, findExistingProblemFile, problemFilePath } from '../files'

const ref = { judge: 'boj' as const, id: '1000' }
const cpp = getLanguage('cpp')!
const py = getLanguage('py')!
let root = ''

beforeEach(async () => {
  root = await mkdtemp(path.join(tmpdir(), 'pstrail-files-'))
})

afterEach(async () => {
  await rm(root, { recursive: true, force: true })
})

describe('problemFilePath', () => {
  it('<judge>/<id>.<ext>', () => {
    expect(problemFilePath(root, ref, cpp)).toBe(path.join(root, 'boj', '1000.cpp'))
  })
})

describe('ensureProblemFile', () => {
  it('없으면 C++ 템플릿으로 만듦', async () => {
    const result = await ensureProblemFile(root, ref, cpp)
    expect(result.created).toBe(true)
    const body = await readFile(result.path, 'utf8')
    expect(body).toContain('using namespace std;')
    expect(body).toContain('ios::sync_with_stdio(false);')
  })

  it('Python 템플릿', async () => {
    const result = await ensureProblemFile(root, ref, py)
    expect(await readFile(result.path, 'utf8')).toContain('input = sys.stdin.readline')
  })

  it('있으면 건드리지 않음', async () => {
    const file = problemFilePath(root, ref, cpp)
    await mkdir(path.dirname(file), { recursive: true })
    await writeFile(file, 'mine')
    const result = await ensureProblemFile(root, ref, cpp)
    expect(result.created).toBe(false)
    expect(await readFile(file, 'utf8')).toBe('mine')
  })

  it('사용자 템플릿 폴더가 우선', async () => {
    const templateDir = path.join(root, 'tpl')
    await mkdir(templateDir)
    await writeFile(path.join(templateDir, 'cpp.cpp'), '// my template\n')
    const result = await ensureProblemFile(root, ref, cpp, templateDir)
    expect(await readFile(result.path, 'utf8')).toBe('// my template\n')
  })
})

describe('findExistingProblemFile', () => {
  it('기본 언어 파일을 먼저 찾음', async () => {
    await ensureProblemFile(root, ref, cpp)
    await ensureProblemFile(root, ref, py)
    expect(findExistingProblemFile(root, ref, DefaultLanguages, 'py')?.lang.id).toBe('py')
    expect(findExistingProblemFile(root, ref, DefaultLanguages, 'cpp')?.lang.id).toBe('cpp')
  })

  it('없으면 undefined', () => {
    expect(findExistingProblemFile(root, ref, DefaultLanguages, 'cpp')).toBeUndefined()
  })
})
