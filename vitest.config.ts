import * as path from 'node:path'
import { defineConfig } from 'vitest/config'

export default defineConfig({
  resolve: {
    // 테스트에서는 vscode 모듈 대신 흉내 낸 모듈을 쓴다
    alias: { vscode: path.resolve(__dirname, 'test/vscode-mock.ts') },
  },
  test: {
    include: ['src/**/__tests__/**/*.test.ts'],
    testTimeout: 20000,
  },
})
