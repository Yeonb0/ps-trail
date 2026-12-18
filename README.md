# PS Trail (가칭)

solved.ac에 연동된 저지의 문제를 VS Code에서 열고, 예제를 돌리고, 풀이 과정을 기록하는 확장입니다. 설계는 `docs/superpowers/specs/2026-12-18-ps-trail-design.md`, 진행 단계는 `.devlog/config.yml` 에 있습니다.

## 지금 되는 것 (Phase 1)

- `PS Trail : 문제 열기` → 번호 (`1000`, `B1000`) 입력 → BOJ 본문 · 예제 로드 (`.pstrail/cache/` 에 캐시)
- `<작업 폴더>/boj/<번호>.cpp` · `.py` 를 템플릿으로 만들고 문제 패널에서 예제 실행 · 판정
- 컴파일은 원본 해시로 한 번만, 실행은 비동기 `spawn`, 시간 초과 시 프로세스 트리 종료

## 개발

```sh
pnpm install
pnpm test        # vitest (g++ · python이 있으면 러너 통합 테스트도 돈다)
pnpm build       # dist/extension.js
pnpm package     # .vsix
```

BOJ 픽스처 받기 : `node scripts/fetch-fixture.mjs 1000 1260 1008` → `src/judges/__fixtures__/boj/`
