/**
 * vircle "🎯 리드 수집 DB" 스키마 단일 진실원본(SSOT)
 *
 * Notion 리드 수집 DB(30개 속성)의 컬럼/타입/select 옵션/스코어링 규칙을 한 곳에 모은다.
 * - 시트 적재, Notion 쓰기, Fit Score 계산, enrichment 매핑이 모두 이 파일을 참조한다.
 * - Fit Score / Fit Tier 는 Notion 의 formula 속성이므로 Notion 에는 쓰지 않는다(시트에는 계산해 기록).
 */

/** Notion 속성 타입 (이 프로젝트에서 사용하는 종류만) */
export type NotionPropertyType =
  | 'title'
  | 'url'
  | 'email'
  | 'phone_number'
  | 'number'
  | 'date'
  | 'select'
  | 'status'
  | 'multi_select'
  | 'rich_text'
  | 'formula';

/** 리드 1건의 내부 표현. 키는 영문, 시트/Notion 헤더는 한국어(LEAD_FIELDS 참조). */
export interface LeadRecord {
  brandName: string;
  homepage: string;
  category: string;
  inflowPath: string;
  inflowDate: string; // ISO yyyy-MM-dd
  fitTier: string; // 계산값 (Notion 에는 미기록)
  fitScore: number; // 계산값 (Notion 에는 미기록)
  status: string;
  platformSalesRatio: string;
  collectibleChannels: string[];
  nonCollectibleChannels: string[];
  hostingProvider: string;
  erpUsage: string;
  erpType: string;
  erpIntegrationDifficulty: string;
  budgetReadiness: string;
  internalApproval: string;
  contactName: string;
  contactPosition: string;
  email: string;
  phone: string;
  mainPain: string[];
  recommendedProducts: string[];
  keyEvent90d: string;
  keyEventDate: string; // ISO yyyy-MM-dd 또는 ''
  nextMeetingDate: string; // ISO yyyy-MM-dd 또는 ''
  nextMeetingAgenda: string;
  recontactTrigger: string[];
  currentTools: string;
  memo: string;
}

/** 필드 정의: 내부 키 → Notion/시트 헤더명 + Notion 속성 타입 */
export interface LeadFieldDef {
  key: keyof LeadRecord;
  header: string;
  type: NotionPropertyType;
}

/**
 * 컬럼 순서 = Notion 기본 뷰 / 시트 헤더 순서.
 * formula(Fit Tier/Fit Score)는 Notion 에 쓰지 않지만 시트에는 계산값을 기록하므로 포함.
 */
export const LEAD_FIELDS: LeadFieldDef[] = [
  { key: 'brandName', header: '브랜드명', type: 'title' },
  { key: 'homepage', header: '홈페이지', type: 'url' },
  { key: 'category', header: '카테고리', type: 'select' },
  { key: 'inflowPath', header: '유입 경로', type: 'select' },
  { key: 'inflowDate', header: '유입일', type: 'date' },
  { key: 'fitTier', header: 'Fit Tier', type: 'formula' },
  { key: 'fitScore', header: 'Fit Score', type: 'formula' },
  { key: 'status', header: '현재 상태', type: 'status' },
  { key: 'platformSalesRatio', header: '플랫폼 판매 비중', type: 'select' },
  {
    key: 'collectibleChannels',
    header: '✅ 수집 가능 채널',
    type: 'multi_select',
  },
  {
    key: 'nonCollectibleChannels',
    header: '❌ 수집 불가 채널',
    type: 'multi_select',
  },
  { key: 'hostingProvider', header: '호스팅사', type: 'select' },
  { key: 'erpUsage', header: 'ERP 사용 여부', type: 'select' },
  { key: 'erpType', header: 'ERP 종류', type: 'select' },
  {
    key: 'erpIntegrationDifficulty',
    header: 'ERP 연동 난이도',
    type: 'select',
  },
  { key: 'budgetReadiness', header: 'Budget Readiness', type: 'select' },
  { key: 'internalApproval', header: '내부 승인 필요', type: 'select' },
  { key: 'contactName', header: '담당자명', type: 'rich_text' },
  { key: 'contactPosition', header: '담당자 직책', type: 'select' },
  { key: 'email', header: '이메일', type: 'email' },
  { key: 'phone', header: '연락처', type: 'phone_number' },
  { key: 'mainPain', header: '주요 Pain', type: 'multi_select' },
  { key: 'recommendedProducts', header: '추천 프로덕트', type: 'multi_select' },
  { key: 'keyEvent90d', header: '핵심 이벤트 (90일내)', type: 'rich_text' },
  { key: 'keyEventDate', header: '핵심 이벤트 날짜', type: 'date' },
  { key: 'nextMeetingDate', header: 'Next Meeting Date', type: 'date' },
  {
    key: 'nextMeetingAgenda',
    header: 'Next Meeting Agenda',
    type: 'rich_text',
  },
  { key: 'recontactTrigger', header: '재접촉 트리거', type: 'multi_select' },
  { key: 'currentTools', header: '현재 사용 툴', type: 'rich_text' },
  { key: 'memo', header: '메모', type: 'rich_text' },
];

