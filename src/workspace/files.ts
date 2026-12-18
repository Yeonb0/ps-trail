import { existsSync } from 'node:fs'
import { mkdir, readFile, writeFile } from 'node:fs/promises'
import * as path from 'node:path'
import type { ProblemRef } from '../core/problemRef'
import type { LanguageDef } from '../languages/registry'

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

export function problemFilePath(root: string, ref: ProblemRef, lang: LanguageDef): string {
  return path.join(root, ref.judge, `${ref.id}.${lang.ext[0]}`)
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
  root: string,
  ref: ProblemRef,
  lang: LanguageDef,
  templateDir?: string,
): Promise<EnsureResult> {
  const file = problemFilePath(root, ref, lang)
  if (existsSync(file)) return { path: file, created: false }
  await mkdir(path.dirname(file), { recursive: true })
  await writeFile(file, await loadTemplate(lang, templateDir), { flag: 'wx' }).catch((err: NodeJS.ErrnoException) => {
    if (err.code !== 'EEXIST') throw err
  })
  return { path: file, created: true }
}

// 작업 폴더에 이미 있는 이 문제의 파일 (기본 언어 우선)
export function findExistingProblemFile(
  root: string,
  ref: ProblemRef,
  Languages: LanguageDef[],
  preferred: string,
): { path: string, lang: LanguageDef } | undefined {
  const Ordered = [...Languages].sort((a, b) => Number(b.id === preferred) - Number(a.id === preferred))
  for (const lang of Ordered) {
    for (const ext of lang.ext) {
      const file = path.join(root, ref.judge, `${ref.id}.${ext}`)
      if (existsSync(file)) return { path: file, lang }
    }
  }
  return undefined
}
