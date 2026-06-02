import { PPLX_API_KEY } from '../config/constants';
import { cleanAndValidateRevenue } from '../enrichment/enrichment-revenue';
import {
  cleanCEOName,
  cleanEmailAddress,
  cleanResult,
  isValidBusinessEmail,
  normalizeCompanyName,
  validateAndCleanBusinessNumber,
  verifyBusinessNumberWithCompany,
} from '../utils/utils';
import { URLFetch } from './url-fetch';
import { getBusinessNumberFromWebsiteFooter } from './perplexity-website-scraper';
import { getBusinessNumberFromExternalSheetExact } from './external-sheets-api';
import { getHostingProviderFromHTML } from './hosting-analyzer';
import { validateWebsiteUrl } from './website-validator';
import {
  getBusinessNumberFromBiznoByCompanyName,
  verifyBusinessNumberDirectly,
} from './bizno-verification';
import { getBusinessNumberFromGemini_Enhanced } from './gemini-api';
import {
  extractBusinessNumberFromHTMLText,
  searchBusinessNumberWithGemini,
} from './html-text-extractor';

export function getBusinessNumberFromPerplexity(companyName: string): URLFetch {
  const prompt = `한국 회사 "${companyName}"의 사업자등록번호를 찾아주세요. 정확한 10자리 숫자만 반환하세요. 예: 1234567890. 찾을 수 없거나 확실하지 않으면 "정보 없음"이라고 답해주세요.`;
  const content =
    "당신은 한국 기업 정보 전문가입니다. 사업자등록번호는 반드시 10자리 숫자여야 하며, 확실하지 않으면 '정보 없음'으로 답해주세요.";

  return createPerplexityUrlFetch('사업자등록번호', prompt, content, result => {
    return validateAndCleanBusinessNumber(result, companyName);
  });
}

/**
 * 🆕 강화된 Perplexity 사업자등록번호 검색 함수
 * 더 구체적인 프롬프트로 잘못된 정보 수집 방지
 */
