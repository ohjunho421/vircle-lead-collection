import { GEMINI_API_KEY } from '../config/constants';
import { cleanAndValidateRevenue } from '../enrichment/enrichment-revenue';
import { cleanResult } from '../utils/utils';
import { URLFetch } from './url-fetch';

/**
 * 🔄 Gemini API 호출 with 자동 fallback (공통 헬퍼)
 * gemini-3-pro-preview 실패 시 gemini-3.5-flash-lite로 재시도
 */
export function callGeminiWithFallback(
  prompt: string,
  maxRetries = 3
): GoogleAppsScript.URL_Fetch.HTTPResponse | null {
  const models = ['gemini-3-pro-preview', 'gemini-3.5-flash-lite'];

  for (let modelIndex = 0; modelIndex < models.length; modelIndex++) {
    const model = models[modelIndex];
    const modelName = modelIndex === 0 ? '3-pro' : '2.5-pro [fallback]';
    const attempts = modelIndex === 0 ? maxRetries : 1;

    for (let retry = 0; retry < attempts; retry++) {
      try {
        const url = `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent?key=${GEMINI_API_KEY}`;
        const response = UrlFetchApp.fetch(url, {
          method: 'post',
          headers: { 'Content-Type': 'application/json' },
          payload: JSON.stringify({
            contents: [{ parts: [{ text: prompt }] }],
          }),
          muteHttpExceptions: true,
        });

        if (response.getResponseCode() === 200) {
          Logger.log(
            `✅ Gemini(${modelName}) 호출 성공 (시도 ${retry + 1}/${attempts})`
          );
          return response;
        } else if (response.getResponseCode() === 429) {
          Logger.log(`⚠️ Gemini(${modelName}) 할당량 초과 (429)`);
          break; // 다음 모델로
        } else {
          throw new Error(
            `${response.getResponseCode()}: ${response.getContentText()}`
          );
        }
      } catch (error) {
        Logger.log(
          `⚠️ Gemini(${modelName}) 시도 ${retry + 1}/${attempts} 실패: ${error}`
        );
        if (retry < attempts - 1) {
          Utilities.sleep(2000 * (retry + 1)); // 재시도 전 대기
        }
      }
    }

    // 마지막 모델이면 실패
    if (modelIndex === models.length - 1) {
      Logger.log(`❌ 모든 Gemini 모델 실패`);
      return null;
    }

    Logger.log(`→ 최후의 수단으로 fallback to ${models[modelIndex + 1]}`);
  }

  return null;
}

// TypeScript interfaces and types
interface CompanyInfo {
  ceo?: string;
  website?: string;
  businessNumber?: string;
  serviceType?: string;
  revenue?: string;
}

interface GeminiResponse {
  candidates?: Array<{
    content: {
      parts: Array<{
        text: string;
      }>;
    };
  }>;
}

/**
 * 🔧 개선된 Gemini 서비스 유형 검색 (폴백용)
 */
export function getServiceTypeFromGemini_Enhanced(
  companyName: string,
  websiteUrl: string,
  existingInfo: CompanyInfo = {}
): URLFetch {
  let contextInfo = '';
  if (websiteUrl) {
    contextInfo += ` 홈페이지: ${websiteUrl}.`;
  }
  if (existingInfo.ceo) {
    contextInfo += ` 대표이사: ${existingInfo.ceo}.`;
  }

  const prompt = `한국 회사 "${companyName}"에서 제공하는 주요 서비스나 제품의 구체적인 명칭을 찾아주세요.${contextInfo}

구체적인 서비스명을 찾아주세요:
- 회사명과 다른 실제 서비스명이 있으면 그것을 반환
- 회사명과 서비스명이 같으면 회사명 그대로 반환
- 일반적인 용어("플랫폼", "서비스" 등) 사용 금지
- 5단어 이내 한국어로만 답변
- 찾을 수 없으면 "정보 없음"

서비스명만 답변하고 다른 설명은 없이 답해주세요.`;

  return createGeminiUrlFetch('서비스 유형 ', prompt, result => {
    return result.includes('정보 없음') ? null : result;
  });
}

export function getServiceTypeFromGemini(
  companyName: string,
  websiteUrl: string,
  existingInfo: CompanyInfo = {}
): URLFetch {
  let contextInfo = '';
  if (websiteUrl) {
    contextInfo += ` 홈페이지: ${websiteUrl}.`;
  }
  if (existingInfo.ceo) {
    contextInfo += ` 대표이사: ${existingInfo.ceo}.`;
  }

  const prompt = `한국 회사 "${companyName}"에서 제공하는 주요 서비스나 제품의 실제 명칭을 찾아주세요.${contextInfo}

규칙:
1. 회사명 ≠ 서비스명인 경우: 실제 서비스명 반환 (예: 카카오 → 카카오톡)
2. 회사명 = 서비스명인 경우: 회사명 그대로 반환 (예: 배달의민족 → 배달의민족)
3. 5단어 이내, 한국어로만 답변
4. 찾을 수 없으면 "정보 없음"

서비스명만 답변하고 다른 설명은 없이 답해주세요.`;

  return createGeminiUrlFetch('서비스 유형 ', prompt, result => {
    return result;
  });
}

