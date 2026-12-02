# OSULLOC Redesign — 제주에서 찻잔까지

> 웹 퍼블리싱 학습용 브랜드 리디자인 습작입니다. 실제 오설록·아모레퍼시픽과 무관하며,
> 제품·가격·연혁 정보는 학습 목적으로 재구성되었습니다.

**Live**: https://lyh6763.github.io/osulloc/

프로모션에 묻혀 있던 브랜드 이야기를 앞으로 꺼내는 것이 목표였습니다. 메인은 제주 다원의 한 해를
계절 순서로 따라가는 스크롤 페이지로 만들었고, 스크롤 동작은 브라우저 기본 그대로 두었습니다.

AI 코딩 도구 Claude Code와 함께 만들었습니다. 소재와 방향(프로모션에 묻혀 있던 브랜드 이야기를 앞으로 꺼내기)은 직접 정했고,
화면을 직접 보며 깨짐·어색한 디자인·문구를 찾아 고치게 했습니다. 성능 측정·대비 계산·테스트 결과를 보고 채택 여부를
판단했습니다(예: preload를 쓰지 않는 방식, 세로 화면 전용 크롭). 코드와 테스트 작성, 측정 실행은 Claude Code가 했습니다.

## 페이지

| 페이지 | 내용 | 구현 |
|---|---|---|
| `index.html` | 사계절 챕터(계절마다 차 한 가지), 시그니처 4종, 티뮤지엄 | sticky 사진 장면 위로 글 판 스크롤, IntersectionObserver 리빌, `animation-timeline: view()`, 먼 챕터는 `content-visibility: auto` |
| `story.html` | 1979~2026 연대기, 철학, 방문 안내 | 가로 스크롤 + `scroll-snap`, 방향키·Home·End 탐색, 이전/다음 버튼 |
| `products.html` | 12개 제품, 카테고리 필터 | JS가 없으면 필터를 숨기고 전 제품 노출, `aria-live`로 결과 개수 안내 |
| `brew.html` | 차 우리기 시뮬레이터, 우림 가이드 | 아래 참고 |
| `404.html` | 없는 페이지 안내, 홈·컬렉션 복귀 | `noindex`, 깊은 주소에서도 `/osulloc/` 기준 자산·링크 제공 |

### 차 우리기 (`brew.html`)

차를 고르고 물 온도와 우림 시간을 바꾸면 찻물 색, 찻잎이 펴지는 정도, 맛의 균형(레이더), 시간에 따른
감칠맛·떫은맛 곡선이 바로 바뀝니다. 실제로 쓸 수 있는 우림 타이머도 있습니다.

- 권장 범위의 원본은 정적 HTML인 우림 가이드 표(`data-temp`, `data-time`)입니다. JS가 없으면 시뮬레이터는 숨고 표만 보입니다.
- 성분마다 우러난 정도를 `1 − e^(−kt)`로, 속도 `k`는 물 온도 10°C마다 `2^n`배로 계산합니다(아미노산 n=0.5, 카테킨 n=1.6).
  권장값에서 아미노산은 거의 다, 카테킨은 절반쯤 우러나도록 차마다 속도를 맞춘 학습용 모델입니다.
- 찻잎 회전과 김은 '우리기 시작'을 누른 동안에만 움직이고, 멈추거나 다 우러나면 그 자리에 멈춥니다(`animation-play-state`, KWCAG 6.2.2 정지 기능 제공).
  동작 줄이기 설정에서는 우리는 동안에도 움직이지 않습니다.
- 계산한 값은 CSS 변수로만 넘기고 화면은 `transform`·`opacity`로 그립니다. 찻물 색은 차마다 겹쳐 둔 층의 투명도로,
  레이더는 사분면 직각삼각형 네 개의 `scale()`로 모양을 바꿉니다.
- 타이머는 `aria-live`로 시작과 끝을 알리고, 탭 제목에 남은 시간을 띄우며, 원하면 파일 없이 합성한 종소리를 냅니다.
- 머리글 메뉴에는 넣지 않았습니다. 머리글은 메뉴 세 개를 짧은 이름으로 로고 옆 한 줄에 두는 구조라, 네 번째를 넣으면 360px에서 33px·375px에서 18px 넘칩니다.
  대신 첫 화면 겨울 챕터의 "우리는 온도"와 모든 페이지의 하단 메뉴에서 연결합니다(2026-12-01).
- 2026-10-23에 `feature/brew-page` 브랜치에서 만들었고 2026-12-01에 main으로 옮겼습니다. 옮기며 CSS를 `components` 계층에 넣고 직접 쓴 색을 토큰으로 바꿨으며,
  원본 CSS와 네 너비(1920·1440·768·375px)의 전체 페이지 화면·계산값이 모두 같음을 확인했습니다.
  2026-12-02에 Lighthouse 측정과 KWCAG 점검을 따로 했습니다(아래 측정 결과·접근성).

## 만들 때 정한 것

