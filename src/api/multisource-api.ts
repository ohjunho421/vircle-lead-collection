import {
  getCEOFromPerplexity_Enhanced,
  getRevenueFromPerplexity_Enhanced,
  getServiceTypeFromPerplexity,
  getWebsiteFromPerplexity_Enhanced,
} from './perplexity-api';
import { getCEOFromWebsiteFooter } from './perplexity-website-scraper';
import { cleanCEOName } from '../utils/utils';
import {
  getCompanyInfoFromGemini_Enhanced,
  getServiceTypeFromGemini,
} from './gemini-api';
import { getWebsiteFromGoogleSearch } from './google-search-api';
import { validateWebsiteUrl } from './website-validator';
import { joinURLFetch, URLFetch } from './url-fetch';
import {
  validateWebsiteResults,
  validateServiceTypeResults,
} from '../utils/utils';

/**
 * 🎯 3-Way 검증 시스템 - 신뢰도 등급별 결과 선택
 */
function validate3WayResults(
  perplexityResult: string | null,
  geminiResult: string | null,
  googleResult: string | null,
  companyName: string
): string | null {
  // 1. 100% 신뢰도: 3개 결과가 모두 일치
  if (
    perplexityResult &&
    geminiResult &&
    googleResult &&
    perplexityResult === geminiResult &&
    geminiResult === googleResult
  ) {
    Logger.log(`🎯 100% 신뢰도: 3개 소스 완전 일치 - ${perplexityResult}`);
    return perplexityResult;
  }

  // 2. 90% 신뢰도: Google + AI 1개 일치 (Google 우선)
  if (googleResult) {
    if (googleResult === perplexityResult) {
      Logger.log(`🎯 90% 신뢰도: Google + Perplexity 일치 - ${googleResult}`);
      return googleResult;
    }
    if (googleResult === geminiResult) {
      Logger.log(`🎯 90% 신뢰도: Google + Gemini 일치 - ${googleResult}`);
      return googleResult;
    }
  }

  // 3. 80% 신뢰도: AI 2개 일치
  if (perplexityResult && geminiResult && perplexityResult === geminiResult) {
    Logger.log(`🎯 80% 신뢰도: Perplexity + Gemini 일치 - ${perplexityResult}`);
    return perplexityResult;
  }

  // 4. 개별 신뢰도 평가 (70% > 60% > 50%)
  if (googleResult) {
    Logger.log(`🎯 70% 신뢰도: Google 단독 - ${googleResult}`);
    return googleResult;
  }

  if (perplexityResult) {
    Logger.log(`🎯 60% 신뢰도: Perplexity 단독 - ${perplexityResult}`);
    return perplexityResult;
  }

  if (geminiResult) {
    Logger.log(`🎯 50% 신뢰도: Gemini 단독 - ${geminiResult}`);
    return geminiResult;
  }

  Logger.log(`❌ 모든 소스에서 결과 없음`);
  return null;
}

/**
 * 🆕 대표자명 수집: 1) 홈페이지 푸터 우선 → 2) Perplexity 폴백
 */
export function getCEOFromMultipleSources(
  companyName: string,
  existingInfo: Record<string, string> = {}
): URLFetch {
  Logger.log(`👤 대표자명 검색: ${companyName}`);

  if (existingInfo.website) {
    const footerCEO = getCEOFromWebsiteFooter(existingInfo.website);
    if (footerCEO) {
      Logger.log(`👤 푸터에서 대표자명 발견 (가장 정확): ${footerCEO}`);
      return {
        requests: [],
        handler: () => footerCEO,
      };
    }
  }

  const perplexityUrlFetch = getCEOFromPerplexity_Enhanced(
    companyName,
    existingInfo
  );

  return {
    requests: perplexityUrlFetch.requests,
    handler: responses => {
      const perplexityResult = perplexityUrlFetch.handler(responses);
      const cleanedPerplexity = cleanCEOName(perplexityResult || '');

      if (cleanedPerplexity) {
        Logger.log(`👤 Perplexity로 대표자명 발견: ${cleanedPerplexity}`);
        return cleanedPerplexity;
      }

      Logger.log(`👤 대표자명을 찾을 수 없음`);
      return null;
    },
  };
}