/** formula 필드(Notion 자동계산) — Notion 쓰기 시 제외 */
export const NOTION_READONLY_FIELDS: (keyof LeadRecord)[] = [
  'fitTier',
  'fitScore',
];

/** select / multi_select 옵션 정규값. Notion API 는 미존재 옵션을 자동 생성하므로 best-effort. */
export const SELECT_OPTIONS = {
  platformSalesRatio: [
    '플랫폼 90%+',
    '플랫폼 70~90%',
    '플랫폼 50~70%',
    '자사몰·오프라인 50%+',
  ],
  erpIntegrationDifficulty: [
    '즉시 가능 (1~2주)',
    '보통 (1개월)',
    '어려움 (1개월+)',
    '불가',
  ],
  budgetReadiness: ['예산 편성됨', '편성 예정', '검토 중'],
  internalApproval: ['혼자 결정', '팀장·대표 승인 필요', '이사회·예산위'],
  fitTier: ['A — 즉시', 'B — 육성', 'C — 장기', 'D — 리사이클'],
  erpUsage: ['사용 중', '미사용', '알 수 없음'],
  category: [
    '패션·의류',
    '라이프스타일',
    '스포츠·아웃도어',
    '뷰티 ❌',
    'F&B ❌',
    '기타',
  ],
  mainPain: [
    '데이터 수집',
    'CRM 캠페인',
    '대시보드',
    '보증서',
    '플랫폼→DTC 전환',
    '광고 효율',
  ],
  recommendedProducts: ['Connect', 'Dashboard', 'Engage', '보증서'],
} as const;

/** 빈 레코드 생성 */
export function createEmptyLeadRecord(brandName = ''): LeadRecord {
  return {
    brandName,
    homepage: '',
    category: '',
    inflowPath: '',
    inflowDate: '',
    fitTier: '',
    fitScore: 0,
    status: '',
    platformSalesRatio: '',
    collectibleChannels: [],
    nonCollectibleChannels: [],
    hostingProvider: '',
    erpUsage: '',
    erpType: '',
    erpIntegrationDifficulty: '',
    budgetReadiness: '',
    internalApproval: '',
    contactName: '',
    contactPosition: '',
    email: '',
    phone: '',
    mainPain: [],
    recommendedProducts: [],
    keyEvent90d: '',
    keyEventDate: '',
    nextMeetingDate: '',
    nextMeetingAgenda: '',
    recontactTrigger: [],
    currentTools: '',
    memo: '',
  };
}

/* -------------------------------------------------------------------------- */
/* Fit Score / Fit Tier 스코어링 규칙 (Notion formula 1:1 재현)                 */
/* -------------------------------------------------------------------------- */