export function getBusinessNumberFromPerplexityEnhanced(
  companyName: string,
  existingInfo: any = {}
): string | null {
  // 기존 정보로 컨텍스트 구성
  let contextInfo = '';
  if (existingInfo.website) {
    contextInfo += ` 공식 홈페이지: ${existingInfo.website}.`;
  }
  if (existingInfo.ceo) {
    contextInfo += ` 대표이사: ${existingInfo.ceo}.`;
  }
  if (existingInfo.serviceType) {
    contextInfo += ` 주요 서비스: ${existingInfo.serviceType}.`;
  }
  if (existingInfo.revenue) {
    contextInfo += ` 매출규모: ${existingInfo.revenue}.`;
  }

  const prompt = `한국 회사 "${companyName}"의 고유한 사업자등록번호를 찾아주세요.${contextInfo}

**⚠️ 중요한 주의사항:**
- "${companyName}" 회사 자체의 사업자등록번호만 찾아주세요
- 채용사이트(사람인, 잡코리아, 원티드 등)의 사업자번호는 제외
- 투자정보 사이트(에프앤가이드, 한국거래소 등)의 사업자번호는 제외  
- 광고/마케팅 대행업체의 사업자번호는 제외
- B2B 플랫폼/중개업체의 사업자번호는 제외

**검색 방법:**
1. bizno.net 등 신뢰할 수 있는 기업정보 사이트에서 검색
2. 여러 회사가 검색될 경우 대표자명으로 정확한 회사 식별
3. 사업자등록번호에 하이픈(-)이 있으면 제거하여 10자리 숫자로 변환

**응답 형식:**
- 정확한 10자리 숫자만 반환 (예: 1234567890)
- 하이픈 포함된 형태(139-87-001)는 하이픈 제거 후 반환(1398700196)
- 다른 설명이나 출처 언급 없이 숫자만
- "${companyName}" 고유 사업자번호가 확실하지 않으면 "정보 없음"

**예시:**
- 삼성전자 → 1248100998
- LG전자 → 1078600245  
- 현대자동차 → 2018600340`;
  const systemPrompt =
    "당신은 한국 기업 정보 전문가입니다. 목표 회사의 정확한 사업자등록번호만 찾아주세요. 채용사이트, 투자정보 사이트, 광고대행업체 등의 사업자번호와 혼동하지 마세요. 확실하지 않으면 '정보 없음'으로 답해주세요.";

  const perplexityResult = getBusinessNumberFromPerplexity(companyName);

  // Perplexity API 호출 실행
  const perplexityResponses = perplexityResult.requests.map(request =>
    UrlFetchApp.fetch(request.url, {
      method: request.method as GoogleAppsScript.URL_Fetch.HttpMethod,
      headers: request.headers,
      payload: request.payload,
      muteHttpExceptions: true,
    })
  );

  const result = perplexityResult.handler(perplexityResponses);

  if (result) {
    Logger.log(`🔍 1단계: Perplexity API 검색 - "${result}" 발견`);

    // 🆕 사업자번호 정제 및 검증
    const cleanedNumber = validateAndCleanBusinessNumber(result, companyName);

    // 🆕 개선된 역검증 실행 (회사명 + 대표자명으로 검증)
    let verifiedNumber = cleanedNumber;

    if (cleanedNumber) {
      Logger.log(`🔍 1단계 비즈노 역검증: ${cleanedNumber}`);
      try {
        const isValid = verifyBusinessNumberDirectly(
          cleanedNumber,
          companyName
        );

        if (!isValid) {
          Logger.log(`⚠️ 1단계 - 비즈노 역검증 실패, 다음 단계 진행`);
          verifiedNumber = null;
        } else {
          Logger.log(`✅ 1단계 성공 - Perplexity: ${cleanedNumber}`);
          return verifiedNumber;
        }
      } catch (error) {
        Logger.log(`⚠️ 1단계 역검증 오류: ${error}`);
        verifiedNumber = null;
      }
    }

    // Perplexity가 성공했으면 바로 반환
    if (verifiedNumber) {
      return verifiedNumber;
    }
  } else {
    Logger.log(`⚠️ 1단계 - Perplexity가 사업자번호 찾지 못함`);
  }

  // 2단계: 홈페이지 푸터에서 직접 검색
  if (!result && existingInfo.website) {
    Logger.log(`🔍 2단계: 홈페이지 푸터 직접 검색 (${existingInfo.website})`);
    const footerSearchResult = getBusinessNumberFromWebsiteFooter(
      companyName,
      existingInfo.website
    );

    // 홈페이지 푸터 검색 결과 (역검증 완료된 결과 또는 빈칸)
    if (footerSearchResult) {
      Logger.log(`✅ 2단계 성공 - 홈페이지 푸터: ${footerSearchResult}`);
      return footerSearchResult;
    } else if (footerSearchResult === '') {
      Logger.log(`⚠️ 2단계 - 역검증 실패로 빈칸 반환`);
      return '';
    }
  }

  // 3단계: HTML 텍스트 변환 방식
  if (existingInfo.website) {
    Logger.log(`🔍 3단계: HTML 텍스트 변환 추출`);
    try {
      const websiteResponse = UrlFetchApp.fetch(existingInfo.website, {
        muteHttpExceptions: true,
        followRedirects: true,
        headers: {
          'User-Agent':
            'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/91.0.4472.124 Safari/537.36',
          'Accept':
            'text/html,application/xhtml+xml,application/xml;q=0.9,image/webp,*/*;q=0.8',
          'Accept-Language': 'ko-KR,ko;q=0.9,en;q=0.8',
          'Accept-Encoding': 'gzip, deflate, br',
          'Cache-Control': 'no-cache',
        },
      });

      if (websiteResponse.getResponseCode() === 200) {
        const htmlContent = websiteResponse.getContentText();
        const textResult = extractBusinessNumberFromHTMLText(
          htmlContent,
          companyName
        );

        // HTML 텍스트 결과 (역검증 불필요)
        if (textResult) {
          Logger.log(`✅ 3단계 성공 - HTML 텍스트: ${textResult}`);
          return textResult;
        } else {
          Logger.log(`⚠️ 3단계 - 사업자번호 패턴 없음`);
        }
      }
    } catch (error) {
      Logger.log(`⚠️ 3단계 오류: ${error}`);
    }
  }

  // 4단계: Gemini 검색 (Google 검색 시뮬레이션)
  Logger.log(`🔍 4단계: Gemini 검색 시뮬레이션`);
  const geminiSearchResult = searchBusinessNumberWithGemini(
    companyName,
    existingInfo
  );

  if (geminiSearchResult) {
    // Gemini 검색 결과도 비즈노로 검증
    try {
      const isGeminiSearchValid = verifyBusinessNumberDirectly(
        geminiSearchResult,
        companyName
      );

      if (isGeminiSearchValid) {
        Logger.log(`✅ 4단계 성공 - Gemini 검색: ${geminiSearchResult}`);
        return geminiSearchResult;
      } else {
        Logger.log(`⚠️ 4단계 - 비즈노 역검증 실패, 결과 폐기`);
      }
    } catch (error) {
      Logger.log(`⚠️ 4단계 검증 오류: ${error}`);
    }
  } else {
    Logger.log(`⚠️ 4단계 - Gemini가 사업자번호 찾지 못함`);
  }

  // 비즈노 직접 검색 시도 (5번째 우선순위)
  Logger.log(`🔍 5단계: 비즈노 직접 검색`);
  try {
    const biznoDirectResult = getBusinessNumberFromBiznoByCompanyName(
      companyName,
      existingInfo.ceo || undefined
    );
    if (biznoDirectResult) {
      Logger.log(`✅ 5단계 성공 - 비즈노: ${biznoDirectResult}`);
      return biznoDirectResult;
    } else {
      Logger.log(`⚠️ 5단계 - 비즈노에서 찾지 못함`);
    }
  } catch (error) {
    Logger.log(`⚠️ 5단계 오류: ${error}`);
  }

  // 🚫 모든 검색 방법 실패
  Logger.log(`⚠️ 모든 검색 단계 완료 - "${companyName}" 사업자번호 찾지 못함`);
  return null;
}

/**
 * 🆕 기존 정보를 활용한 향상된 AI 이메일 검색
 */