- 프레임워크 없이 HTML·CSS·바닐라 JS로 만든다.
- 콘텐츠는 모두 정적 HTML에 두고, JS는 필터·버튼 같은 편의만 더한다.
- `prefers-reduced-motion`이면 sticky 장면을 정적 배치로 바꾸고 스크롤 연동 장면 줌을 끈다.
- 애니메이션은 `transform`·`opacity`만 쓴다.
- 페이지를 옮길 때는 문서 간 View Transitions(`@view-transition`)로 0.25초 교차 페이드한다. 머리글은 `view-transition-name`으로 따로 잡아 제자리에 두고, 현재 메뉴 밑줄과 배경만 겹쳐 바뀐다. 동작 줄이기 설정이면 켜지 않고, 지원하지 않는 브라우저는 평소처럼 이동한다(2026-11-17).
- 웹폰트는 제목 명조 서브셋(61KB) 하나만 쓰고, 본문은 OS 기본 한글 글꼴을 쓴다.

## 측정 결과

라이브 사이트, Lighthouse 모바일 프리셋, LCP 중앙값입니다. index·story·products는 2026-11-02(index 3회, story·products 5회),
brew는 2026-12-02(5회)에 쟀습니다.

| 페이지 | Perf / A11y / BP / SEO | LCP | CLS |
|---|---|---|---|
| index | 100 / 100 / 100 / 100 | 1.66s | 0 |
| story | 100 / 100 / 100 / 100 | 1.19s | 0.001 |
| products | 100 / 100 / 100 / 100 | 1.51s | 0 |
| brew | 100 / 100 / 100 / 100 | 1.36s | 0.001 |

story는 전에 3회 중 1회꼴로 연대기가 밀려 CLS 0.085~0.101이 나왔습니다. 원인은 JS로 켜는 연대기 버튼이 첫 렌더 뒤에
나타나는 것이었고, 고친 뒤 라이브 5회는 모두 CLS 0.001 이하였습니다(METRICS.md 6절).

측정 조건과 성능·대비 문제를 해결한 과정은 [METRICS.md](METRICS.md),
이미지 자산과 교체 기록은 [ASSETS.md](ASSETS.md)에 있습니다.

## 접근성

한국형 웹 콘텐츠 접근성 지침 2.2(KWCAG 2.2)의 33개 검사항목으로 세 페이지를 점검했습니다.
항목별 결과와 근거, 고친 내용은 [docs/ACCESSIBILITY.md](docs/ACCESSIBILITY.md)에 있습니다(2026-10-19 기준 미흡 0).
차 우리기는 2026-12-02에 같은 방법으로 따로 점검했고 통과 22 · 미흡 0 · 해당 없음 11입니다.
첫 점검의 미흡 1건(6.2.2 정지 기능 제공: 찻잎·김 애니메이션이 페이지를 열자마자 끝없이 돎)은 같은 날 우리는 동안에만 움직이게 고쳤습니다.

## 실행과 검증

정적 사이트라 아무 정적 서버로 열면 됩니다.

```bash
npx serve .
```

Playwright 스모크 테스트 26개가 자산 내용 해시, 필터, JS가 꺼진 상태, JS가 돌 때 내용이 밀리지 않는지, 키보드 탐색, 360px 가로 넘침,
사진 위 텍스트 대비, 명조 서브셋 글자 범위, 인쇄 레이아웃, 페이지 전환과 챕터 장면 줌(동작 줄이기에서 꺼지는지 포함),
차 우리기의 판정·차 전환·타이머(가짜 시계)·찻잔이 우리는 동안에만 움직이는지·JS 없을 때 가이드 표 등을 확인합니다.

```bash
npm install
npx playwright install chromium
npm run lint
npm test
npm run assets:stamp # CSS·JS 수정 후 HTML의 ?v= 갱신
npm run fonts        # 제목 명조 서브셋 다시 만들기
npm run icons        # PNG 파비콘·apple-touch-icon 다시 만들기
```

`npm run lighthouse`는 라이브 사이트를 재서 `reports/lighthouse-live`에 저장하고,
`npm run lighthouse:local`은 작업 트리를 잽니다.

린트는 ESLint와 Stylelint의 recommended 규칙을 사용하며 경고도 실패로 처리합니다. 포매터와 TypeScript·번들 빌드 단계는 없습니다.
Lighthouse 스크립트의 선택 환경 변수는 `CHROME_PATH`(Chrome 실행 파일 경로)와 `HEADED=1`(측정 브라우저 표시)입니다. 일반 실행에는 환경 변수 파일이 필요하지 않습니다.

## 파일 구조와 스타일

```text
index.html · story.html · products.html · brew.html · 404.html
css/tokens.css        색·서체·간격·레이아웃 토큰
css/style.css         페이지와 공통 컴포넌트 스타일
css/brew.css          차 우리기 페이지 전용 스타일(brew.html만 불러옴)
js/main.js            필터·연대기·리빌·헤더의 점진적 향상
js/brew.js            차 우리기 시뮬레이터·타이머
assets/images/        다원·차·티뮤지엄 이미지
assets/fonts/         제목 명조 서브셋과 글자 목록
assets/icons/         PNG 파비콘·홈 화면 아이콘
scripts/              글꼴·아이콘 생성, 자산 해시, Lighthouse 측정
tests/smoke.test.cjs   Playwright 스모크 테스트
docs/                 접근성·디자인·작업 기록
reports/              측정 보고서(사이트 배포에서 제외)
```