/** 카테고리가 이 값이면 점수 0 / Tier 'D — 리사이클' */
export const EXCLUDED_CATEGORIES: string[] = ['뷰티 ❌', 'F&B ❌'];

export const PLATFORM_RATIO_SCORE: Record<string, number> = {
  '플랫폼 90%+': 35,
  '플랫폼 70~90%': 28,
  '플랫폼 50~70%': 18,
  '자사몰·오프라인 50%+': 5,
};

export const ERP_DIFFICULTY_SCORE: Record<string, number> = {
  '즉시 가능 (1~2주)': 35,
  '보통 (1개월)': 22,
  '어려움 (1개월+)': 10,
  '불가': 0,
};

export const BUDGET_SCORE: Record<string, number> = {
  '예산 편성됨': 15,
  '편성 예정': 10,
  '검토 중': 5,
};

export const APPROVAL_SCORE: Record<string, number> = {
  '혼자 결정': 15,
  '팀장·대표 승인 필요': 8,
  '이사회·예산위': 3,
};

/** Fit Tier 임계값 (점수 >= threshold 이면 해당 tier). 위에서부터 평가. */
export const TIER_THRESHOLDS: { min: number; tier: string }[] = [
  { min: 70, tier: 'A — 즉시' },
  { min: 45, tier: 'B — 육성' },
  { min: 20, tier: 'C — 장기' },
  { min: 0, tier: 'D — 리사이클' },
];

/* -------------------------------------------------------------------------- */
/* enrichment 매핑 테이블                                                       */
/* -------------------------------------------------------------------------- */

/**
 * 호스팅 탐지 결과(getHostingProviderFromHTML 등의 정규화 명칭) → DB '호스팅사' select 옵션.
 * 확인된 옵션 라벨(예: '카페24 ✅ 직연동')만 매핑하고, 미지정은 raw 명칭을 그대로 사용한다.
 */
export const HOSTING_TO_DB_OPTION: Record<string, string> = {
  Cafe24: '카페24 ✅ 직연동',
  카페24: '카페24 ✅ 직연동',
};

/** 탐지된 호스팅명을 DB 옵션으로 변환(미지정이면 원본 반환) */
export function mapHostingToDbOption(detected: string): string {
  if (!detected) return '';
  return HOSTING_TO_DB_OPTION[detected] ?? detected;
}

/**
 * ERP 종류(소문자 부분일치 키) → ERP 연동 난이도(SELECT_OPTIONS.erpIntegrationDifficulty).
 * 보수적으로 알려진 것만 매핑. 미지정 ERP 는 난이도 미산정(빈칸) → Fit Score 0점 기여.
 */
export const ERP_TYPE_TO_DIFFICULTY: { match: string; difficulty: string }[] = [
  { match: '셀메이트', difficulty: '즉시 가능 (1~2주)' },
  { match: 'sellmate', difficulty: '즉시 가능 (1~2주)' },
  { match: '이카운트', difficulty: '보통 (1개월)' },
  { match: 'ecount', difficulty: '보통 (1개월)' },
  { match: '더존', difficulty: '보통 (1개월)' },
  { match: 'douzone', difficulty: '보통 (1개월)' },
  { match: '영림원', difficulty: '어려움 (1개월+)' },
  { match: 'sap', difficulty: '어려움 (1개월+)' },
  { match: '오라클', difficulty: '어려움 (1개월+)' },
  { match: 'oracle', difficulty: '어려움 (1개월+)' },
];

/** ERP 종류 문자열로부터 연동 난이도를 파생(매칭 실패 시 '') */
export function deriveErpDifficulty(erpType: string): string {
  if (!erpType) return '';
  const lower = erpType.toLowerCase();
  for (const { match, difficulty } of ERP_TYPE_TO_DIFFICULTY) {
    if (lower.includes(match)) return difficulty;
  }
  return '';
}

/** 기본값 */
export const DEFAULT_STATUS = '시작 전';
export const DEFAULT_INFLOW_PATH = '아웃바운드';