/**
 * 🆕 기존 정보를 활용한 향상된 Gemini 정보 검색
 */
export function getCompanyInfoFromGemini_Enhanced(
  companyName: string,
  infoType: string,
  existingInfo: CompanyInfo = {}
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

  let prompt = '';

  switch (infoType) {
    case '대표자명':
      prompt = `한국 회사 "${companyName}"의 현재 대표이사(CEO) 이름을 찾아주세요.${contextInfo} 이름만 반환하고 다른 설명은 없이 답해주세요. 찾을 수 없으면 "정보 없음"이라고 답해주세요.`;
      break;

    case '대표홈페이지':
      prompt = `한국 회사 "${companyName}"의 공식 홈페이지 URL을 찾아주세요.${contextInfo} URL만 반환하고 다른 설명은 없이 답해주세요. 예: https://example.com. 찾을 수 없으면 "정보 없음"이라고 답해주세요.`;
      break;

    case '매출액':
      prompt = `한국 회사 "${companyName}"의 최근 연간 매출액을 찾아주세요.${contextInfo} 숫자와 단위만 간단히 반환하세요. 예: 1조 2000억원, 5000억원, 300억원. 찾을 수 없으면 "정보 없음"이라고 답해주세요.`;
      break;

    default:
      Logger.log(`알 수 없는 정보 타입: ${infoType}`);
      throw new Error(`알 수 없는 정보 타입: ${infoType}`);
  }

  const tokensByType: Record<string, number> = {
    대표자명: 2048,
    대표홈페이지: 2048,
    매출액: 2048,
  };
  const maxTokens = tokensByType[infoType] || 2048;

  return createGeminiUrlFetch(
    `${infoType}`,
    prompt,
    result => {
      result = result.replace(/\n.*$/s, '');
      result = cleanResult(result);

      if (infoType === '대표홈페이지') {
        if (
          result &&
          !result.includes('정보 없음') &&
          !result.startsWith('http')
        ) {
          if (result.includes('.')) {
            result = 'https://' + result;
          } else {
            result = '정보 없음';
          }
        }
      } else if (infoType === '매출액') {
        if (!result.includes('정보 없음')) {
          result = result.replace(/^.*?(\d+[조억만천백십]?원?).*$/i, '$1');
          result = result.replace(/약\s?|추정\s?|대략\s?/g, '');
        }
      }
      return result;
    },
    maxTokens
  );
}

/**
 * 🆕 Gemini로 사업자등록번호 검색하는 새로운 함수 (Perplexity 실패 시 폴백용)
 */
export function getBusinessNumberFromGemini_Enhanced(
  companyName: string,
  existingInfo: CompanyInfo = {}
): URLFetch {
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

  const prompt = `한국 회사 "${companyName}"의 사업자등록번호를 찾아주세요.${contextInfo}

다음 중 하나의 방법으로 찾아주세요:
1. 공개된 사업자등록정보 데이터베이스 검색
2. 회사 공식 홈페이지 하단 사업자정보 확인
3. 공식 보도자료나 공시자료에서 확인

응답 규칙:
- 정확한 10자리 숫자만 반환 (예: 1234567890)
- 하이픈 제거 (139-87-00196 → 1398700196)
- 확실하지 않으면 "정보 없음"
- 다른 설명 없이 숫자만 답변

예시: 삼성전자 → 1248100998`;

  return createGeminiUrlFetch('사업자등록번호', prompt, result => {
    result = result.replace(/\n.*$/s, '');
    result = cleanResult(result);

    // 하이픈 제거하여 10자리 숫자로 변환
    result = result.replace(/-/g, '');

    // 10자리 숫자인지 검증
    if (result && /^\d{10}$/.test(result)) {
      Logger.log(`✅ Gemini에서 사업자번호 발견: ${result}`);
      return result;
    } else if (result.includes('정보 없음')) {
      Logger.log(`❌ Gemini에서 사업자번호 미발견: 정보 없음`);
      return null;
    } else {
      Logger.log(`❌ Gemini 사업자번호 형식 오류: ${result}`);
      return null;
    }
  });
}

/**
 * 🆕 간단한 Gemini 사업자번호 검색 함수 (동기 실행용)
 */