/**
 * 🆕 매출액 수집 - Perplexity만 사용 (속도 최적화)
 */
export function getRevenueFromMultipleSources(
  companyName: string,
  existingInfo: Record<string, string> = {}
): URLFetch {
  Logger.log(`💰 매출액 검색: ${companyName}`);

  const perplexityUrlFetch = getRevenueFromPerplexity_Enhanced(
    companyName,
    existingInfo
  );

  return {
    requests: perplexityUrlFetch.requests,
    handler: responses => {
      const perplexityResult = perplexityUrlFetch.handler(responses);

      if (perplexityResult && perplexityResult !== '정보 없음') {
        Logger.log(`💰 Perplexity로 매출액 발견: ${perplexityResult}`);
        return perplexityResult;
      }

      Logger.log(`💰 매출액을 찾을 수 없음`);
      return null;
    },
  };
}

/**
 * 🔍 다중 소스로 홈페이지 수집 (정확성 향상)
 */
export function collectWebsiteMultiSource(
  companyName: string,
  existingInfo: Record<string, string>
): URLFetch {
  Logger.log(`🌐 홈페이지 3-Way 검증 시스템 시작: ${companyName}`);

  // 🎯 3개 소스 동시 검색
  const perplexityUrlFetch = getWebsiteFromPerplexity_Enhanced(
    companyName,
    existingInfo
  );

  const geminiUrlFetch = getCompanyInfoFromGemini_Enhanced(
    companyName,
    '대표홈페이지',
    existingInfo
  );

  const googleSearchUrlFetch = getWebsiteFromGoogleSearch(
    companyName,
    existingInfo
  );

  // 🆕 3-Way 검증 시스템 (2개씩 중첩)
  return joinURLFetch(
    joinURLFetch(
      perplexityUrlFetch,
      geminiUrlFetch,
      (perplexityResult: string | null, geminiResult: string | null) => {
        return JSON.stringify({
          perplexity: perplexityResult,
          gemini: geminiResult,
        });
      }
    ),
    googleSearchUrlFetch,
    (aiResultsStr: string | null, googleResult: string | null) => {
      let perplexityResult: string | null = null;
      let geminiResult: string | null = null;

      try {
        if (aiResultsStr) {
          const aiResults = JSON.parse(aiResultsStr);
          perplexityResult = aiResults.perplexity;
          geminiResult = aiResults.gemini;
        }
      } catch (error) {
        Logger.log(`❌ AI 결과 파싱 오류: ${error}`);
      }

      Logger.log(`📊 3-Way 검색 결과:`);
      Logger.log(`  🤖 Perplexity: ${perplexityResult || '없음'}`);
      Logger.log(`  🧠 Gemini: ${geminiResult || '없음'}`);
      Logger.log(`  🔍 Google: ${googleResult || '없음'}`);

      // 🎯 3-Way 검증 로직
      const validatedWebsite = validate3WayResults(
        perplexityResult,
        geminiResult,
        googleResult,
        companyName
      );

      Logger.log(`🌐 3-Way 검증 최종 결과: ${validatedWebsite || '정보 없음'}`);
      return validatedWebsite;
    }
  );
}

/**
 * 🎯 다중 소스로 서비스유형 수집
 */
export function collectServiceTypeMultiSource(
  companyName: string,
  websiteUrl: string,
  existingInfo: Record<string, string>
): URLFetch {
  Logger.log(`🎯 서비스유형 다중 소스 검색: ${companyName}`);

  const perplexityUrlFetch = getServiceTypeFromPerplexity(
    companyName,
    websiteUrl,
    existingInfo
  );

  const geminiUrlFetch = getServiceTypeFromGemini(
    companyName,
    websiteUrl,
    existingInfo
  );

  return joinURLFetch(
    perplexityUrlFetch,
    geminiUrlFetch,
    (perplexityResult, geminiResult) => {
      const validatedService = validateServiceTypeResults(
        [perplexityResult, geminiResult],
        companyName
      );

      Logger.log(`🎯 서비스유형 최종 결과: ${validatedService || '정보 없음'}`);
      return validatedService;
    }
  );
}