export function getEmailFromPerplexity_Enhanced(
  companyName: string,
  websiteUrl: string,
  existingInfo: Record<string, string> = {}
): URLFetch {
  // 기존 정보로 컨텍스트 구성
  let contextInfo = '';
  if (existingInfo.ceo) {
    contextInfo += ` 대표이사: ${existingInfo.ceo}.`;
  }
  if (existingInfo.businessNumber) {
    contextInfo += ` 사업자등록번호: ${existingInfo.businessNumber}.`;
  }
  if (existingInfo.serviceType) {
    contextInfo += ` 주요 서비스: ${existingInfo.serviceType}.`;
  }

  const prompt = `한국 회사 "${companyName}"의 공식 연락처 이메일과 홈페이지를 찾아주세요.${contextInfo} 
  
다음 형식으로만 답변해주세요:
이메일: [찾은 이메일 주소]
홈페이지: [찾은 홈페이지 URL]

만약 찾을 수 없으면:
이메일: 이메일 정보 없음
홈페이지: 홈페이지 정보 없음

예시:
이메일: info@company.com
홈페이지: https://www.company.com`;
  const systemPrompt =
    '당신은 기업 연락처 정보 전문가입니다. 주어진 컨텍스트를 활용하여 정확한 이메일 주소를 찾아주세요.';

  return createPerplexityUrlFetch(
    '이메일+홈페이지',
    prompt,
    systemPrompt,
    result => {
      // 응답에서 이메일과 홈페이지 추출
      const emailMatch = result.match(/이메일:\s*([^\n\r]+)/i);
      const websiteMatch = result.match(/홈페이지:\s*([^\n\r]+)/i);

      let foundEmail = null;
      let foundWebsite = null;

      if (emailMatch && emailMatch[1]) {
        const rawEmail = emailMatch[1].trim();
        if (
          rawEmail &&
          rawEmail.includes('@') &&
          !rawEmail.includes('이메일 정보 없음')
        ) {
          const cleanEmail = cleanEmailAddress(rawEmail);
          if (cleanEmail && isValidBusinessEmail(cleanEmail)) {
            foundEmail = cleanEmail;
          }
        }
      }

      if (websiteMatch && websiteMatch[1]) {
        const rawWebsite = websiteMatch[1].trim();
        if (
          rawWebsite &&
          rawWebsite.startsWith('http') &&
          !rawWebsite.includes('홈페이지 정보 없음')
        ) {
          foundWebsite = rawWebsite;
        }
      }

      // 이메일과 홈페이지를 함께 저장할 수 있도록 객체로 반환
      if (foundEmail || foundWebsite) {
        // 전역 변수에 홈페이지 저장 (임시 방식)
        if (foundWebsite) {
          Logger.log(`🌐 AI가 홈페이지 발견: ${foundWebsite}`);
          // 이 홈페이지를 어떻게든 메인 프로세스에 전달해야 함
          (globalThis as any).lastFoundWebsiteFromAI = foundWebsite;
        }

        return foundEmail || '이메일 정보 없음';
      }

      return '이메일 정보 없음';
    },
    100
  );
}

/**
 * 호스팅사 정보를 수집하는 함수
 */
export function getHostingProviderFromPerplexity(
  companyName: string,
  websiteUrl: string,
  existingInfo: Record<string, string> = {}
): URLFetch {
  if (!companyName || !websiteUrl) {
    return {
      requests: [],
      handler: () => '정보 없음',
    };
  }

  // HTML 분석으로만 호스팅사 파악 (Perplexity 미사용)
  const htmlHosting = getHostingProviderFromHTML(websiteUrl);
  if (htmlHosting) {
    Logger.log(`✅ HTML 분석으로 호스팅사 발견: ${htmlHosting}`);
    return {
      requests: [],
      handler: () => htmlHosting,
    };
  }

  // HTML 분석 실패 시 정보 없음 반환 (Perplexity 사용 안함)
  Logger.log(
    `❌ HTML 분석으로 호스팅사 미발견 - 정보 없음 반환: ${companyName}`
  );
  return {
    requests: [],
    handler: () => '정보 없음',
  };
}

/**
 * 🔧 개선된 Perplexity 서비스 유형 검색 (더 구체적인 프롬프트)
 */