export function getBusinessNumberFromGeminiDirect(
  companyName: string,
  existingInfo: CompanyInfo = {}
): string | null {
  try {
    const urlFetch = getBusinessNumberFromGemini_Enhanced(
      companyName,
      existingInfo
    );

    // 직접 API 호출 실행
    const responses = urlFetch.requests.map(request =>
      UrlFetchApp.fetch(request.url, {
        method: request.method as GoogleAppsScript.URL_Fetch.HttpMethod,
        headers: request.headers,
        payload: request.payload,
        muteHttpExceptions: true,
      })
    );

    return urlFetch.handler(responses);
  } catch (error) {
    Logger.log(`❌ Gemini 직접 사업자번호 검색 오류: ${error}`);
    return null;
  }
}

/**
 * 🆕 Gemini로 매출액 검색하는 새로운 함수
 */
export function getRevenueFromGemini_Enhanced(
  companyName: string,
  existingInfo: CompanyInfo = {}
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

  const prompt = `한국 회사 "${companyName}"의 최근 공식 연간 매출액을 찾아주세요.${contextInfo}

다음 조건을 만족하는 매출액만 반환하세요:
- 공식 사업보고서나 IR 자료에서 확인된 정보
- 언론에서 공식 발표로 보도된 매출액
- 최근 2-3년 이내의 정보

응답 형식:
- 숫자 + 단위만 간단히 (예: 1조 5000억원, 800억원, 120억원)
- 추정, 예상, 대략 등의 표현이 있는 정보는 제외
- 확실하지 않으면 "정보 없음"

매출액만 답변하고 다른 설명은 없이 답해주세요.`;

  return createGeminiUrlFetch('매출액', prompt, result => {
    result = result.replace(/\n.*$/s, '');
    result = cleanResult(result);

    // 매출액 정제 및 검증
    return cleanAndValidateRevenue(result, companyName, 'Gemini');
  });
}

/**
 * 🔍 Google 검색 기반 매출액 검색 (Gemini with Google Search)
 */
export function getRevenueFromGoogleSearch_Gemini(
  companyName: string,
  existingInfo: CompanyInfo = {}
): URLFetch {
  let contextInfo = '';
  if (existingInfo.website) {
    contextInfo += ` 공식 홈페이지: ${existingInfo.website}.`;
  }

  const prompt = `Google에서 "${companyName} 매출"로 검색한 결과를 바탕으로 이 회사의 연간 매출액을 찾아주세요.${contextInfo}

**중요**: 검색 결과에 매출액 정보가 있다면 반드시 추출해주세요.

찾아야 할 정보:
- 뉴스 기사, 블로그, 보도자료 등에 언급된 매출액
- "약", "추정", "예상" 등의 표현이 있어도 괜찮습니다
- 최근 3-5년 이내 정보면 충분합니다
- 천원 단위(예: 13,674,690천원)도 허용

응답 형식:
- 매출액을 발견하면 숫자와 단위만 반환 (예: "136억원", "1조 2000억원", "50억원")
- 검색 결과에 매출액 정보가 전혀 없을 때만 "정보 없음" 반환
- "약 100억원", "추정 50억원" 같은 표현도 그대로 반환

매출액 정보를 최대한 적극적으로 찾아서 답변해주세요.`;

  return createGeminiUrlFetchWithGrounding(
    '매출액(구글검색)',
    prompt,
    (result: string) => {
      result = result.replace(/\n.*$/s, '');
      result = cleanResult(result);
      return cleanAndValidateRevenue(result, companyName, 'Google검색');
    }
  );
}

function createGeminiRequest(
  prompt: string,
  maxOutputTokens = 2048,
  model = 'gemini-3-pro-preview'
): GoogleAppsScript.URL_Fetch.URLFetchRequest {
  const url = `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent?key=${GEMINI_API_KEY}`;
  const requestBody = {
    contents: [
      {
        parts: [
          {
            text: prompt,
          },
        ],
      },
    ],
    generationConfig: {
      temperature: 0.1,
      maxOutputTokens: maxOutputTokens,
    },
  };

  return {
    url: url,
    method: 'post',
    headers: {
      'Content-Type': 'application/json',
    },
    payload: JSON.stringify(requestBody),
    muteHttpExceptions: true,
  };
}

function createGeminiRequestWithGrounding(
  prompt: string,
  maxOutputTokens = 2048,
  model = 'gemini-3-pro-preview'
): GoogleAppsScript.URL_Fetch.URLFetchRequest {
  const url = `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent?key=${GEMINI_API_KEY}`;
  const requestBody = {
    contents: [
      {
        parts: [
          {
            text: prompt,
          },
        ],
      },
    ],
    tools: [
      {
        googleSearch: {},
      },
    ],
    generationConfig: {
      temperature: 0.1,
      maxOutputTokens: maxOutputTokens,
    },
  };

  return {
    url: url,
    method: 'post',
    headers: {
      'Content-Type': 'application/json',
    },
    payload: JSON.stringify(requestBody),
    muteHttpExceptions: true,
  };
}

