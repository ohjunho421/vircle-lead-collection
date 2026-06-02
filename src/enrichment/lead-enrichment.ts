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

/** 쉼표/줄바꿈 구분 결과를 정해진 보기 목록과 매칭해 정규값 배열로 반환 */
function matchOptions(
  result: string | null,
  options: readonly string[]
): string[] {
  if (!isMeaningful(result)) return [];
  const out = new Set<string>();
  for (const piece of result.split(/[,，\n]/)) {
    const matched = matchOption(piece, options);
    if (matched) out.add(matched);
  }
  return [...out];
}

function buildCategoryFetch(brandName: string, homepage: string): URLFetch {
  const context = homepage ? ` 공식 홈페이지: ${homepage}.` : '';
  const prompt = `한국 커머스 브랜드 "${brandName}"의 업종(카테고리)을 분류해주세요.${context}

**다음 보기 중 정확히 하나만 출력하세요:**
- 패션·의류
- 라이프스타일 (리빙/홈/잡화/디지털 등 생활 전반)
- 스포츠·아웃도어
- 뷰티 ❌ (화장품/뷰티/코스메틱)
- F&B ❌ (식음료/외식/식품)
- 기타

**규칙:** 화장품·뷰티는 반드시 "뷰티 ❌", 식음료·외식은 반드시 "F&B ❌". 그 외는 위 보기 중 가장 가까운 것.
**응답 형식:** 보기 문구 하나만 그대로. 설명 금지. 모르면 "정보 없음".`;
  const systemPrompt =
    '당신은 한국 이커머스 브랜드의 업종을 분류하는 전문가입니다. 화장품/뷰티는 반드시 "뷰티 ❌", 식음료/외식은 반드시 "F&B ❌" 로 표기하고, 제시된 보기 문구 하나만 출력하세요.';

  return createPerplexityUrlFetch(
    '카테고리',
    prompt,
    systemPrompt,
    result => {
      const cleaned = result.replace(/\n.*$/s, '').trim();
      if (!isMeaningful(cleaned)) return null;
      if (cleaned.includes('뷰티') || cleaned.includes('화장품')) {
        return '뷰티 ❌';
      }
      if (cleaned.includes('F&B') || cleaned.includes('FnB')) return 'F&B ❌';
      return matchOption(cleaned, SELECT_OPTIONS.category) || null;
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
  const options = SELECT_OPTIONS.mainPain;
  const prompt = `버클(vircle)은 리테일·커머스 브랜드용 CRM 플랫폼으로, 채널별 "고객 데이터 수집(Connect)"과 "타겟 캠페인(Engage)"으로 재구매·LTV를 높여줍니다.
브랜드 "${brandName}"가 겪을 법한 Pain을 아래 보기에서 고르세요.${context}

**보기(해당되는 것 1~3개, 쉼표로 구분):**
- 데이터 수집 (플랫폼 의존이 커서 고객 식별/연락처 확보가 안 됨)
- CRM 캠페인 (재구매 유도·타겟 캠페인 운영이 약함)
- 대시보드 (채널 통합 고객/매출 분석 부재)
- 보증서 (정품 보증서 기반 고객 확보 미활용)
- 플랫폼→DTC 전환 (플랫폼 매출 의존 → 자사몰/DTC 전환 필요)
- 광고 효율 (신규 획득 광고 효율 저하)

**규칙:** 위 보기 문구만 사용. 브랜드의 채널 구조(플랫폼 비중 높을수록 데이터 수집·플랫폼→DTC 전환 Pain↑)를 근거로 추정.
**응답 형식:** 보기 문구를 쉼표로 구분해 1~3개. 설명 금지. 모르면 "정보 없음".`;
  const systemPrompt =
    '당신은 vircle(버클) CRM 솔루션 컨설턴트입니다. 제시된 Pain 보기 문구만 사용해 해당되는 것을 쉼표로 구분해 출력하세요.';

  return createPerplexityUrlFetch(
    '주요 Pain',
    prompt,
    systemPrompt,
    result => {
      const matched = matchOptions(result, options);
      return matched.length > 0 ? matched.join(', ') : null;
    },
    120
  );
}

function buildRecommendedProductsFetch(
  brandName: string,
  homepage: string
): URLFetch {
  const context = homepage ? ` 공식 홈페이지: ${homepage}.` : '';
  const options = SELECT_OPTIONS.recommendedProducts;
  const prompt = `버클(vircle) 제품 중 브랜드 "${brandName}"에 추천할 것을 고르세요.${context}

**버클 제품(해당되는 것 1~3개, 쉼표로 구분):**
- Connect (채널별 고객 데이터 수집·식별 — 플랫폼 의존/자사몰·오프라인 보유 브랜드에 적합)
- Engage (수집된 고객 대상 타겟 캠페인 — 재구매·LTV 향상)
- Dashboard (채널 통합 고객/매출 분석)
- 보증서 (정품 보증서 발급을 통한 고객 데이터 확보)

**규칙:** 위 제품명만 사용. 플랫폼 비중이 높으면 Connect 우선, 고객풀이 있으면 Engage 추가.
**응답 형식:** 제품명을 쉼표로 구분해 1~3개. 설명 금지. 모르면 "Connect".`;
  const systemPrompt =
    '당신은 vircle(버클) 솔루션 컨설턴트입니다. 제시된 제품명(Connect/Engage/Dashboard/보증서)만 사용해 추천 제품을 쉼표로 구분해 출력하세요.';

  return createPerplexityUrlFetch(
    '추천 프로덕트',
    prompt,
    systemPrompt,
    result => {
      const matched = matchOptions(result, options);
      return matched.length > 0 ? matched.join(', ') : null;
    },
    80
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
    record.mainPain = matchOptions(batch.mainPain, SELECT_OPTIONS.mainPain);
    record.recommendedProducts = matchOptions(
      batch.recommendedProducts,
      SELECT_OPTIONS.recommendedProducts
    );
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
