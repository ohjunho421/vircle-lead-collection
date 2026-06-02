import {
  createEmptyLeadRecord,
  deriveErpDifficulty,
  mapHostingToDbOption,
  DEFAULT_INFLOW_PATH,
  DEFAULT_STATUS,
  LeadRecord,
  SELECT_OPTIONS,
} from '../config/lead-db-schema';
import { URLFetch, executeURLFetch } from '../api/url-fetch';
import {
  createPerplexityUrlFetch,
  getHostingProviderFromPerplexity,
  getWebsiteFromPerplexity_Enhanced,
} from '../api/perplexity-api';
import { getHostingProviderFromHTML } from '../api/hosting-analyzer';
import { getEmailFromHybridSources } from './enrichment-email';
import { getCEOFromMultipleSources } from '../api/multisource-api';

const NO_INFO = '정보 없음';

function isMeaningful(value: string | null): value is string {
  return (
    !!value && value !== 'null' && value !== NO_INFO && value.trim().length > 0
  );
}

function safeExecute(label: string, urlFetch: URLFetch): string | null {
  try {
    return executeURLFetch(urlFetch);
  } catch (error) {
    Logger.log(`⚠️ ${label} 수집 실패: ${(error as Error).toString()}`);
    return null;
  }
}

/** 정해진 보기 목록과 정규화 비교하여 일치하는 정규값 반환(미일치 시 '') */
function matchOption(
  result: string | null,
  options: readonly string[]
): string {
  if (!isMeaningful(result)) return '';
  const normalized = result.replace(/\s+/g, '').toLowerCase();
  for (const option of options) {
    if (option.replace(/\s+/g, '').toLowerCase() === normalized) return option;
  }
  for (const option of options) {
    const optNorm = option.replace(/\s+/g, '').toLowerCase();
    if (normalized.includes(optNorm) || optNorm.includes(normalized)) {
      return option;
    }
  }
  return '';
}

function buildCategoryFetch(brandName: string, homepage: string): URLFetch {
  const context = homepage ? ` 공식 홈페이지: ${homepage}.` : '';
  const prompt = `한국 커머스 브랜드 "${brandName}"의 업종(카테고리)을 한 단어로 분류해주세요.${context}

**분류 규칙(반드시 준수):**
- 화장품/뷰티/코스메틱 브랜드면 정확히 "뷰티 ❌" 로만 답하세요.
- 식음료/외식/F&B/식품 브랜드면 정확히 "F&B ❌" 로만 답하세요.
- 그 외에는 다음 중 가장 가까운 한국어 카테고리 한 단어로만 답하세요: 패션·의류, 리빙/홈, 디지털/가전, 유아동, 반려동물, 스포츠/레저, 헬스/건강기능식품
- 위 보기에 없으면 가장 자연스러운 한국어 카테고리 한 단어로만 답하세요.

**응답 형식:** 카테고리 한 단어만. 설명 금지. 모르면 "정보 없음".`;
  const systemPrompt =
    '당신은 한국 이커머스 브랜드의 업종을 분류하는 전문가입니다. 화장품/뷰티는 반드시 "뷰티 ❌", 식음료/외식은 반드시 "F&B ❌" 로 표기하세요. 정해진 형식의 한 단어만 출력하세요.';

  return createPerplexityUrlFetch(
    '카테고리',
    prompt,
    systemPrompt,
    result => {
      const cleaned = result.replace(/\n.*$/s, '').trim();
      if (!isMeaningful(cleaned)) return null;
      if (cleaned.includes('뷰티')) return '뷰티 ❌';
      if (cleaned.includes('F&B') || cleaned.includes('FnB')) return 'F&B ❌';
      const words = cleaned.split(/\s+/);
      return words[0] ?? null;
    },
    40
  );
}

