import { mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import * as path from 'node:path'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import type { Problem } from '../../judges/types'
import { DefaultLanguages, getLanguage } from '../../languages/registry'
import {
  ensureProblemDoc, ensureProblemFile, findExistingProblemFile, findProblemFolder,
  legacyFolder, problemFilePath, problemFolder, tierFolderName,
} from '../files'
import { extractMemo } from '../problemDoc'

const ref = { judge: 'boj' as const, id: '1000' }
const cpp = getLanguage('cpp')!
const py = getLanguage('py')!
let root = ''
let folder = ''

beforeEach(async () => {
  root = await mkdtemp(path.join(tmpdir(), 'pstrail-files-'))
  folder = problemFolder(root, ref, 'Bronze5')
})

afterEach(async () => {
  await rm(root, { recursive: true, force: true })
})

describe('문제 폴더', () => {
  it('BOJ/<티어+숫자>/<번호>/<번호>.<확장자>', () => {
    expect(folder).toBe(path.join(root, 'BOJ', 'Bronze5', '1000'))
    expect(problemFilePath(folder, ref, cpp)).toBe(path.join(root, 'BOJ', 'Bronze5', '1000', '1000.cpp'))
  })

  it('티어 폴더 이름', () => {
    expect(tierFolderName(1)).toBe('Bronze5')
    expect(tierFolderName(5)).toBe('Bronze1')
    expect(tierFolderName(15)).toBe('Gold1')
    expect(tierFolderName(30)).toBe('Ruby1')
    expect(tierFolderName(0)).toBe('Unrated')
    expect(tierFolderName(undefined)).toBe('Unrated')
  })

  it('이미 만든 폴더를 티어와 상관없이 찾음 (티어가 바뀌어도 옮기지 않음)', async () => {
    expect(await findProblemFolder(root, ref)).toBeUndefined()
    await ensureProblemFile(problemFolder(root, ref, 'Silver3'), ref, cpp)
    expect(await findProblemFolder(root, ref)).toBe(path.join(root, 'BOJ', 'Silver3', '1000'))
    expect(await findProblemFolder(root, { judge: 'boj', id: '1001' })).toBeUndefined()
  })

  it('저지 폴더 대소문자는 가리지 않음', async () => {
    await mkdir(path.join(root, 'boj', 'Gold2', '1000'), { recursive: true })
    expect(await findProblemFolder(root, ref)).toBe(path.join(root, 'boj', 'Gold2', '1000'))
  })
})

describe('ensureProblemFile', () => {
  it('없으면 C++ 템플릿으로 만듦', async () => {
    const result = await ensureProblemFile(folder, ref, cpp)
    expect(result.created).toBe(true)
    const body = await readFile(result.path, 'utf8')
    expect(body).toContain('using namespace std;')
    expect(body).toContain('ios::sync_with_stdio(false);')
  })

  it('Python 템플릿', async () => {
    const result = await ensureProblemFile(folder, ref, py)
    expect(await readFile(result.path, 'utf8')).toContain('input = sys.stdin.readline')
  })

  it('있으면 건드리지 않음', async () => {
    const file = problemFilePath(folder, ref, cpp)
    await mkdir(path.dirname(file), { recursive: true })
    await writeFile(file, 'mine')
    const result = await ensureProblemFile(folder, ref, cpp)
    expect(result.created).toBe(false)
    expect(await readFile(file, 'utf8')).toBe('mine')
  })

  it('사용자 템플릿 폴더가 우선', async () => {
    const templateDir = path.join(root, 'tpl')
    await mkdir(templateDir)
    await writeFile(path.join(templateDir, 'cpp.cpp'), '// my template\n')
    const result = await ensureProblemFile(folder, ref, cpp, templateDir)
    expect(await readFile(result.path, 'utf8')).toBe('// my template\n')
  })
})

describe('ensureProblemDoc', () => {
  const problem: Problem = {
    judge: 'boj', id: '1000', title: 'A+B', timeLimitMs: 2000, memoryLimitMb: 128, isSpecialJudge: false,
    Sections: [{ title: '문제', html: '<p>더하기</p>' }], Samples: [{ input: '1 2', output: '3' }], url: 'u', fetchedAt: '',
  }

  it('없으면 만들고, 있으면 건드리지 않음', async () => {
    const file = await ensureProblemDoc(folder, problem, { tierLabel: 'Bronze V' }, '예전 메모')
    const body = await readFile(file, 'utf8')
    expect(body).toMatch(/^# \[Bronze V \/ 1000\] A\+B/)
    expect(extractMemo(body)).toBe('예전 메모')
    await writeFile(file, '내가 고친 노트')
    await ensureProblemDoc(folder, problem)
    expect(await readFile(file, 'utf8')).toBe('내가 고친 노트')
  })
})

describe('findExistingProblemFile', () => {
  it('앞 폴더 우선, 그 안에서 기본 언어 우선', async () => {
    await ensureProblemFile(folder, ref, cpp)
    await ensureProblemFile(folder, ref, py)
    await ensureProblemFile(legacyFolder(root, ref), ref, py)
    expect(findExistingProblemFile([folder, legacyFolder(root, ref)], ref, DefaultLanguages, 'py')?.path).toBe(path.join(folder, '1000.py'))
    expect(findExistingProblemFile([folder], ref, DefaultLanguages, 'cpp')?.lang.id).toBe('cpp')
  })

  it('예전 형식 파일도 찾음', async () => {
    await ensureProblemFile(legacyFolder(root, ref), ref, cpp)
    expect(findExistingProblemFile([folder, legacyFolder(root, ref)], ref, DefaultLanguages, 'cpp')?.path).toBe(path.join(root, 'boj', '1000.cpp'))
  })

  it('없으면 undefined', () => {
    expect(findExistingProblemFile([folder], ref, DefaultLanguages, 'cpp')).toBeUndefined()
  })
})
