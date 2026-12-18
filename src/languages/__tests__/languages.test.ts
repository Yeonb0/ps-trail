import { mkdtemp, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import * as path from 'node:path'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { DefaultTemplates } from '../../workspace/files'
import { buildVars, DefaultLanguages, expandCommand, type LanguageDef } from '../registry'
import { resolveCommand } from '../resolve'
import { prepare, run, type Prepared } from '../runner'

// 언어마다 A+B 정답
const AplusB: Record<string, string> = {
  c: '#include <stdio.h>\nint main(void) { long long a, b; scanf("%lld %lld", &a, &b); printf("%lld\\n", a + b); return 0; }\n',
  cpp: '#include <bits/stdc++.h>\nusing namespace std;\nint main() { long long a, b; cin >> a >> b; cout << a + b << "\\n"; }\n',
  py: 'a, b = map(int, input().split())\nprint(a + b)\n',
  pypy: 'a, b = map(int, input().split())\nprint(a + b)\n',
  java: 'import java.util.*;\npublic class Main { public static void main(String[] args) { Scanner sc = new Scanner(System.in); long a = sc.nextLong(), b = sc.nextLong(); System.out.println(a + b); } }\n',
  kotlin: 'fun main() { val (a, b) = readLine()!!.trim().split(" ").map { it.toLong() }; println(a + b) }\n',
  rust: 'use std::io::Read;\nfn main() { let mut s = String::new(); std::io::stdin().read_to_string(&mut s).unwrap(); let v: Vec<i64> = s.split_whitespace().map(|x| x.parse().unwrap()).collect(); println!("{}", v[0] + v[1]); }\n',
  go: 'package main\nimport "fmt"\nfunc main() { var a, b int64; fmt.Scan(&a, &b); fmt.Println(a + b) }\n',
  js: "const [a, b] = require('fs').readFileSync(0, 'utf8').trim().split(/\\s+/).map(Number)\nconsole.log(a + b)\n",
  ts: "declare const require: any\nconst [a, b]: number[] = require('fs').readFileSync(0, 'utf8').trim().split(/\\s+/).map(Number)\nconsole.log(a + b)\n",
  cs: 'var p = Console.ReadLine()!.Split(\' \', StringSplitOptions.RemoveEmptyEntries).Select(long.Parse).ToArray();\nConsole.WriteLine(p[0] + p[1]);\n',
  swift: 'let p = readLine()!.split(separator: " ").map { Int($0)! }\nprint(p[0] + p[1])\n',
  ruby: 'a, b = $stdin.read.split.map(&:to_i)\nputs a + b\n',
}

function installed(lang: LanguageDef): boolean {
  const first = expandCommand(lang.version ?? lang.run, buildVars({ src: 'x', dir: 'y' }))[0]
  return resolveCommand(first) !== undefined
}

let root = ''
beforeAll(async () => {
  root = await mkdtemp(path.join(tmpdir(), 'pstrail-langs-'))
})
afterAll(async () => {
  await rm(root, { recursive: true, force: true })
})

async function runSource(lang: LanguageDef, name: string, body: string, input: string) {
  const dir = path.join(root, lang.id)
  await import('node:fs/promises').then((fs) => fs.mkdir(dir, { recursive: true }))
  const src = path.join(dir, `${name}.${lang.ext[0]}`)
  await writeFile(src, body)
  const prepared = await prepare(src, lang, path.join(root, '.pstrail', 'build'))
  if (prepared.kind === 'compile-error') throw new Error(`${lang.id} 컴파일 에러\n${prepared.message}`)
  return run(prepared as Prepared, input, 20_000)
}

describe('모든 기본 언어에 A+B 정답과 템플릿이 있음', () => {
  it.each(DefaultLanguages.map((lang) => [lang.id, lang] as const))('%s', (_, lang) => {
    expect(AplusB[lang.id]).toBeTruthy()
    expect(DefaultTemplates[lang.template]).toBeTruthy()
  })
})

for (const lang of DefaultLanguages) {
  describe.runIf(installed(lang))(`${lang.name}`, () => {
    it('A+B', async () => {
      const result = await runSource(lang, '1000', AplusB[lang.id], '1 2\n')
      expect(result.stderr === '' || result.kind === 'ok', result.stderr).toBe(true)
      expect(result.kind).toBe('ok')
      expect(result.stdout.trim()).toBe('3')
    }, 120_000)

    it('템플릿이 빈 입력으로 그대로 돈다', async () => {
      const result = await runSource(lang, 'template', DefaultTemplates[lang.template], '')
      expect(result.kind, result.stderr).toBe('ok')
    }, 120_000)
  })
}
