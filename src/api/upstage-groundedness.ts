/**
 * Upstage AI Groundedness Check API for Google Apps Script
 * 환각(hallucination) 감소를 위한 생성 콘텐츠 검증 시스템
 */

import { UPSTAGE_API_KEY } from '../config/constants';

interface GroundednessCheckResult {
  groundedness: 'grounded' | 'notGrounded' | 'notSure';
  confidenceScore: number;
  isVerified: boolean;
  error?: string;
}

/**
 * Upstage Groundedness Check API 호출
 *
 * @param context 참조 문서 (Perplexity 조사 결과, 홈페이지 HTML 등)
 * @param answer 검증할 답변 (생성된 이메일, 사업자번호 등)
 * @returns 검증 결과
 */
export function checkGroundedness(
  context: string,
  answer: string
): GroundednessCheckResult {
  try {
    const url = 'https://api.upstage.ai/v1/solar/chat/completions';

    const payload = {
      model: 'solar-1-mini-groundedness-check',
      messages: [
        {
          role: 'user',
          content: context,
        },
        {
          role: 'assistant',
          content: answer,
        },
      ],
    };

    const options: GoogleAppsScript.URL_Fetch.URLFetchRequestOptions = {
      method: 'post',
      headers: {
        'Authorization': `Bearer ${UPSTAGE_API_KEY}`,
        'Content-Type': 'application/json',
      },
      payload: JSON.stringify(payload),
      muteHttpExceptions: true,
    };

    const response = UrlFetchApp.fetch(url, options);
    const responseCode = response.getResponseCode();

    if (responseCode === 200) {
      const result = JSON.parse(response.getContentText());
      const groundedness = result.groundedness_result as
        | 'grounded'
        | 'notGrounded'
        | 'notSure';

      // 신뢰도 점수 계산
      const confidenceMap: Record<string, number> = {
        grounded: 1.0,
        notSure: 0.5,
        notGrounded: 0.0,
      };
      const confidenceScore = confidenceMap[groundedness] || 0.0;

      Logger.log(
        `✅ Groundedness Check 완료: ${groundedness} (신뢰도: ${confidenceScore})`
      );

      return {
        groundedness: groundedness,
        confidenceScore: confidenceScore,
        isVerified: groundedness === 'grounded',
      };
    } else {
      const errorMsg = `Upstage API 오류: ${responseCode} - ${response.getContentText()}`;
      Logger.log(`❌ ${errorMsg}`);

      return {
        groundedness: 'notSure',
        confidenceScore: 0.0,
        isVerified: false,
        error: errorMsg,
      };
    }
  } catch (error) {
    const errorMsg = `Groundedness Check 오류: ${error instanceof Error ? error.message : String(error)}`;
    Logger.log(`❌ ${errorMsg}`);

    return {
      groundedness: 'notSure',
      confidenceScore: 0.0,
      isVerified: false,
      error: errorMsg,
    };
  }
}

/**
 * 사업자 정보가 출처에 근거하는지 검증
 *
 * @param sourceContext 출처 문서 (홈페이지 HTML, Perplexity 조사 등)
 * @param businessNumber 검증할 사업자번호 (선택)
 * @param revenue 검증할 매출액 (선택)
 * @param ceoName 검증할 대표자명 (선택)
 * @returns 각 항목별 검증 결과
 */
