// BOJ 문제 페이지 HTML을 픽스처로 저장한다 : node scripts/fetch-fixture.mjs 1000 1260 1008
import { mkdir, writeFile } from 'node:fs/promises'
import * as path from 'node:path'
import { fileURLToPath } from 'node:url'

const Ids = process.argv.slice(2)
if (Ids.length === 0) {
  console.error('사용법 : node scripts/fetch-fixture.mjs <번호> [번호 ...]')
  process.exit(1)
}

const dir = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'src', 'judges', '__fixtures__', 'boj')
await mkdir(dir, { recursive: true })

for (const id of Ids) {
  const response = await fetch(`https://www.acmicpc.net/problem/${id}`, {
    headers: {
      'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0 Safari/537.36',
      'Accept-Language': 'ko-KR,ko;q=0.9',
    },
  })
  if (response.status !== 200) {
    console.error(`${id} : HTTP ${response.status}`)
    process.exitCode = 1
    continue
  }
  const file = path.join(dir, `${id}.html`)
  await writeFile(file, await response.text())
  console.log(`${id} → ${file}`)
  // 요청 간격
  await new Promise((resolve) => setTimeout(resolve, 1000))
}