export function getServiceTypeFromPerplexity_Enhanced(
  companyName: string,
  websiteUrl: string,
  existingInfo: Record<string, string> = {}
): URLFetch {
  // 기존 정보로 컨텍스트 구성
  let contextInfo = '';
  if (websiteUrl) {
    contextInfo += ` 공식 홈페이지: ${websiteUrl}.`;
  }
  if (existingInfo.ceo) {
    contextInfo += ` 대표이사: ${existingInfo.ceo}.`;
  }
  if (existingInfo.revenue) {
    contextInfo += ` 매출규모: ${existingInfo.revenue}.`;
  }

  const prompt = `한국 회사 "${companyName}"에서 제공하는 주요 서비스나 제품의 구체적인 명칭을 찾아주세요.${contextInfo}

**중요한 구분 규칙:**
1. 회사명 ≠ 서비스명인 경우: 실제 서비스/제품명을 반환
   - 예: "네이버" → "네이버 검색" 또는 "네이버페이"
   - 예: "카카오" → "카카오톡" 또는 "카카오페이"
   - 예: "쿠팡" → "쿠팡이츠" 또는 "로켓배송"

2. 회사명 = 서비스명인 경우: 회사명을 그대로 반환
   - 예: "배달의민족" → "배달의민족"
   - 예: "토스" → "토스"

3. 여러 서비스가 있는 경우: 가장 대표적이고 구체적인 서비스 1개만 선택

**응답 형식:**
- 구체적인 서비스명으로 답변 (5단어 이내)
- 일반적인 용어 사용 금지: "온라인 서비스", "플랫폼", "솔루션" 등
- 찾을 수 없으면 "정보 없음"

**좋은 예시:**
- 삼성전자 → "갤럭시"
- LG전자 → "LG 씽큐"  
- 신한은행 → "신한 SOL"
- 현대카드 → "현대카드 M포인트"`;

  const systemPrompt =
    '당신은 한국 기업의 주요 서비스를 정확히 분석하는 비즈니스 애널리스트입니다. 회사명과 서비스명을 명확히 구분하여 구체적인 서비스명을 찾아주세요.';
  // max_tokens: 150,

  return createPerplexityUrlFetch(
    '서비스 유형',
    prompt,
    systemPrompt,
    result => {
      result = result.replace(/\n.*$/s, '');
      // 5단어 이내로 제한
      const words = result.split(/\s+/);
      if (words.length > 5) {
        result = words.slice(0, 5).join(' ');
      }

      // 추가 정제: 불필요한 설명 제거
      result = result.replace(
        /^(주요\s?서비스는?\s?|대표\s?서비스는?\s?|핵심\s?서비스는?\s?)/i,
        ''
      );

      // 결과 검증 후 반환
      if (result.includes('정보 없음') || result.length === 0) {
        return null;
      }
      return result;
    },
    150
  );
}

/**
 * 🆕 경쟁사 검색 최적화
 */
export function getCompetitorFromPerplexity(
  companyName: string,
  existingInfo: Record<string, string> = {},
  existingCustomers: Set<string> = new Set()
) {
  // 기존 정보로 컨텍스트 구성
  let contextInfo = '';
  if (existingInfo.serviceType) {
    contextInfo += ` 주요 서비스: ${existingInfo.serviceType}.`;
  }
  if (existingInfo.revenue) {
    contextInfo += ` 매출규모: ${existingInfo.revenue}.`;
  }
  if (existingInfo.ceo) {
    contextInfo += ` 대표이사: ${existingInfo.ceo}.`;
  }

  const prompt = `한국 시장에서 "${companyName}" (홈페이지: ${existingInfo.website})의 직접적인 경쟁사 3개를 찾아주세요.${contextInfo} 회사명만 쉼표로 구분하여 나열해주세요. 예: 경쟁사A,(주)경쟁사B,주식회사 경쟁사C. 다른 설명은 없이 답해주세요.`;
  const systemPrompt =
    '당신은 한국 시장 비즈니스 분석 전문가입니다. 주어진 컨텍스트를 활용하여 정확한 경쟁사를 찾아주세요.';
  return createPerplexityUrlFetch(
    '경쟁사',
    prompt,
    systemPrompt,
    result => {
      const competitors = result
        .split(',')
        .map((name: string) => name.trim().replace(/^"|"$/g, ''));
      if (competitors && competitors.length > 0) {
        for (const competitor of competitors) {
          const normalizedCompetitor = normalizeCompanyName(competitor);
          if (
            normalizedCompetitor &&
            existingCustomers.has(normalizedCompetitor)
          ) {
            Logger.log(`🏆 경쟁사 매칭 성공: ${competitor}`);
            return competitor.trim();
          }
        }
      }
      return null;
    },
    80
  );
}

