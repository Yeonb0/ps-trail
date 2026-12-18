# PS Trail

알고리즘 문제를 VS Code에서 열고 (지금은 BOJ), 예제를 돌리고, 틀리면 답 대신 한 단계씩 짚어 주는 힌트를 받고, 맞히면 풀이 기록을 블로그 글 초안으로 남기는 확장입니다. 목적은 **문제를 푸는 과정 자체를 기록으로 남기는 것**입니다.

## 기능

- **문제 열기** : 왼쪽 액티비티 바의 PS Trail 아이콘 → 문제 열기 → `1000` 또는 `B1000`. 본문과 예제가 오른쪽 패널에 뜨고, 문제마다 `<작업 폴더>/BOJ/<티어>/<번호>/` 폴더 (예 : `BOJ/Bronze5/1000/`) 에 코드 파일과 `README.md` 가 만들어집니다. 티어는 solved.ac에서 가져오고, 못 가져오면 처음 열 때 한 번 묻습니다. 한번 만든 폴더는 티어가 바뀌어도 옮기지 않습니다. 연 문제는 `.pstrail/cache/` 에 캐시되어 오프라인에서도 볼 수 있습니다.
- **예제 실행** : 12개 언어 (C, C++, Python, PyPy, Java, Kotlin, Rust, Go, JavaScript, TypeScript, C#, Swift, Ruby). 컴파일은 원본이 바뀔 때만 하고, 실행은 비동기라 에디터가 멈추지 않습니다. 시간 초과면 프로세스 트리를 종료합니다. 스페셜 저지 문제는 판정 대신 출력을 나란히 보여 줍니다.
- **환경 진단** : 언어마다 컴파일러 · 런타임이 있는지 확인하고, 없으면 설치 명령 (Windows는 `winget`) 을 터미널에 입력해 줍니다. 설치는 직접 Enter로 실행합니다.
- **제출 추적** : [제출하기] 를 누르면 코드를 복사하고 BOJ 제출 페이지를 엽니다 (자동 제출은 하지 않습니다). 제출하면 3초마다 제출 현황을 확인해 결과를 패널에 띄웁니다 (최대 5분).
- **단계형 힌트** : 틀리면 ① 방향 → ② 의심 줄 (에디터에 강조) → ③ 반례 (바로 실행해 볼 수 있음) 순서로 한 단계씩 엽니다. 정답 코드는 주지 않으며, 3줄 넘는 코드 블록이 오면 다시 요청하고 그래도 오면 지웁니다.
- **문제 노트 (`README.md`)** : 문제 본문 · 예제, 풀이 메모, 시행착오 (제출 · 힌트마다 자동 갱신) 가 들어갑니다. 메모는 이 파일이 원본이고 패널의 메모 칸과 동기화됩니다. 문제 본문은 개인 폴더에만 두고 사이트 글에는 넣지 않습니다.
- **풀이 기록** : 실행 · 제출 · 힌트 · 메모가 `.pstrail/trail/` 에 시간 순서로 남습니다.
- **사이트 글 초안** : 맞히면 [사이트 글 초안 만들기] → 메모 원문, 시행착오 (판정 · 힌트 · 고친 줄), 정답 코드로 마크다운을 만듭니다. 다듬은 뒤 `PS Trail : 사이트 PR 올리기` 로 `Yeonb0/yeonbora-site` 에 `draft: true` PR을 엽니다 (VS Code GitHub 로그인 사용).
- **solved.ac 연결** : backstage.solved.ac 에 앱을 등록하고 `PS Trail : solved.ac 앱 설정` 으로 Client ID · Secret을 넣으면 공식 API v4로 티어 · 태그 · 검색을 씁니다 (로그인은 선택). Secret은 SecretStorage에만 저장합니다.
- **문제 검색** : 번호 (`1000`, `B1000`) 를 넣으면 바로 열고, 그 밖에는 solved.ac 검색 문법 그대로 (`tier:g5..g1 #dp -@아이디`). API가 막혀 있으면 브라우저에서 같은 검색을 엽니다.

## 설정

| 설정 | 기본값 | 설명 |
|---|---|---|
| `psTrail.bojHandle` | | 제출 결과를 확인할 BOJ 아이디 |
| `psTrail.defaultLanguage` | `cpp` | 새 문제 파일의 언어 |
| `psTrail.timeMultiplier` | `2` | 예제 시간 제한 = 문제 제한 × 언어 배수 × 이 값 |
| `psTrail.languages` | `[]` | 언어 정의를 `id` 기준으로 덮어쓰거나 추가 |
| `psTrail.templateDir` | | 사용자 템플릿 폴더 (`cpp.cpp` 등) |
| `psTrail.hintProvider` | `vscode-lm` | 힌트 AI : `vscode-lm` (Copilot) 또는 `anthropic` |
| `psTrail.anthropicModel` | `claude-sonnet-5-5` | `anthropic` 일 때 모델 |

Anthropic API 키는 `PS Trail : Anthropic API 키 설정` 으로 넣으며 SecretStorage에만 저장됩니다.

언어 추가 예 :

```jsonc
"psTrail.languages": [
  { "id": "cpp", "compile": "clang++ -O2 -std=c++20 -o {out} {src}" },
  { "id": "lua", "name": "Lua", "ext": ["lua"], "run": "lua {src}", "version": "lua -v" }
]
```

자리 표시자 : `{src}` 원본, `{dir}` 빌드 폴더, `{out}` 실행 파일 (Windows는 `.exe`), `{exe}`, `{sep}`, `{python}`, `{class}`

## 개발

```sh
pnpm install
pnpm test        # vitest (설치된 컴파일러로 언어별 A+B 통합 테스트도 돈다)
pnpm build       # dist/extension.js
pnpm package     # .vsix
```

BOJ 픽스처 받기 : `node scripts/fetch-fixture.mjs 1000 1260 1008` → `src/judges/__fixtures__/boj/`

설계 : `docs/superpowers/specs/2026-12-18-ps-trail-design.md`, 계획 : `docs/superpowers/plans/`