토큰은 `css/tokens.css`의 CSS Custom Properties로 관리합니다. CSS는 `@layer reset, tokens, base, components, utilities;` 다섯 계층으로 나누며, 순서 선언은 `css/tokens.css` 맨 위에 둡니다(`tokens.css`는 `@font-face`를 계층 밖에 두고 `:root` 토큰을 `tokens` 계층에, `style.css`는 `@view-transition`을 계층 밖에 두고 초기화·기본·컴포넌트·유틸리티를 각각 `reset`·`base`·`components`·`utilities` 계층에 배치, 2026-11-26). `@layer`를 지원하지 않는 구형 브라우저(Chrome 99·Firefox 97·Safari 15.4 이전)에서는 계층 안 스타일이 적용되지 않아 기본 HTML 모양으로 표시됩니다.
카드 그리드(`.card-grid`)는 부모 `.container`에 `container-type: inline-size`를 두고 `@container`(`34rem` 2열 · `60rem` 4열, 기준값은 `css/tokens.css`의 `--card-grid-bp-*`에 기록)로 열 수를 정합니다. `@container`를 지원하지 않는 브라우저에서는 기존 `@media`(600px · 1024px) 폴백이 동작합니다(2026-11-23). `@container`는 스크롤바를 뺀 내용 폭을 재므로, 기준값은 예전 `@media` 화면에서 그 열 수가 나오던 가장 좁은 내용 폭(Windows 스크롤바 15px 기준 545px · 961px)에 맞췄습니다. 처음 값 `35rem` · `61rem`은 스크롤바가 없는 계산이라 Windows의 1024~1038px 창에서 4열이 2열로 보였습니다(2026-11-24 수정).
`css/style.css`의 색은 모두 토큰을 거칩니다(2026-11-18, 직접 쓴 색 20곳 → 0곳). 딥그린 바탕의 흰 글자는 `--text-on-dark`, 어두운 바탕의 옅은 흰 막은 `--tint-on-dark`이고, 머리글·히어로의 반투명 배경은 배경색의 채널 토큰으로 `rgb(var(--bg-rgb) / 0.72)`처럼, 원래 값(`rgb(249 246 240 / 0.72)`)과 같은 공백 표기로 씁니다. `color-mix()`로 먼저 바꿔 보니 히어로 위쪽 그러데이션 픽셀이 미세하게 달라져, 대비 테스트로 맞춘 진하기를 그대로 두려고 채널 방식을 골랐습니다. 쉼표 표기 `rgba(…, 0.72)`는 레거시 색이라 그러데이션 보간 방식이 달라질 수 있어 쓰지 않습니다(같은 시기 Levi's에서 쉼표 표기로 바꾸자 픽셀이 달라지는 것을 확인). 바꾸기 전후 네 너비의 전체 페이지·상태 화면 40장을 픽셀 단위로 비교해 39장이 완전히 같았고, 남은 1장(375px 필터)은 바꾸기 전 화면끼리 비교해도 생기는 안티앨리어싱 차이 48픽셀이었습니다. 히어로 글자 대비 테스트 값도 그대로입니다. CSS 변수를 쓸 수 없는 `theme-color` 메타와 SVG 파비콘 data URI만 색을 직접 씁니다.
`css/brew.css`도 `components` 계층에 두고 색은 토큰만 씁니다(2026-12-01, 직접 쓴 색 30곳 → 0곳). 차마다 찻물·찻잎 색은 `--tea-*`, 반투명 색은 기존 색과 같은 값의 채널 토큰 `--green-950-rgb`·`--ink-900-rgb`·`--white-rgb`로 `rgb(var(--x-rgb) / a)`처럼 씁니다. 기존 `--green-950`·`--ink-900` 정의는 그대로 두어 다른 페이지의 계산값은 바뀌지 않습니다. 찻잔 그림(유약·그림자·윤기)의 색은 그림의 일부라 `brew.html`의 인라인 SVG 속성에 둡니다.
2026-11-02에는 첫 화면 사진과 화면 크기별 크롭, 히어로 타이포·배치, 티뮤지엄 이미지를 정리했습니다. 당시 성능 수치는 위 측정 결과와 [METRICS.md](METRICS.md)에 날짜·조건과 함께 남겼습니다.

CSS·JS의 `?v=`는 SHA-256 앞 8자입니다. `.gitattributes`가 두 파일 형식의 줄바꿈을 LF로 고정하며, 해시를 갱신하지 않으면 `npm test`가 실패합니다.

## 배포

워크플로는 `main`에 push하면 GitHub Actions가 lint와 스모크 테스트를 돌리고, 통과했을 때만 사이트 파일을
`gh-pages` 브랜치에 올려 GitHub Pages로 배포합니다.