export function getServiceTypeFromPerplexity(
  companyName: string,
  websiteUrl: string,
  existingInfo: Record<string, string> = {}
): URLFetch {
  // 기존 정보로 컨텍스트 구성
  let contextInfo = '';
  if (websiteUrl) {
    contextInfo += ` 공식 홈페이지: ${websiteUrl}.`;
  }
  if (existingInfo.ceo) {
    contextInfo += ` 대표이사: ${existingInfo.ceo}.`;
  }
  if (existingInfo.revenue) {
    contextInfo += ` 매출규모: ${existingInfo.revenue}.`;
  }

  const prompt = `한국 회사 "${companyName}"에서 제공하는 주요 서비스나 제품의 명칭을 찾아주세요.${contextInfo}

**중요한 규칙:**
1. 회사명과 서비스명이 다른 경우: 실제 서비스/제품명을 반환 (예: "네이버" → "네이버 검색", "카카오" → "카카오톡")
2. 회사명과 서비스명이 같은 경우: 회사명을 그대로 반환 (예: "배달의민족" → "배달의민족")
3. 여러 서비스가 있는 경우: 가장 대표적인 서비스 1개만 선택

**응답 형식:** 
- 서비스명이 회사명과 다른 경우: 구체적인 서비스명 (예: "카카오톡", "네이버 페이", "토스")
- 서비스명이 회사명과 같은 경우: 회사명 그대로 (예: "배달의민족", "야놀자")
- 5단어 이내의 한국어로 간단히 답변
- 찾을 수 없으면 "정보 없음"

**예시:**
- 카카오 → "카카오톡"
- 네이버 → "네이버 검색" 
- 토스뱅크 → "토스"
- 배달의민족 → "배달의민족"
- 야놀자 → "야놀자"`;

  const systemPrompt =
    '당신은 한국 기업의 주요 서비스를 정확히 분석하는 비즈니스 애널리스트입니다. 회사명과 서비스명의 차이를 명확히 구분하여 실제 서비스명을 찾아주세요.';

  return createPerplexityUrlFetch(
    '서비스 유형',
    prompt,
    systemPrompt,
    result => {
      result = result.replace(/\n.*$/s, ''); // 첫 줄만 가져오기
      result = cleanResult(result);

      // 5단어 이내로 제한
      const words = result.split(/\s+/);
      if (words.length > 5) {
        result = words.slice(0, 5).join(' ');
      }

      // 추가 정제: 불필요한 설명 제거
      result = result.replace(
        /^(주요\s?서비스는?\s?|대표\s?서비스는?\s?|핵심\s?서비스는?\s?)/i,
        ''
      );
      result = result.replace(/\s*(서비스|제품|솔루션|플랫폼)$/i, '');

      Logger.log(`서비스 유형 분석 결과 (${companyName}): "${result}"`);

      // 결과 검증
      if (result.includes('정보 없음') || result.length === 0) {
        return null;
      }

      // 회사명과 동일한지 확인하여 로그 남기기
      const normalizedCompanyName = normalizeCompanyName(companyName);
      const normalizedResult = normalizeCompanyName(result);

      if (normalizedCompanyName === normalizedResult) {
        Logger.log(`  → 회사명과 서비스명이 동일: "${result}"`);
      } else {
        Logger.log(
          `  → 회사명과 서비스명이 다름: "${companyName}" vs "${result}"`
        );
      }
      return result;
    },
    100
  );
}

/**
 * 🆕 [신규] 기존 정보를 최대한 활용한 향상된 홈페이지 URL 검색 함수
 */
export function getWebsiteFromPerplexity_Enhanced(
  companyName: string,
  existingInfo: Record<string, string> = {}
): URLFetch {
  let contextInfo = '';

  // 🆕 모든 기존 정보를 활용하여 컨텍스트 구성
  if (existingInfo.ceo) {
    contextInfo += ` 대표이사: ${existingInfo.ceo}.`;
  }
  if (existingInfo.businessNumber) {
    contextInfo += ` 사업자등록번호: ${existingInfo.businessNumber}.`;
  }
  if (existingInfo.serviceType) {
    contextInfo += ` 주요 서비스: ${existingInfo.serviceType}.`;
  }
  if (existingInfo.revenue) {
    contextInfo += ` 매출규모: ${existingInfo.revenue}.`;
  }

  const prompt = `한국 회사 "${companyName}"의 공식 홈페이지 URL을 정확히 찾아주세요.${contextInfo}

**검색 방법:**
1. 회사명 + 대표자명으로 공식 홈페이지 검색
2. 사업자등록번호로 기업정보 사이트에서 홈페이지 확인
3. 주요 서비스명으로 연관 검색하여 회사 홈페이지 찾기
4. 매출 규모를 참고하여 동일 회사명 중 정확한 회사 식별

**중요 주의사항:**
- "${companyName}" 회사 자체의 공식 홈페이지만 찾아주세요
- 동일한 회사명이 여러 개 있을 경우 위 정보로 정확한 회사 식별
- 채용사이트(사람인, 잡코리아 등)나 블로그는 제외
- 중개 플랫폼이나 리뷰 사이트는 제외

**응답 형식:**
- https로 시작하는 URL만 정확히 반환
- 다른 설명 없이 URL만 답변
- 찾을 수 없으면 "정보 없음"
- 예: https://example.com`;

  const systemPrompt =
    '당신은 한국 기업의 공식 홈페이지 URL을 정확히 찾는 전문가입니다. 주어진 컨텍스트 정보(대표자명, 사업자번호, 서비스유형, 매출규모)를 종합적으로 활용하여 정확한 회사를 식별하고 공식 홈페이지를 찾아주세요.';

  return createPerplexityUrlFetch(
    '홈페이지 URL',
    prompt,
    systemPrompt,
    result => {
      result = result.replace(/\/$/, ''); // 마지막 슬래시 제거

      // 기본 URL 형식 검사
      if (!result || !result.startsWith('http') || !result.includes('.')) {
        Logger.log(`❌ 홈페이지 URL 기본 형식 오류: ${result}`);
        return null;
      }

      // 🆕 종합적인 웹사이트 검증 (만료/파킹 사이트 필터링)
      Logger.log(`🔍 홈페이지 URL 종합 검증 시작: ${result}`);

      try {
        const validation = validateWebsiteUrl(result, companyName);

        if (!validation.isValid) {
          Logger.log(
            `⚠️ 홈페이지 URL 검증 경고: ${validation.reason} - URL: ${result} (그래도 저장)`
          );
          // 검증 실패해도 기본 URL 형식이 맞으면 저장
          if (result.startsWith('http') && result.includes('.')) {
            Logger.log(`✅ 기본 형식 검증 통과로 홈페이지 저장: ${result}`);
            return result;
          }
        } else {
          Logger.log(`✅ 홈페이지 URL 검증 통과: ${result}`);
          return result;
        }
      } catch (error) {
        Logger.log(`⚠️ 홈페이지 검증 중 오류 - 기본 형식으로 저장: ${result}`);
        // 검증 중 오류 발생해도 기본 형식이 맞으면 저장
        if (result.startsWith('http') && result.includes('.')) {
          return result;
        }
      }

      Logger.log(`❌ 홈페이지 URL 최종 거부: ${result}`);
      return null;
    },
    50
  );
}