export function verifyBusinessData(
  sourceContext: string,
  businessNumber?: string,
  revenue?: string,
  ceoName?: string
): {
  businessNumber?: GroundednessCheckResult;
  revenue?: GroundednessCheckResult;
  ceoName?: GroundednessCheckResult;
  allVerified: boolean;
  verifiedCount: number;
  totalCount: number;
} {
  const results: {
    businessNumber?: GroundednessCheckResult;
    revenue?: GroundednessCheckResult;
    ceoName?: GroundednessCheckResult;
  } = {};

  if (businessNumber) {
    const answer = `사업자등록번호: ${businessNumber}`;
    results.businessNumber = checkGroundedness(sourceContext, answer);
  }

  if (revenue) {
    const answer = `매출액: ${revenue}`;
    results.revenue = checkGroundedness(sourceContext, answer);
  }

  if (ceoName) {
    const answer = `대표자명: ${ceoName}`;
    results.ceoName = checkGroundedness(sourceContext, answer);
  }

  // 전체 검증 통과 여부
  const allVerified = Object.values(results).every(r => r.isVerified);
  const verifiedCount = Object.values(results).filter(r => r.isVerified).length;
  const totalCount = Object.keys(results).length;

  return {
    ...results,
    allVerified,
    verifiedCount,
    totalCount,
  };
}

/**
 * 🆕 Gemini 검색 결과를 Groundedness Check로 검증
 *
 * @param companyName 회사명
 * @param geminiResult Gemini가 반환한 결과
 * @param sourceContext 참조 문서 (Perplexity 조사, 홈페이지 HTML 등)
 * @returns 검증 결과 (검증 통과 시 geminiResult 반환, 실패 시 null)
 */
export function verifyGeminiResult(
  companyName: string,
  geminiResult: string,
  sourceContext: string
): string | null {
  Logger.log(`🔍 ${companyName}: Gemini 결과 검증 중... "${geminiResult}"`);

  const result = checkGroundedness(sourceContext, geminiResult);

  if (result.groundedness === 'grounded') {
    Logger.log(`✅ ${companyName}: Gemini 결과 검증 통과!`);
    return geminiResult;
  } else if (result.groundedness === 'notGrounded') {
    Logger.log(
      `❌ ${companyName}: Gemini 결과 환각 감지! 근거 없는 정보 - 무효 처리`
    );
    return null;
  } else {
    // notSure 인 경우 보수적으로 무효 처리 (선택적으로 허용 가능)
    Logger.log(`⚠️ ${companyName}: Gemini 결과 불확실 - 보수적으로 무효 처리`);
    return null;
  }
}

/**
 * 🆕 Perplexity 조사 결과를 회사 홈페이지와 역검증
 *
 * @param companyName 회사명
 * @param perplexityContent Perplexity 조사 내용
 * @param websiteUrl 회사 홈페이지 URL
 * @returns 역방향 검증 결과
 */
export function verifyPerplexityWithWebsite(
  companyName: string,
  perplexityContent: string,
  websiteUrl: string
): { verified: boolean; reason: string; groundedness?: string } {
  try {
    Logger.log(
      `🔄 ${companyName}: Perplexity 역검증 시작 (홈페이지: ${websiteUrl})`
    );

    // 홈페이지 HTML 가져오기
    const response = UrlFetchApp.fetch(websiteUrl, {
      method: 'get',
      headers: {
        'User-Agent':
          'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36',
      },
      muteHttpExceptions: true,
    });

    if (response.getResponseCode() !== 200) {
      Logger.log(
        `⚠️ ${companyName}: 홈페이지 접근 실패 (${response.getResponseCode()})`
      );
      return { verified: false, reason: 'website_unavailable' };
    }

    const websiteHtml = response.getContentText().substring(0, 15000); // 앞 15KB만 사용

    // Groundedness Check
    const result = checkGroundedness(websiteHtml, perplexityContent);

    if (result.groundedness === 'notGrounded') {
      Logger.log(
        `⚠️ ${companyName}: Perplexity 조사 결과가 홈페이지와 불일치! ` +
          `조사 내용을 신뢰할 수 없습니다.`
      );
    }

    return {
      verified: result.isVerified,
      groundedness: result.groundedness,
      reason: 'checked',
    };
  } catch (error) {
    Logger.log(`❌ ${companyName} 역검증 오류: ${error}`);
    return {
      verified: false,
      reason: `error: ${error instanceof Error ? error.message : String(error)}`,
    };
  }
}
