import { createHash } from 'node:crypto'

// 원본 + 언어 + 컴파일 명령이 같으면 같은 빌드 결과를 쓴다
export function hashSource(source: string, langId: string, compileCmd = ''): string {
  return createHash('sha256').update(`${langId}\0${compileCmd}\0`).update(source).digest('hex').slice(0, 16)
}