/**
 * 🔧 기존 Perplexity 매출액 검색 함수 (개선된 프롬프트)
 */
export function getRevenueFromPerplexity_Enhanced(
  companyName: string,
  existingInfo: Record<string, string> = {}
): URLFetch {
  // 기존 정보로 컨텍스트 구성
  let contextInfo = '';
  if (existingInfo.website) {
    contextInfo += ` 공식 홈페이지: ${existingInfo.website}.`;
  }
  if (existingInfo.ceo) {
    contextInfo += ` 대표이사: ${existingInfo.ceo}.`;
  }
  if (existingInfo.businessNumber) {
    contextInfo += ` 사업자등록번호: ${existingInfo.businessNumber}.`;
  }
  if (existingInfo.serviceType) {
    contextInfo += ` 주요 서비스: ${existingInfo.serviceType}.`;
  }

  const currentYear = new Date().getFullYear();
  const prompt = `한국 회사 "${companyName}"의 가장 최신 연도 공식 매출액 또는 거래액을 찾아주세요.${contextInfo}

**중요: 반드시 가장 최근 연도의 데이터를 우선 검색하세요.**
- ${currentYear}년 또는 ${currentYear - 1}년 데이터를 우선 찾으세요
- 최신 연도 데이터가 없으면 그 이전 연도 사용

**검색 우선순위:**
1. dart.fss.or.kr 전자공시 (사업보고서, 감사보고서)
2. 공식 IR 자료, 실적발표
3. 언론 보도된 공식 발표

**매출액 vs 거래액 구분:**
- 거래액(GMV, 총거래액): 플랫폼에서 발생한 총 거래 금액 (이커머스, 핀테크 등)
- 매출액(Revenue): 회사의 실제 수익

**응답 형식:**
- 거래액인 경우: "YYYY년 거래액: X조 X억원"
- 매출액인 경우: "YYYY년 매출액: X조 X억원"
- 반드시 연도와 거래액/매출액 구분을 포함하세요
- 추정치나 예상치는 제외
- 출처가 불분명하면 "정보 없음"

**예시:**
- 쿠팡 → 2024년 거래액: 41조원
- 토스 → 2024년 거래액: 150조원
- 삼성전자 → 2024년 매출액: 302조원
- 네이버 → 2024년 매출액: 10조원`;

  const systemPrompt = `당신은 한국 기업의 재무 정보 전문가입니다. dart.fss.or.kr 공시 정보를 최우선으로 참조하세요. 반드시 ${currentYear}년 또는 ${currentYear - 1}년 등 가장 최신 연도의 공식 데이터를 찾으세요. 거래액(GMV)과 매출액(Revenue)을 명확히 구분해서 응답하세요. 추정치나 불확실한 정보는 절대 제외하세요.`;

  return createPerplexityUrlFetch(
    '매출액',
    prompt,
    systemPrompt,
    result => {
      return cleanAndValidateRevenue(result, companyName, 'Perplexity');
    },
    100
  );
}

/**
 * 🆕 Perplexity로 대표자명 검색하는 전용 함수
 */
export function getCEOFromPerplexity_Enhanced(
  companyName: string,
  existingInfo: Record<string, string> = {}
): URLFetch {
  // 기존 정보로 컨텍스트 구성
  let contextInfo = '';
  if (existingInfo.website) {
    contextInfo += ` 공식 홈페이지: ${existingInfo.website}.`;
  }
  if (existingInfo.businessNumber) {
    contextInfo += ` 사업자등록번호: ${existingInfo.businessNumber}.`;
  }
  if (existingInfo.serviceType) {
    contextInfo += ` 주요 서비스: ${existingInfo.serviceType}.`;
  }
  if (existingInfo.revenue) {
    contextInfo += ` 매출규모: ${existingInfo.revenue}.`;
  }

  const prompt = `한국 회사 "${companyName}"의 현재 대표이사(CEO) 이름을 찾아주세요.${contextInfo}

**반드시 공식 출처를 우선 참조하세요:**
1. dart.fss.or.kr (금융감독원 전자공시)
2. 공식 뉴스 기사
3. 회사 공식 홈페이지

대표이사의 실명(한글 2-4자)만 정확히 반환하세요. 예시:
- 김철수
- 이영희

**중요: 확실하지 않거나 출처가 불분명하면 반드시 "정보 없음"이라고 답하세요.**
다른 설명이나 직책명 없이 이름만 답해주세요.`;

  const systemPrompt =
    '당신은 한국 기업의 경영진 정보 전문가입니다. dart.fss.or.kr, 공식 뉴스 등 신뢰할 수 있는 출처만 참조하세요. 불확실하거나 추측인 경우 반드시 "정보 없음"으로 답하세요. 과거 대표이사나 퇴임한 경영진은 제외하세요.';

  return createPerplexityUrlFetch(
    '대표자명',
    prompt,
    systemPrompt,
    result => {
      return cleanCEOName(result);
    },
    50
  );
}

