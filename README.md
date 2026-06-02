# vircle 리드 수집 자동화

브랜드명만 입력하면 **Perplexity/Gemini로 정보를 수집(enrich)** 하고, vircle "🎯 리드 수집 DB" 형식으로
정리해 **Google 시트에 적재** + (설정 시) **Notion 리드 DB에 직접 기록**하는 Google Apps Script 도구입니다.
Fit Score / Fit Tier 는 Notion formula 가 자동 계산하며, 시트 경로에서는 동일 공식을 코드로 재현합니다.

## 기능

- `리드수집` 시트에 **브랜드명**(+선택적 홈페이지)만 입력 → 일괄 enrich
- 수집 항목: 홈페이지 · 카테고리 · 호스팅사 · 이메일 · 담당자 · 플랫폼 판매 비중 · ERP 사용/종류/연동난이도 ·
  현재 사용 툴 · 주요 Pain · 추천 프로덕트 등
- **호스팅사 탐지**: 도메인/HTTP헤더/DNS + **개인정보 처리방침의 위탁·수탁 표** 파싱까지
- **Fit Score / Fit Tier** 리드 스코어링 (Notion formula 자동 계산 / 시트는 코드 계산)
- Notion 토큰이 없으면 시트에만 적재(항상 동작), 있으면 Notion DB에도 자동 생성

## 메뉴

스프레드시트 상단 **🎯 vircle 리드 수집 자동화**
- 🚀 리드 일괄 수집 (시트 + Notion)
- 🔄 시트 → Notion 동기화
- 📊 리드 수집 진행상황

## 사전 설정

### 스크립트 속성 (확장 프로그램 → Apps Script → ⚙️ 프로젝트 설정 → 스크립트 속성)

| 속성 | 필수 | 설명 |
|---|---|---|
| `PPLX_API_KEY` | ✅ | Perplexity API 키 |
| `GEMINI_API_KEY` | ✅ | Google Gemini API 키 |
| `UPSTAGE_API_KEY` | 선택 | Upstage(문서 근거성 검증) |
| `NOTION_TOKEN` | Notion 연동 시 | vircle 워크스페이스 **내부 통합 토큰** |
| `NOTION_LEAD_DB_ID` | Notion 연동 시 | 리드 수집 DB ID |

### Notion 연동 (선택)

1. https://www.notion.so/my-integrations 에서 **New integration** → workspace **vircle** 선택 → 토큰 복사 (`NOTION_TOKEN`)
2. 리드 수집 DB 페이지 → `···` → **연결(Connections)** → 위 통합 추가
3. DB URL의 32자리 ID를 `NOTION_LEAD_DB_ID` 에 입력

> Notion 미설정 시에도 `리드수집` 시트 적재 + Fit Score 계산은 정상 동작합니다.

## 개발

```bash
npm install
npm run lint          # eslint + prettier
npx tsc --noEmit      # 타입체크
npm test              # 단위테스트(fit-score)
npm run build         # rollup 번들 → dist/
```

### 배포 (clasp)

`.clasp-dev.json` 에 대상 Apps Script 프로젝트를 지정:

```json
{ "scriptId": "<Apps Script script id>", "rootDir": "dist/" }
```

```bash
npm run deploy        # lint → build → clasp push
```

## 구조

- `src/config/lead-db-schema.ts` — 리드 DB 스키마 SSOT(컬럼/타입/옵션/스코어링 규칙)
- `src/lead-scoring/fit-score.ts` — Fit Score / Fit Tier 계산
- `src/enrichment/lead-enrichment.ts` — Perplexity/Gemini enrich → LeadRecord
- `src/api/notion-api.ts` — Notion REST 클라이언트
- `src/sheets/lead-sheet.ts` — `리드수집` 시트 입출력
- `src/api/hosting-analyzer.ts`, `pg-analyzer.ts` — 호스팅/PG 탐지(처리방침 파싱 포함)
- `src/entrypoints.ts`, `src/index.ts` — 메뉴 UI 진입점