function buildPlatformRatioFetch(
  brandName: string,
  homepage: string
): URLFetch {
  const context = homepage ? ` 공식 홈페이지: ${homepage}.` : '';
  const options = SELECT_OPTIONS.platformSalesRatio;
  const prompt = `한국 커머스 브랜드 "${brandName}"의 판매 채널 구조를 추정해주세요.${context}

자사몰/오프라인 대비 외부 플랫폼(네이버 스마트스토어, 쿠팡, 지그재그, 무신사, 에이블리 등) 판매 비중을 추정합니다.

**다음 4개 보기 중 정확히 하나만 출력하세요:**
- ${options[0]}
- ${options[1]}
- ${options[2]}
- ${options[3]}

**응답 형식:** 위 4개 문구 중 하나만 그대로 출력. 설명 금지. 모르면 "정보 없음".`;
  const systemPrompt =
    '당신은 한국 이커머스 채널 분석 전문가입니다. 반드시 제시된 4개 보기 문구 중 하나만 그대로 출력하세요.';

  return createPerplexityUrlFetch(
    '플랫폼 판매 비중',
    prompt,
    systemPrompt,
    result => matchOption(result, options) || null,
    50
  );
}

function buildErpFetch(brandName: string, homepage: string): URLFetch {
  const context = homepage ? ` 공식 홈페이지: ${homepage}.` : '';
  const prompt = `한국 커머스 브랜드 "${brandName}"의 ERP(전사적 자원관리) 사용 현황을 추정해주세요.${context}

다음 형식으로만 답변하세요:
ERP사용: [사용 중 / 미사용 / 알 수 없음 중 하나]
ERP종류: [셀메이트, 이카운트, 더존, 영림원, SAP, 오라클, 자체개발 등 제품명 또는 정보 없음]

**규칙:**
- ERP사용 줄은 반드시 "사용 중", "미사용", "알 수 없음" 중 하나만.
- ERP종류 줄은 알려진 제품명 하나만, 모르면 "정보 없음".
- 추측이 어려우면 ERP사용: 알 수 없음, ERP종류: 정보 없음`;
  const systemPrompt =
    '당신은 한국 커머스 기업의 IT/ERP 인프라 분석 전문가입니다. 정해진 두 줄 형식으로만 답하고, 불확실하면 "알 수 없음"/"정보 없음" 으로 답하세요.';

  return createPerplexityUrlFetch(
    'ERP',
    prompt,
    systemPrompt,
    result => {
      const usageMatch = result.match(/ERP\s*사용\s*[:：]\s*([^\n\r]+)/i);
      const typeMatch = result.match(/ERP\s*종류\s*[:：]\s*([^\n\r]+)/i);
      const usage = matchOption(
        usageMatch?.[1]?.trim() ?? '',
        SELECT_OPTIONS.erpUsage
      );
      let type = typeMatch?.[1]?.trim() ?? '';
      if (!isMeaningful(type)) type = '';
      return JSON.stringify({ usage, type });
    },
    150
  );
}

function buildCurrentToolsFetch(brandName: string, homepage: string): URLFetch {
  const context = homepage ? ` 공식 홈페이지: ${homepage}.` : '';
  const prompt = `한국 커머스 브랜드 "${brandName}"가 현재 사용 중일 것으로 알려진/추정되는 커머스·물류·마케팅 툴(솔루션)을 알려주세요.${context}

예: 카페24, 쿠팡 풀필먼트, 채널톡, 자비스/삼쩜삼, 메타 광고, 구글애즈 등.
**응답 형식:** 알려진 툴을 쉼표로 구분한 한 줄. 모르면 "정보 없음". 설명 금지.`;
  const systemPrompt =
    '당신은 한국 커머스 운영툴 분석 전문가입니다. 알려진 툴만 쉼표로 구분해 한 줄로 답하고, 모르면 "정보 없음".';

  return createPerplexityUrlFetch(
    '현재 사용 툴',
    prompt,
    systemPrompt,
    result => {
      const cleaned = result.replace(/\n.*$/s, '').trim();
      return isMeaningful(cleaned) ? cleaned : null;
    },
    120
  );
}