function createPerplexityRequest(
  prompt: string,
  systemPrompt: string,
  maxTokens = 50,
  temperature = 0.1
): GoogleAppsScript.URL_Fetch.URLFetchRequest {
  const url = 'https://api.perplexity.ai/chat/completions';
  const payload = {
    model: 'sonar-pro',
    messages: [
      {
        role: 'system',
        content: systemPrompt,
      },
      {
        role: 'user',
        content: prompt,
      },
    ],
    max_tokens: maxTokens,
    temperature: temperature,
  };

  return {
    url: url,
    method: 'post',
    headers: {
      'Content-Type': 'application/json',
      'Authorization': 'Bearer ' + PPLX_API_KEY,
    },
    payload: JSON.stringify(payload),
    muteHttpExceptions: true,
  };
}

export function createPerplexityUrlFetch(
  requestName: string,
  prompt: string,
  systemPrompt: string,
  handler: (result: string) => string | null,
  maxTokens = 50,
  temperature = 0.1
): URLFetch {
  return {
    requests: [
      createPerplexityRequest(prompt, systemPrompt, maxTokens, temperature),
    ],
    handler: responses => {
      const response = responses[0];
      const responseCode = response.getResponseCode();

      if (responseCode === 200) {
        const jsonResponse = JSON.parse(response.getContentText());
        if (jsonResponse.choices && jsonResponse.choices.length > 0) {
          let result = jsonResponse.choices[0].message.content.trim();

          // 결과 정제
          result = result.replace(/^["']|["']$/g, '');
          result = cleanResult(result);
          const newResult = handler(result);

          Logger.log(
            `${requestName} Perplexity 검색 결과 "${result}" -> "${newResult}"`
          );

          return newResult;
        }
      } else {
        Logger.log(
          `${requestName} Perplexity 검색 API 오류: ${responseCode} - ${response.getContentText()}`
        );
      }
      return null;
    },
  };
}

/**
 * 🚀 병렬 사업자번호 검색 (URLFetch 패턴)
 * Perplexity + 홈페이지 HTML + Bizno를 동시에 요청하여 속도 향상
 */
export function getBusinessNumberParallel(
  companyName: string,
  existingInfo: Record<string, string> = {}
): URLFetch {
  const requests: GoogleAppsScript.URL_Fetch.URLFetchRequest[] = [];
  const requestTypes: string[] = [];

  // 1. Perplexity API 요청
  const perplexityPrompt = `한국 회사 "${companyName}"의 사업자등록번호를 찾아주세요. 정확한 10자리 숫자만 반환하세요. 예: 1234567890. 찾을 수 없으면 "정보 없음"`;
  const perplexitySystem =
    '당신은 한국 기업 정보 전문가입니다. 사업자등록번호는 반드시 10자리 숫자여야 합니다.';

  requests.push(
    createPerplexityRequest(perplexityPrompt, perplexitySystem, 50, 0.1)
  );
  requestTypes.push('perplexity');

  // 2. 홈페이지 HTML 요청 (있으면)
  if (existingInfo.website) {
    requests.push({
      url: existingInfo.website,
      method: 'get',
      headers: {
        'User-Agent':
          'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36',
        'Accept': 'text/html,application/xhtml+xml',
      },
      muteHttpExceptions: true,
      followRedirects: true,
    });
    requestTypes.push('website');
  }

  // 3. Bizno 검색 요청
  const encodedCompanyName = encodeURIComponent(companyName);
  requests.push({
    url: `https://bizno.net/article/${encodedCompanyName}`,
    method: 'get',
    headers: {
      'User-Agent':
        'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36',
      'Accept': 'text/html,application/xhtml+xml',
    },
    muteHttpExceptions: true,
  });
  requestTypes.push('bizno');

  return {
    requests,
    handler: (responses: GoogleAppsScript.URL_Fetch.HTTPResponse[]) => {
      let resultFromPerplexity: string | null = null;
      let resultFromWebsite: string | null = null;
      let resultFromBizno: string | null = null;

      let responseIndex = 0;

      for (let i = 0; i < requestTypes.length; i++) {
        const type = requestTypes[i];
        const response = responses[responseIndex++];

        if (response.getResponseCode() !== 200) {
          Logger.log(`⚠️ ${type} 요청 실패: ${response.getResponseCode()}`);
          continue;
        }

        try {
          if (type === 'perplexity') {
            const json = JSON.parse(response.getContentText());
            const content = json.choices?.[0]?.message?.content?.trim();
            if (content && !content.includes('정보 없음')) {
              const cleaned = validateAndCleanBusinessNumber(
                content,
                companyName
              );
              if (cleaned) {
                resultFromPerplexity = cleaned;
                Logger.log(`✅ Perplexity 결과: ${cleaned}`);
              }
            }
          } else if (type === 'website') {
            const html = response.getContentText();
            const extracted = extractBusinessNumberFromHTML(html);
            if (extracted) {
              resultFromWebsite = extracted;
              Logger.log(`✅ 홈페이지 HTML 결과: ${extracted}`);
            }
          } else if (type === 'bizno') {
            const html = response.getContentText();
            const extracted = extractBusinessNumberFromBiznoHTML(
              html,
              companyName
            );
            if (extracted) {
              resultFromBizno = extracted;
              Logger.log(`✅ Bizno 결과: ${extracted}`);
            }
          }
        } catch (error) {
          Logger.log(
            `⚠️ ${type} 처리 오류: ${error instanceof Error ? error.message : String(error)}`
          );
        }
      }

      // 🎯 교차 검증: 여러 소스에서 같은 결과가 나오면 더 신뢰
      const allResults = [
        { source: '홈페이지', value: resultFromWebsite, priority: 3 },
        { source: 'Bizno', value: resultFromBizno, priority: 2 },
        { source: 'Perplexity', value: resultFromPerplexity, priority: 1 },
      ].filter(r => r.value !== null);

      if (allResults.length === 0) {
        Logger.log(
          `❌ 병렬 검색 실패: ${companyName} - 모든 소스에서 결과 없음`
        );
        return null;
      }

      // 결과가 1개면 그대로 사용
      if (allResults.length === 1) {
        Logger.log(
          `🎯 단일 소스 결과: ${allResults[0].source} - ${allResults[0].value}`
        );
        return allResults[0].value;
      }

      // 결과가 2개 이상이면 교차 검증
      Logger.log(
        `🔍 교차 검증 시작: ${allResults.map(r => `${r.source}=${r.value}`).join(', ')}`
      );

      // 동일한 결과가 있는지 확인 (2개 이상 일치하면 확정)
      const valueCounts: Record<string, { count: number; sources: string[] }> =
        {};
      for (const r of allResults) {
        if (!valueCounts[r.value!]) {
          valueCounts[r.value!] = { count: 0, sources: [] };
        }
        valueCounts[r.value!].count++;
        valueCounts[r.value!].sources.push(r.source);
      }

      // 2개 이상 일치하는 결과 찾기
      for (const [value, info] of Object.entries(valueCounts)) {
        if (info.count >= 2) {
          Logger.log(
            `✅ 교차 검증 성공: ${value} (${info.sources.join(' + ')} 일치)`
          );
          return value;
        }
      }

      // 모두 다른 결과면 우선순위로 선택 (홈페이지 > Bizno > Perplexity)
      const sorted = allResults.sort((a, b) => b.priority - a.priority);
      Logger.log(
        `⚠️ 교차 검증 불일치: 우선순위로 선택 - ${sorted[0].source} = ${sorted[0].value}`
      );
      return sorted[0].value;
    },
  };
}

/**
 * HTML에서 사업자번호 추출 (간단 버전)
 */
function extractBusinessNumberFromHTML(html: string): string | null {
  // 사업자번호 패턴 (XXX-XX-XXXXX 또는 XXXXXXXXXX)
  const patterns = [
    /사업자(?:등록)?번호\s*[:：]?\s*(\d{3}[-\s]?\d{2}[-\s]?\d{5})/gi,
    /business\s*(?:registration\s*)?(?:no|number)\s*[:：]?\s*(\d{3}[-\s]?\d{2}[-\s]?\d{5})/gi,
    /(\d{3}-\d{2}-\d{5})/g,
  ];

  for (const pattern of patterns) {
    const match = html.match(pattern);
    if (match) {
      const cleaned = match[0].replace(/[^0-9]/g, '');
      if (cleaned.length === 10) {
        return cleaned;
      }
    }
  }

  return null;
}

/**
 * Bizno HTML에서 사업자번호 추출
 */
function extractBusinessNumberFromBiznoHTML(
  html: string,
  companyName: string
): string | null {
  // bizno.net 결과 페이지에서 사업자번호 추출
  const patterns = [
    /사업자번호\s*[:：]?\s*(\d{3}-\d{2}-\d{5})/gi,
    /(\d{3}-\d{2}-\d{5})/g,
  ];

  // 회사명이 페이지에 있는지 확인 (정확도 향상)
  const normalizedName = normalizeCompanyName(companyName);
  if (!html.includes(companyName) && !html.includes(normalizedName)) {
    return null;
  }

  for (const pattern of patterns) {
    const matches = html.matchAll(pattern);
    for (const match of matches) {
      const cleaned =
        match[1]?.replace(/[^0-9]/g, '') || match[0].replace(/[^0-9]/g, '');
      if (cleaned.length === 10) {
        return cleaned;
      }
    }
  }

  return null;
}
