import { existsSync } from 'node:fs'
import { mkdir, readdir, readFile, writeFile } from 'node:fs/promises'
import * as path from 'node:path'
import type { ProblemRef } from '../core/problemRef'
import type { Problem } from '../judges/types'
import type { LanguageDef } from '../languages/registry'
import { tierOf } from '../solvedac/client'
import { buildProblemDoc, type DocMeta } from './problemDoc'

export const DefaultTemplates: Record<string, string> = {
  c: `#include <stdio.h>

int main(void) {

  return 0;
}
`,
  cpp: `#include <bits/stdc++.h>
using namespace std;

int main() {
  ios::sync_with_stdio(false);
  cin.tie(nullptr);

  return 0;
}
`,
  py: `import sys
input = sys.stdin.readline

`,
  java: `import java.io.*;
import java.util.*;

public class Main {
  public static void main(String[] args) throws IOException {
    BufferedReader br = new BufferedReader(new InputStreamReader(System.in));
    StringBuilder sb = new StringBuilder();

    System.out.print(sb);
  }
}
`,
  kotlin: `import java.io.*

fun main() {
  val br = BufferedReader(InputStreamReader(System.\`in\`))
  val sb = StringBuilder()

  print(sb)
}
`,
  rust: `use std::io::{self, Read, Write};

fn main() {
  let mut input = String::new();
  io::stdin().read_to_string(&mut input).unwrap();
  let mut it = input.split_ascii_whitespace();
  let mut out = io::BufWriter::new(io::stdout().lock());

  out.flush().unwrap();
}
`,
  go: `package main

import (
  "bufio"
  "fmt"
  "os"
)

func main() {
  reader := bufio.NewReader(os.Stdin)
  writer := bufio.NewWriter(os.Stdout)
  defer writer.Flush()

  _ = reader
  fmt.Fprint(writer, "")
}
`,
  js: `// Windows에는 /dev/stdin이 없으므로 0 (표준 입력) 을 읽는다
const input = require('fs').readFileSync(0, 'utf8').trim().split('\\n')

`,
  ts: `declare const require: any
// Windows에는 /dev/stdin이 없으므로 0 (표준 입력) 을 읽는다
const input: string[] = require('fs').readFileSync(0, 'utf8').trim().split('\\n')

`,
  cs: `using System.Text;

var reader = new StreamReader(Console.OpenStandardInput());
var sb = new StringBuilder();

Console.Write(sb);
`,
  swift: `import Foundation

`,
  ruby: `input = $stdin.read.split

`,
}

// 문제 폴더 : <작업 폴더>/BOJ/<티어+숫자>/<번호>/ (예 : BOJ/Bronze5/1000/). 한번 만든 폴더는 티어가 바뀌어도 옮기지 않는다
const JudgeDir: Record<string, string> = { boj: 'BOJ', doj: 'DOJ', jungol: 'JUNGOL', ana: 'ANA' }

export function judgeDirName(judge: string): string {
  return JudgeDir[judge] ?? judge.toUpperCase()
}

// solved.ac 레벨 → 폴더 이름 (Gold 1 → Gold1, 모르면 Unrated)
export function tierFolderName(level?: number): string {
  const tier = level === undefined ? undefined : tierOf(level)
  return tier ? `${tier.family}${tier.rank}` : 'Unrated'
}

export function problemFolder(root: string, ref: ProblemRef, tierFolder: string): string {
  return path.join(root, judgeDirName(ref.judge), tierFolder, ref.id)
}

// 이미 만든 문제 폴더 (티어 폴더 아무 곳에서나). 저지 폴더 이름의 대소문자는 가리지 않는다
export async function findProblemFolder(root: string, ref: ProblemRef): Promise<string | undefined> {
  let Top: string[]
  try {
    Top = await readdir(root)
  } catch {
    return undefined
  }
  for (const judgeDir of Top.filter((name) => name.toLowerCase() === ref.judge)) {
    let Tiers: string[]
    try {
      Tiers = await readdir(path.join(root, judgeDir))
    } catch {
      continue
    }
    for (const tier of Tiers) {
      const folder = path.join(root, judgeDir, tier, ref.id)
      if (existsSync(folder)) return folder
    }
  }
  return undefined
}

// 예전 형식 (<judge>/<id>.<ext>) 의 폴더
export function legacyFolder(root: string, ref: ProblemRef): string {
  return path.join(root, ref.judge)
}

export function problemFilePath(folder: string, ref: ProblemRef, lang: LanguageDef): string {
  return path.join(folder, `${ref.id}.${lang.ext[0]}`)
}

export function problemDocPath(folder: string): string {
  return path.join(folder, 'README.md')
}

// README.md가 없으면 문제 본문으로 만든다. 있으면 건드리지 않음
export async function ensureProblemDoc(folder: string, problem: Problem, meta: DocMeta = {}, memo = ''): Promise<string> {
  const file = problemDocPath(folder)
  if (existsSync(file)) return file
  await mkdir(folder, { recursive: true })
  await writeFile(file, buildProblemDoc(problem, meta, memo), { flag: 'wx' }).catch((err: NodeJS.ErrnoException) => {
    if (err.code !== 'EEXIST') throw err
  })
  return file
}

// 사용자 템플릿 폴더에 <template>.<ext> 가 있으면 그것을 쓴다
export async function loadTemplate(lang: LanguageDef, templateDir?: string): Promise<string> {
  if (templateDir) {
    const file = path.join(templateDir, `${lang.template}.${lang.ext[0]}`)
    if (existsSync(file)) return readFile(file, 'utf8')
  }
  return DefaultTemplates[lang.template] ?? ''
}

export interface EnsureResult {
  path: string
  created: boolean
}

// 파일이 없으면 템플릿으로 만들고, 있으면 건드리지 않는다
export async function ensureProblemFile(
  folder: string,
  ref: ProblemRef,
  lang: LanguageDef,
  templateDir?: string,
): Promise<EnsureResult> {
  const file = problemFilePath(folder, ref, lang)
  if (existsSync(file)) return { path: file, created: false }
  await mkdir(path.dirname(file), { recursive: true })
  await writeFile(file, await loadTemplate(lang, templateDir), { flag: 'wx' }).catch((err: NodeJS.ErrnoException) => {
    if (err.code !== 'EEXIST') throw err
  })
  return { path: file, created: true }
}

// 이미 있는 이 문제의 파일 (앞 폴더 우선, 그 안에서는 기본 언어 우선)
export function findExistingProblemFile(
  Folders: string[],
  ref: ProblemRef,
  Languages: LanguageDef[],
  preferred: string,
): { path: string, lang: LanguageDef } | undefined {
  const Ordered = [...Languages].sort((a, b) => Number(b.id === preferred) - Number(a.id === preferred))
  for (const folder of Folders) {
    for (const lang of Ordered) {
      for (const ext of lang.ext) {
        const file = path.join(folder, `${ref.id}.${ext}`)
        if (existsSync(file)) return { path: file, lang }
      }
    }
  }
  return undefined
}