function buildMainPainFetch(brandName: string, homepage: string): URLFetch {
  const context = homepage ? ` 공식 홈페이지: ${homepage}.` : '';
  const prompt = `한국 커머스 브랜드 "${brandName}"의 업종/규모를 고려해 정산·재무·채널관리 측면에서 겪을 법한 주요 Pain(고충)을 추정해주세요.${context}

**응답 형식:** "추정상, ..." 형태로 1~2문장의 간결한 가설만. 추정임을 전제로 작성. 모르면 "정보 없음".`;
  const systemPrompt =
    '당신은 한국 커머스 브랜드의 정산/재무/채널 운영 컨설턴트입니다. 추정 가설임을 전제로 1~2문장의 간결한 Pain 가설만 작성하세요.';

  return createPerplexityUrlFetch(
    '주요 Pain',
    prompt,
    systemPrompt,
    result => {
      const cleaned = result.trim();
      return isMeaningful(cleaned) ? cleaned : null;
    },
    200
  );
}

function buildRecommendedProductsFetch(
  brandName: string,
  homepage: string
): URLFetch {
  const context = homepage ? ` 공식 홈페이지: ${homepage}.` : '';
  const prompt = `한국 커머스 브랜드 "${brandName}"의 정산·재무·채널관리 Pain 을 해결할 수 있는 추천 솔루션 키워드를 제안해주세요.${context}

예: 채널 정산 자동화, 매출 통합 대시보드, 재고 연동, ERP 연동 자동화 등.
**응답 형식:** 추천 키워드를 쉼표로 구분한 한 줄. 모르면 "정보 없음". 설명 금지.`;
  const systemPrompt =
    '당신은 한국 커머스 SaaS 솔루션 컨설턴트입니다. 추천 솔루션 키워드만 쉼표로 구분해 한 줄로 답하세요.';

  return createPerplexityUrlFetch(
    '추천 프로덕트',
    prompt,
    systemPrompt,
    result => {
      const cleaned = result.replace(/\n.*$/s, '').trim();
      return isMeaningful(cleaned) ? cleaned : null;
    },
    120
  );
}

/** Perplexity 신규 프롬프트들을 fetchAll 배치로 병렬 실행하여 결과 맵 반환 */
function runPerplexityBatch(
  brandName: string,
  homepage: string
): Record<string, string | null> {
  const calls: { type: string; urlFetch: URLFetch }[] = [
    { type: 'category', urlFetch: buildCategoryFetch(brandName, homepage) },
    {
      type: 'platformSalesRatio',
      urlFetch: buildPlatformRatioFetch(brandName, homepage),
    },
    { type: 'erp', urlFetch: buildErpFetch(brandName, homepage) },
    {
      type: 'currentTools',
      urlFetch: buildCurrentToolsFetch(brandName, homepage),
    },
    { type: 'mainPain', urlFetch: buildMainPainFetch(brandName, homepage) },
    {
      type: 'recommendedProducts',
      urlFetch: buildRecommendedProductsFetch(brandName, homepage),
    },
  ];

  const results: Record<string, string | null> = {};
  const requests: GoogleAppsScript.URL_Fetch.URLFetchRequest[] = [];
  calls.forEach(call => requests.push(...call.urlFetch.requests));

  try {
    const responses = UrlFetchApp.fetchAll(requests);
    let index = 0;
    calls.forEach(call => {
      const count = call.urlFetch.requests.length;
      results[call.type] = call.urlFetch.handler(
        responses.slice(index, index + count)
      );
      index += count;
    });
  } catch (error) {
    Logger.log(`⚠️ Perplexity 배치 호출 오류: ${(error as Error).toString()}`);
  }

  return results;
}

function splitList(value: string | null): string[] {
  if (!isMeaningful(value)) return [];
  return value
    .split(/[,，]/)
    .map(item => item.trim())
    .filter(item => item.length > 0);
}

