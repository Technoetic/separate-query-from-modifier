# Separate Query from Modifier · 무인 주차장 정산 실습

마틴 파울러의 리팩토링 카탈로그 **[Separate Query from Modifier](https://refactoring.com/catalog/separateQueryFromModifier.html)** (질의 함수와 변경 함수 분리하기)를 **무인 주차장 정산 키오스크** 비유로 체험하는 한국어 대화형 튜토리얼입니다.

- 라이브 페이지: https://technoetic.github.io/separate-query-from-modifier/

## 무엇을 배울 수 있나요?

1. **혼합 함수(`checkAndCharge`)의 숨은 부수 효과** — 요금만 확인하려고 전광판·앱·운전자가 3번 연속 호출했을 때 카드 결제가 3회 중복 실행되거나 잔액 부족 오류가 발생하는 과정을 직접 시뮬레이션합니다.
2. **순수 질의(`calculateFee`)와 순수 변경(`chargeFee`) 분리** — `calculateFee`는 몇 번을 호출해도 상태 변화(결제 0원)가 없으며, `chargeFee`는 내부에서 `calculateFee`를 재사용해 중복 계산 없이 출차 시점에만 명시적으로 결제를 실행합니다.
3. **실무 판단 퀴즈 3문항** — 관찰 가능한 부수 효과(내부 캐싱 예외), 미리보기 호출 사고, 변경 함수 내부의 질의 재사용 기준을 점검합니다.

## 프로젝트 구조

```text
assets/
  scenarios.json              # 4개 주차 정산 시나리오 데이터 (비동기 fetch 로드)
  kiosk.svg                   # 혼합 vs 분리 키오스크 비교 일러스트
  favicon.svg                 # 파비콘
styles/
  tokens.css, base.css, components.css, main.css
src/
  model.js                    # 순수 도메인 모델 (calculateFee, 혼합/분리 시뮬레이션, 퀴즈 평가)
  services/
    scenario-service.js       # 비동기 시나리오 로더 (AbortController · 최신 응답 보장)
    update-service.js         # 배포 버전 감지 (version.json) 및 해시 내비게이션·편집 보호 컨트롤러
  screens/
    lab-screen.js             # 대화형 무인 주차장 키오스크 실습 화면
    quiz-screen.js            # 3문항 이해 확인 화면
  main.js                     # 앱 엔트리
scripts/
  build.mjs                   # 해시 기반 원자적 정적 빌드 (_build/<id> + version.json)
tests/
  model.test.mjs
  services.test.mjs
  build-and-update.test.mjs
```

## 로컬 실행 및 검증

Node.js 22 이상(CI 기준 Node 24)이 필요하며, 외부 런타임 패키지는 사용하지 않습니다.

```bash
npm test
npm run build
```

빌드된 `dist/` 폴더는 정적 HTTP 서버로 바로 열어 확인할 수 있습니다.

```bash
python -m http.server 4174 --directory dist
```

## 라이선스 및 출처

- 코드: [MIT License](./LICENSE)
- 리팩토링 개념 원전: Martin Fowler, *Refactoring: Improving the Design of Existing Code* (2nd Edition) — [Separate Query from Modifier](https://refactoring.com/catalog/separateQueryFromModifier.html)