function createGeminiUrlFetch(
  requestName: string,
  prompt: string,
  handler: (result: string) => string | null,
  maxTokens = 100
): URLFetch {
  return {
    requests: [
      createGeminiRequest(prompt, maxTokens, 'gemini-3-pro-preview'),
      createGeminiRequest(prompt, maxTokens, 'gemini-3.5-flash-lite'),
    ],
    handler: responses => {
      const response = responses[0];
      const responseCode = response.getResponseCode();

      // 첫 번째 모델(gemini-3-pro-preview) 성공
      if (responseCode === 200) {
        const jsonResponse: GeminiResponse = JSON.parse(
          response.getContentText()
        );
        if (jsonResponse.candidates && jsonResponse.candidates.length > 0) {
          let result: string | null =
            jsonResponse.candidates[0].content.parts[0].text.trim();
          result = cleanResult(result);
          const newResult = handler(result);
          Logger.log(
            `${requestName} GEMINI(3-pro) 검색 결과 "${result}" -> "${newResult}"`
          );
          return result !== null && result.includes('정보 없음')
            ? null
            : result;
        }
      }

      // 첫 번째 모델 실패 시 (429, 타임아웃 등) 최후의 수단으로 두 번째 모델 시도
      Logger.log(
        `${requestName} GEMINI(3-pro) 최종 실패: ${responseCode} - 최후의 fallback to 2.5-pro`
      );

      const fallbackResponse = responses[1];
      if (fallbackResponse.getResponseCode() === 200) {
        const jsonResponse: GeminiResponse = JSON.parse(
          fallbackResponse.getContentText()
        );
        if (jsonResponse.candidates && jsonResponse.candidates.length > 0) {
          let result: string | null =
            jsonResponse.candidates[0].content.parts[0].text.trim();
          result = cleanResult(result);
          const newResult = handler(result);
          Logger.log(
            `${requestName} GEMINI(2.5-pro) fallback 성공 "${result}" -> "${newResult}"`
          );
          return result !== null && result.includes('정보 없음')
            ? null
            : result;
        }
      } else {
        Logger.log(
          `${requestName} GEMINI(2.5-pro) fallback도 실패: ${fallbackResponse.getResponseCode()} - ${fallbackResponse.getContentText()}`
        );
      }

      return null;
    },
  };
}

function createGeminiUrlFetchWithGrounding(
  requestName: string,
  prompt: string,
  handler: (result: string) => string | null
): URLFetch {
  return {
    requests: [
      createGeminiRequestWithGrounding(prompt, 2048, 'gemini-3-pro-preview'),
      createGeminiRequestWithGrounding(prompt, 2048, 'gemini-3.5-flash-lite'),
    ],
    handler: responses => {
      const response = responses[0];
      const responseCode = response.getResponseCode();

      // 첫 번째 모델(gemini-3-pro-preview) 성공
      if (responseCode === 200) {
        const jsonResponse: GeminiResponse = JSON.parse(
          response.getContentText()
        );
        if (jsonResponse.candidates && jsonResponse.candidates.length > 0) {
          let result: string | null =
            jsonResponse.candidates[0].content.parts[0].text.trim();
          result = cleanResult(result);
          const newResult = handler(result);
          Logger.log(
            `${requestName} GEMINI(3-pro)+구글검색 결과 "${result}" -> "${newResult}"`
          );
          return newResult;
        }
      }

      // 첫 번째 모델 실패 시 최후의 수단으로 두 번째 모델 시도
      Logger.log(
        `${requestName} GEMINI(3-pro)+구글검색 최종 실패: ${responseCode} - 최후의 fallback to 2.5-pro`
      );

      const fallbackResponse = responses[1];
      if (fallbackResponse.getResponseCode() === 200) {
        const jsonResponse: GeminiResponse = JSON.parse(
          fallbackResponse.getContentText()
        );
        if (jsonResponse.candidates && jsonResponse.candidates.length > 0) {
          let result: string | null =
            jsonResponse.candidates[0].content.parts[0].text.trim();
          result = cleanResult(result);
          const newResult = handler(result);
          Logger.log(
            `${requestName} GEMINI(2.5-pro)+구글검색 fallback 성공 "${result}" -> "${newResult}"`
          );
          return newResult;
        }
      } else {
        Logger.log(
          `${requestName} GEMINI(2.5-pro)+구글검색 fallback도 실패: ${fallbackResponse.getResponseCode()} - ${fallbackResponse.getContentText()}`
        );
      }

      return null;
    },
  };
}