/**
 * 브랜드명(+선택 홈페이지)으로 리드 정보를 enrich 하여 LeadRecord 생성.
 * Fit Score/Tier 는 여기서 계산하지 않는다(시트/Notion 단계에서 처리).
 */
export function enrichLead(brandName: string, homepage?: string): LeadRecord {
  const record = createEmptyLeadRecord(brandName);

  // 1. 홈페이지
  if (homepage && homepage.trim().length > 0) {
    record.homepage = homepage.trim();
  } else {
    const found = safeExecute(
      '홈페이지',
      getWebsiteFromPerplexity_Enhanced(brandName)
    );
    if (isMeaningful(found)) record.homepage = found;
  }

  // 2. 호스팅사 (HTML 우선, 실패 시 Perplexity)
  if (record.homepage) {
    let detected: string | null = null;
    try {
      detected = getHostingProviderFromHTML(record.homepage);
    } catch (error) {
      Logger.log(`⚠️ 호스팅 HTML 분석 실패: ${(error as Error).toString()}`);
    }
    if (!isMeaningful(detected)) {
      detected = safeExecute(
        '호스팅사',
        getHostingProviderFromPerplexity(brandName, record.homepage)
      );
    }
    if (isMeaningful(detected)) {
      record.hostingProvider = mapHostingToDbOption(detected);
    }
  }

  // 3. 이메일
  const email = safeExecute(
    '이메일',
    getEmailFromHybridSources(brandName, record.homepage, {
      website: record.homepage,
    })
  );
  if (isMeaningful(email) && email !== '이메일 정보 없음') {
    record.email = email;
  }

  // 4. 담당자명(대표자/담당자 후보)
  const contactName = safeExecute(
    '담당자명',
    getCEOFromMultipleSources(brandName)
  );
  if (isMeaningful(contactName)) record.contactName = contactName;

  // 5. 신규 Perplexity 프롬프트 배치(병렬)
  try {
    const batch = runPerplexityBatch(brandName, record.homepage);

    const category = batch.category;
    if (isMeaningful(category)) record.category = category;

    record.platformSalesRatio = matchOption(
      batch.platformSalesRatio,
      SELECT_OPTIONS.platformSalesRatio
    );

    if (batch.erp) {
      try {
        const erp = JSON.parse(batch.erp) as { usage: string; type: string };
        record.erpUsage = erp.usage || '';
        record.erpType = erp.type || '';
        record.erpIntegrationDifficulty = deriveErpDifficulty(record.erpType);
      } catch (error) {
        Logger.log(`⚠️ ERP 파싱 실패: ${(error as Error).toString()}`);
      }
    }

    if (isMeaningful(batch.currentTools)) {
      record.currentTools = batch.currentTools;
    }
    if (isMeaningful(batch.mainPain)) record.mainPain = batch.mainPain;
    record.recommendedProducts = splitList(batch.recommendedProducts);
  } catch (error) {
    Logger.log(`⚠️ Perplexity 배치 처리 실패: ${(error as Error).toString()}`);
  }

  // 6. 기본값
  record.status = DEFAULT_STATUS;
  record.inflowPath = DEFAULT_INFLOW_PATH;
  record.inflowDate = Utilities.formatDate(
    new Date(),
    'Asia/Seoul',
    'yyyy-MM-dd'
  );

  return record;
}

/** 여러 브랜드를 순회하며 enrichLead 적용 */
export function enrichLeadsBatch(
  items: { brandName: string; homepage?: string }[]
): LeadRecord[] {
  return items.map(item => {
    try {
      return enrichLead(item.brandName, item.homepage);
    } catch (error) {
      Logger.log(
        `⚠️ "${item.brandName}" enrich 실패: ${(error as Error).toString()}`
      );
      return createEmptyLeadRecord(item.brandName);
    }
  });
}
