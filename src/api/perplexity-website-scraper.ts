import { PPLX_API_KEY, GEMINI_API_KEY } from '../config/constants';
import { verifyBusinessNumberWithMultipleSources } from './bizno-verification';

/**
 * 🔄 Gemini API 호출 with fallback (공통 헬퍼)
 */
function callGeminiWithFallback(
  prompt: string,
  maxOutputTokens = 2048
): GoogleAppsScript.URL_Fetch.HTTPResponse | null {
  const models = ['gemini-3-pro-preview', 'gemini-3.5-flash-lite'];

  for (let modelIndex = 0; modelIndex < models.length; modelIndex++) {
    const model = models[modelIndex];
    const attempts = modelIndex === 0 ? 3 : 1;

    for (let retry = 0; retry < attempts; retry++) {
      try {
        const response = UrlFetchApp.fetch(
          `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent?key=${GEMINI_API_KEY}`,
          {
            method: 'post',
            contentType: 'application/json',
            payload: JSON.stringify({
              contents: [{ parts: [{ text: prompt }] }],
              generationConfig: {
                temperature: 0.1,
                maxOutputTokens: maxOutputTokens,
              },
            }),
            muteHttpExceptions: true,
          }
        );

        if (response.getResponseCode() === 200) {
          return response;
        } else if (response.getResponseCode() === 429) {
          Logger.log(`⚠️ Gemini(${model}) 할당량 초과 - fallback`);
          break;
        }
      } catch (retryError) {
        if (retry < attempts - 1) {
          Utilities.sleep(2000);
          continue;
        }
      }
    }
  }

  Logger.log(`❌ 모든 Gemini 모델 실패`);
  return null;
}

/**
 * JavaScript 리다이렉트 URL 감지
 */
function detectJavaScriptRedirect(
  htmlContent: string,
  baseUrl: string
): string | null {
  const patterns = [
    /window\.location(?:\.href)?\s*=\s*["']([^"']+)["']/i,
    /location\.href\s*=\s*["']([^"']+)["']/i,
    /location\.replace\s*\(\s*["']([^"']+)["']\s*\)/i,
    /<meta[^>]*http-equiv\s*=\s*["']refresh["'][^>]*content\s*=\s*["'][^"']*url\s*=\s*([^"'>\s]+)/i,
  ];

  for (const pattern of patterns) {
    const match = htmlContent.match(pattern);
    if (match && match[1]) {
      const redirectPath = match[1];
      if (redirectPath.startsWith('/')) {
        try {
          const urlObj = new URL(baseUrl);
          return `${urlObj.protocol}//${urlObj.host}${redirectPath}`;
        } catch {
          return null;
        }
      } else if (redirectPath.startsWith('http')) {
        return redirectPath;
      }
    }
  }
  return null;
}

/**
 * 정규식 + AI 하이브리드 방식으로 회사 홈페이지 전체에서 사업자등록번호를 추출
 */
export function getBusinessNumberFromWebsiteFooter(
  companyName: string,
  websiteUrl: string
): string | null {
  try {
    Logger.log(
      `🔍 하이브리드 홈페이지 사업자번호 검색 시작: ${companyName} - ${websiteUrl}`
    );

    // 1. 홈페이지 HTML 가져오기
    const response = UrlFetchApp.fetch(websiteUrl, {
      method: 'get',
      headers: {
        'User-Agent':
          'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/91.0.4472.124 Safari/537.36',
      },
      muteHttpExceptions: true,
    });

    if (response.getResponseCode() !== 200) {
      Logger.log(`❌ 홈페이지 접속 실패: ${response.getResponseCode()}`);
      return null;
    }

    let htmlContent = response.getContentText();
    Logger.log(`🌐 HTML 가져오기 성공 - 길이: ${htmlContent.length}자`);

    // 🆕 JavaScript 리다이렉트 감지 및 따라가기
    if (htmlContent.length < 1000) {
      const redirectUrl = detectJavaScriptRedirect(htmlContent, websiteUrl);
      if (redirectUrl) {
        Logger.log(`🔄 JavaScript 리다이렉트 감지: ${redirectUrl}`);
        try {
          const redirectResponse = UrlFetchApp.fetch(redirectUrl, {
            method: 'get',
            headers: {
              'User-Agent':
                'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36',
            },
            muteHttpExceptions: true,
          });
          if (redirectResponse.getResponseCode() === 200) {
            htmlContent = redirectResponse.getContentText();
            Logger.log(
              `✅ 리다이렉트 페이지 가져오기 성공 - 길이: ${htmlContent.length}자`
            );
          }
        } catch (e) {
          Logger.log(`⚠️ 리다이렉트 페이지 접근 실패`);
        }
      }
    }

    // HTML에 사업자번호 관련 텍스트가 있는지 미리 확인
    const hasBusinessText =
      htmlContent.includes('사업자번호') ||
      htmlContent.includes('사업자등록번호');
    Logger.log(`🔍 가져온 HTML에 사업자번호 키워드 포함: ${hasBusinessText}`);

    if (hasBusinessText) {
      const businessIndex = htmlContent.indexOf('사업자번호');
      if (businessIndex >= 0) {
        const contextStart = Math.max(0, businessIndex - 50);
        const contextEnd = Math.min(htmlContent.length, businessIndex + 100);
        const context = htmlContent.substring(contextStart, contextEnd);
        Logger.log(
          `🎯 HTML 내 사업자번호 키워드 위치: ${context.replace(/\s+/g, ' ')}`
        );
      }
    }

    // 2. 전체 HTML 분석 준비 (푸터 제한 제거)

    // 3. 🤖 Gemini가 전체 HTML을 정밀 분석하여 사업자번호 & 호스팅 발견
    const geminiFullResult = analyzeFullHtmlWithGemini(
      companyName,
      htmlContent
    );
    if (geminiFullResult.businessNumber) {
      Logger.log(
        `🎯 Gemini 전체 HTML 분석으로 사업자번호 발견: ${geminiFullResult.businessNumber}`
      );
      Logger.log(
        `🌐 호스팅 정보: ${geminiFullResult.hostingInfo || '감지 안됨'}`
      );

      // 🆕 홈페이지 HTML에서 추출한 결과는 역검증 불필요
      Logger.log(
        `✅ 홈페이지 HTML에서 사업자번호 발견: ${geminiFullResult.businessNumber}`
      );
      return geminiFullResult.businessNumber; // 역검증 없이 바로 반환
    }

    // 4. Gemini HTML 분석 실패 → OCR 폴백 시도 (복사 방지/JS 렌더링 사이트 대응)
    Logger.log(
      `ℹ️ Gemini 전체 HTML 분석 실패 - OCR 폴백 시도 (복사 방지 사이트 가능성)`
    );
    Logger.log(
      `🌐 호스팅 정보: ${geminiFullResult.hostingInfo || '감지 안됨'}`
    );

    const ocrResult = extractBusinessNumberByOcr(companyName, websiteUrl);
    if (ocrResult) {
      Logger.log(`✅ OCR 폴백으로 사업자번호 발견: ${ocrResult}`);
      return ocrResult;
    }

    Logger.log(`ℹ️ OCR 폴백 실패 - Perplexity 검색으로 전환`);
    return null;
  } catch (error) {
    Logger.log(
      `❌ 하이브리드 홈페이지 검색 오류: ${error instanceof Error ? error.message : String(error)}`
    );
    return null;
  }
}

/**
 * 🆕 Gemini로 홈페이지 구조를 분석하여 사업자번호가 있을 만한 영역 탐지
 */
function analyzeWebsiteStructureWithGemini(
  companyName: string,
  htmlContent: string
): string | null {
  try {
    Logger.log(`🧠 Gemini로 홈페이지 구조 분석 시작: ${companyName}`);

    // HTML을 축약하여 Gemini에게 전달 (토큰 제한 고려)
    // 전체 HTML을 균등하게 분석하기 위해 15KB로 제한
    const cleanedHtml = htmlContent
      .replace(/<script[\s\S]*?<\/script>/gi, '')
      .replace(/<style[\s\S]*?<\/style>/gi, '')
      .replace(/<!--[\s\S]*?-->/g, '')
      .slice(0, 15000); // 전체 HTML의 첫 15KB 사용

    const prompt = `"${companyName}" 회사 홈페이지의 HTML 전체를 분석하여 사업자등록번호를 찾아주세요.

HTML 내용:
${cleanedHtml}

다음을 분석해주세요:
1. 헤더, 본문, 푸터, 회사소개, 법적고지, 개인정보처리방침 등 HTML 전체 모든 영역
2. 숨겨진 요소나 JavaScript로 동적 로드되는 영역
3. 사업자등록번호가 실제로 포함된 텍스트 영역

**사업자등록번호 키워드 (다양한 형태로 표시될 수 있음):**
- 한국어: 사업자등록번호, 사업자번호, 사업등록번호, 법인번호, 등록번호, 회사번호
- 영어: Business Registration Number, Business Reg No, Business License Number, Company Registration No, Corp No
- 축약형: Biz No, Reg No, BizNo, RegNo, Corp No
- JSON/JS: bizNo, businessNo, regNo, corpNo, registrationNo

사업자등록번호(10자리 숫자 또는 123-45-67890 형태)가 발견되면 해당 번호만 반환하세요.
발견되지 않으면 사업자번호가 있을 가능성이 높은 HTML 영역의 텍스트를 반환하세요.
확실하지 않으면 "분석 불가"라고 답해주세요.`;

    // Fallback 로직 적용
    const models = ['gemini-3-pro-preview', 'gemini-3.5-flash-lite'];
    let response: GoogleAppsScript.URL_Fetch.HTTPResponse | null = null;

    for (let modelIndex = 0; modelIndex < models.length; modelIndex++) {
      const model = models[modelIndex];
      const attempts = modelIndex === 0 ? 3 : 1;

      for (let retry = 0; retry < attempts; retry++) {
        try {
          response = UrlFetchApp.fetch(
            `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent?key=${GEMINI_API_KEY}`,
            {
              method: 'post',
              contentType: 'application/json',
              payload: JSON.stringify({
                contents: [{ parts: [{ text: prompt }] }],
                generationConfig: {
                  temperature: 0.1,
                  maxOutputTokens: 2048,
                },
              }),
              muteHttpExceptions: true,
            }
          );

          if (response.getResponseCode() === 200) {
            break;
          } else if (response.getResponseCode() === 429) {
            Logger.log(`⚠️ Gemini(${model}) 할당량 초과 - fallback`);
            break;
          }
        } catch (retryError) {
          if (retry < attempts - 1) {
            Utilities.sleep(2000);
            continue;
          }
        }
      }

      if (response && response.getResponseCode() === 200) {
        break;
      }
    }

    if (!response || response.getResponseCode() !== 200) {
      Logger.log(`❌ 모든 Gemini 모델 실패`);
      return null;
    }

    const data = JSON.parse(response.getContentText());
    const result = data.candidates?.[0]?.content?.parts?.[0]?.text?.trim();

    if (!result || result.includes('분석 불가')) {
      Logger.log(`❌ Gemini 구조 분석 실패: ${result}`);
      return null;
    }

    Logger.log(`✅ Gemini 구조 분석 완료: ${result.slice(0, 200)}...`);
    return result;
  } catch (error) {
    Logger.log(
      `❌ Gemini 구조 분석 오류: ${error instanceof Error ? error.message : String(error)}`
    );
    return null;
  }
}

/**
 * 🆕 Gemini 분석 결과와 정규식 결과를 결합하여 최적의 사업자번호 선택
 */
function combineGeminiAndRegexResults(
  companyName: string,
  geminiAnalysis: string | null,
  regexCandidates: string[],
  textContent: string
): string | null {
  Logger.log(
    `🔄 결과 결합 분석: Gemini=${!!geminiAnalysis}, 정규식=${regexCandidates.length}개`
  );

  // 1. Gemini가 직접 사업자번호를 찾은 경우
  if (geminiAnalysis) {
    const geminiNumber = geminiAnalysis.replace(/[^0-9]/g, '');
    if (geminiNumber.length === 10) {
      Logger.log(`✅ Gemini가 직접 사업자번호 발견: ${geminiNumber}`);
      return geminiNumber;
    }
  }

  // 2. 정규식 후보가 있는 경우
  if (regexCandidates.length > 0) {
    Logger.log(
      `📋 정규식으로 ${regexCandidates.length}개 후보 발견: ${regexCandidates.join(', ')}`
    );

    // 후보가 1개면 바로 반환
    if (regexCandidates.length === 1) {
      const candidate = regexCandidates[0];
      Logger.log(`✅ 정규식 단일 후보로 사업자번호 확정: ${candidate}`);
      return candidate;
    }

    // 후보가 여러개면 Gemini로 최적 선택
    const bestCandidate = selectBestBusinessNumberWithGemini(
      companyName,
      regexCandidates,
      geminiAnalysis || textContent
    );
    if (bestCandidate) {
      Logger.log(`✅ Gemini 검증으로 최적 사업자번호 선택: ${bestCandidate}`);
      return bestCandidate;
    }
  }

  // 3. Gemini가 특정 영역을 제시한 경우, 해당 영역에서 재검색
  if (geminiAnalysis && !geminiAnalysis.includes('분석 불가')) {
    Logger.log(`🔍 Gemini 제시 영역에서 재검색 시도`);
    const areaRegexCandidates = extractBusinessNumberCandidates(geminiAnalysis);
    if (areaRegexCandidates.length > 0) {
      Logger.log(
        `✅ Gemini 제시 영역에서 사업자번호 발견: ${areaRegexCandidates[0]}`
      );
      return areaRegexCandidates[0];
    }
  }

  Logger.log(`❌ 결합 분석 실패 - 사업자번호 미발견`);
  return null;
}

/**
 * 🆕 Gemini를 사용하여 여러 후보 중 최적의 사업자번호 선택
 */
function selectBestBusinessNumberWithGemini(
  companyName: string,
  candidates: string[],
  contextText: string
): string | null {
  try {
    const prompt = `"${companyName}" 회사의 홈페이지에서 다음 사업자번호 후보들을 발견했습니다:
${candidates.map((c, i) => `${i + 1}. ${c}`).join('\n')}

컨텍스트:
${contextText.slice(0, 3000)}

이 중에서 "${companyName}" 회사의 올바른 사업자등록번호는 무엇입니까? 
정확한 10자리 숫자만 반환하세요. 확실하지 않으면 "확실하지 않음"이라고 답해주세요.`;

    const response = callGeminiWithFallback(prompt, 512);

    if (!response || response.getResponseCode() !== 200) {
      Logger.log(`❌ Gemini 후보 선택 실패`);
      return null;
    }

    const data = JSON.parse(response.getContentText());
    const result = data.candidates?.[0]?.content?.parts?.[0]?.text?.trim();

    if (!result || result.includes('확실하지 않음')) {
      Logger.log(`❌ Gemini 후보 선택 실패: ${result}`);
      return null;
    }

    const selectedNumber = result.replace(/[^0-9]/g, '');
    if (selectedNumber.length === 10 && candidates.includes(selectedNumber)) {
      Logger.log(`✅ Gemini 후보 선택 성공: ${selectedNumber}`);
      return selectedNumber;
    }

    Logger.log(`❌ Gemini 선택 결과 검증 실패: ${selectedNumber}`);
    return null;
  } catch (error) {
    Logger.log(
      `❌ Gemini 후보 선택 오류: ${error instanceof Error ? error.message : String(error)}`
    );
    return null;
  }
}

/**
 * HTML을 순수 텍스트로 변환
 */
function convertHTMLToText(html: string): string {
  // HTML 태그 제거
  let text = html.replace(/<script[^>]*>[\s\S]*?<\/script>/gi, ''); // 스크립트 제거
  text = text.replace(/<style[^>]*>[\s\S]*?<\/style>/gi, ''); // 스타일 제거
  text = text.replace(/<[^>]+>/g, ' '); // 모든 HTML 태그 제거

  // HTML 엔티티 디코딩
  text = text.replace(/&nbsp;/g, ' ');
  text = text.replace(/&amp;/g, '&');
  text = text.replace(/&lt;/g, '<');
  text = text.replace(/&gt;/g, '>');
  text = text.replace(/&quot;/g, '"');
  text = text.replace(/&#39;/g, "'");

  // 공백 정리
  text = text.replace(/\s+/g, ' '); // 연속 공백을 하나로
  text = text.replace(/\n\s*\n/g, '\n'); // 연속 줄바꿈 정리

  return text.trim();
}

/**
 * 정규식으로 텍스트에서 사업자번호 후보들을 추출
 */
function extractBusinessNumberCandidates(text: string): string[] {
  const candidates = new Set<string>();

  // 패턴 1: 하이픈 포함 형태 (123-45-67890)
  const hyphenPattern = /\b\d{3}-\d{2}-\d{5}\b/g;
  const hyphenMatches = text.match(hyphenPattern);
  if (hyphenMatches) {
    hyphenMatches.forEach(match => {
      const cleaned = match.replace(/-/g, '');
      candidates.add(cleaned);
    });
  }

  // 패턴 2: 연속된 10자리 숫자 (사업자번호 키워드 근처)
  const businessKeywords = [
    // 한국어 키워드들
    '사업자등록번호',
    '사업자번호',
    '사업등록번호',
    '사업자등록',
    '등록번호',
    '사업등록',
    '사업자',
    '등록',
    '법인번호',
    '회사번호',
    '기업번호',
    '상호번호',
    '세무번호',

    // 영어 키워드들
    'business registration number',
    'business registration no',
    'business reg number',
    'business reg no',
    'business number',
    'business no',
    'business licence number',
    'business license number',
    'business licence no',
    'business license no',
    'company registration number',
    'company registration no',
    'company reg number',
    'company reg no',
    'company number',
    'company no',
    'corporate number',
    'corporate no',
    'registration number',
    'registration no',
    'reg number',
    'reg no',
    'license number',
    'license no',
    'licence number',
    'licence no',

    // 축약형
    'biz reg no',
    'biz reg number',
    'biz no',
    'biz number',
    'bizno',
    'businessno',
    'regno',
    'regno',
    'corp no',
    'corp number',
    'corpno',

    // 기타 변형
    'business',
    'registration',
    'license',
    'licence',
    'company',
    'corp',
    'reg',
  ];
  businessKeywords.forEach(keyword => {
    // 연속 10자리 숫자 패턴
    const keywordRegex = new RegExp(`${keyword}[\\s\\S]{0,50}?(\\d{10})`, 'gi');
    const keywordMatches = text.match(keywordRegex);
    if (keywordMatches) {
      keywordMatches.forEach(match => {
        const numberMatch = match.match(/\d{10}/);
        if (numberMatch) {
          candidates.add(numberMatch[0]);
        }
      });
    }

    // 하이픈 포함 패턴 (XXX-XX-XXXXX)
    const hyphenKeywordRegex = new RegExp(
      `${keyword}[\\s\\S]{0,50}?(\\d{3}-\\d{2}-\\d{5})`,
      'gi'
    );
    const hyphenKeywordMatches = text.match(hyphenKeywordRegex);
    if (hyphenKeywordMatches) {
      hyphenKeywordMatches.forEach(match => {
        const numberMatch = match.match(/\d{3}-\d{2}-\d{5}/);
        if (numberMatch) {
          const cleaned = numberMatch[0].replace(/-/g, '');
          candidates.add(cleaned);
        }
      });
    }
  });

  // 패턴 3: 일반적인 10자리 숫자 (너무 많을 수 있으므로 제한적으로)
  const tenDigitPattern = /\b\d{10}\b/g;
  const tenDigitMatches = text.match(tenDigitPattern);
  if (tenDigitMatches && tenDigitMatches.length <= 5) {
    // 5개 이하일 때만
    tenDigitMatches.forEach(match => candidates.add(match));
  }

  return Array.from(candidates);
}

/**
 * AI를 사용하여 여러 후보 중 최적의 사업자번호 선택
 */
function selectBestBusinessNumberWithAI(
  companyName: string,
  textContent: string,
  candidates: string[]
): string | null {
  const systemPrompt =
    '당신은 한국 사업자등록번호 전문가입니다. 주어진 후보들 중 올바른 사업자등록번호를 선택해주세요.';
  const userPrompt = `"${companyName}" 회사의 홈페이지 텍스트에서 다음 사업자번호 후보들을 발견했습니다:
${candidates.map((c, i) => `${i + 1}. ${c}`).join('\n')}

텍스트 일부:
${textContent.slice(0, 2000)}

이 중에서 "${companyName}" 회사의 올바른 사업자등록번호는 무엇입니까? 
정확한 10자리 숫자만 반환하세요. 확실하지 않으면 "정보 없음"이라고 답해주세요.`;

  return callPerplexityAPI(systemPrompt, userPrompt, 'AI 후보 선택');
}

/**
 * AI를 사용하여 텍스트에서 사업자번호 전체 검색
 */
function extractBusinessNumberWithAI(
  companyName: string,
  textContent: string
): string | null {
  const systemPrompt =
    '당신은 웹사이트의 텍스트에서 한국 사업자등록번호를 정확히 찾아내는 전문가입니다. 사업자등록번호는 10자리 숫자이며, 다양한 키워드로 표기될 수 있습니다 (사업자등록번호, Business Registration Number, Biz No, Corp No 등).';
  const userPrompt = `다음은 "${companyName}" 회사 홈페이지의 텍스트입니다. 이 텍스트에서 사업자등록번호를 찾아주세요.

텍스트:
${textContent.slice(0, 4000)}

**사업자등록번호 키워드 (다양한 형태):**
- 한국어: 사업자등록번호, 사업자번호, 법인번호, 등록번호 등
- 영어: Business Registration Number, Business License Number, Company Registration No 등  
- 축약형: Biz No, Reg No, Corp No, BizNo, RegNo 등

사업자등록번호는 10자리 숫자입니다. 정확한 10자리 숫자만 반환하세요. 예: 1234567890. 찾을 수 없거나 확실하지 않으면 "정보 없음"이라고 답해주세요.`;

  return callPerplexityAPI(systemPrompt, userPrompt, 'AI 전체 검색');
}

/**
 * 🆕 즉시 역검증으로 조기 종료 판단
 */
function verifyBusinessNumberImmediately(
  businessNumber: string,
  companyName: string
): boolean {
  try {
    Logger.log(`⚡ 즉시 역검증 시도: ${businessNumber} (${companyName})`);

    // 빠른 검증을 위해 짧은 타임아웃으로 시도
    const isValid = verifyBusinessNumberWithMultipleSources(
      businessNumber,
      companyName
    );

    return isValid;
  } catch (error) {
    Logger.log(
      `⚠️ 즉시 역검증 오류: ${error instanceof Error ? error.message : String(error)}`
    );
    // 역검증 실패 시에도 후보로는 유지 (false 반환)
    return false;
  }
}

/**
 * 🆕 향상된 HTML 하단부 전체 분석 - Gemini AI + 패턴 매칭 결합
 */
function extractFromEnhancedBottomSection(
  companyName: string,
  htmlContent: string
): { businessNumber: string | null; hostingInfo: string | null } {
  try {
    Logger.log(`🔍 향상된 HTML 하단부 분석 시작: ${companyName}`);

    // 1. 🆕 전체 HTML 분석 - 토글 숨겨진 영역까지 모두 포함
    // 제한 없이 전체 HTML을 Gemini가 분석하도록 함
    const fullHtmlContent = htmlContent; // 전체 HTML 사용

    // 2. 🤖 Gemini가 전체 HTML을 분석하여 사업자번호 & 호스팅 동시 발견
    const geminiResult = analyzeFullHtmlWithGemini(
      companyName,
      fullHtmlContent
    );

    if (geminiResult.businessNumber) {
      Logger.log(
        `🤖 Gemini가 전체 HTML에서 사업자번호 발견: ${geminiResult.businessNumber}`
      );
      return {
        businessNumber: geminiResult.businessNumber,
        hostingInfo: geminiResult.hostingInfo,
      };
    }

    // 3. Gemini 실패 시 기존 방식 사용 (백업)
    const bodyEndIndex = fullHtmlContent.lastIndexOf('</body>');
    const fallbackSection =
      bodyEndIndex > 0
        ? fullHtmlContent.substring(bodyEndIndex - 15000, bodyEndIndex + 7)
        : fullHtmlContent.slice(-15000);

    const hostingInfo = extractHostingInfo(fallbackSection);
    const scriptContents = extractScriptContents(fallbackSection);
    const hiddenElements = extractHiddenElements(fallbackSection);

    const allText = [
      fallbackSection.replace(/<script[\s\S]*?<\/script>/gi, ''),
      scriptContents,
      hiddenElements,
    ].join(' ');

    const businessNumber = extractBusinessNumberWithEnhancedPatterns(allText);

    // 6. 결과 로깅
    Logger.log(
      `📊 분석 결과 - 사업자번호: ${businessNumber || '없음'}, 호스팅: ${hostingInfo || '알 수 없음'}`
    );

    return {
      businessNumber,
      hostingInfo,
    };
  } catch (error) {
    Logger.log(
      `❌ 향상된 분석 오류: ${error instanceof Error ? error.message : String(error)}`
    );
    return { businessNumber: null, hostingInfo: null };
  }
}

/**
 * 호스팅 정보 추출 (CDN, 스크립트 src 도메인 분석)
 */
function extractHostingInfo(htmlContent: string): string | null {
  const hostingPatterns = [
    // Vercel - 더 포괄적인 패턴들
    {
      pattern: /vercel\.app|vercel\.com|_next\/static|vercel-dns\.com/i,
      service: 'Vercel',
    },

    // Netlify - Edge Functions 및 2024 새 패턴들
    {
      pattern: /netlify\.app|netlify\.com|netlify\.edge|\.netlify\//i,
      service: 'Netlify',
    },

    // AWS - CloudFront, S3, App Engine 확장 패턴들
    {
      pattern:
        /amazonaws\.com|cloudfront\.net|s3\.amazonaws|\.s3\.|appspot\.com|Key-Pair-Id|AWSAccessKeyId/i,
      service: 'AWS',
    },

    // Firebase/GCP - 2024 업데이트된 패턴들
    {
      pattern:
        /firebase\.com|firebaseapp\.com|web\.app|firebasestorage\.app|googleapis\.com|appspot\.com|gcp-sa-firebase/i,
      service: 'Firebase/GCP',
    },

    // GitHub Pages - Jekyll 및 2024 패턴들
    {
      pattern: /github\.io|githubusercontent|\.nojekyll|_config\.yml|jekyll/i,
      service: 'GitHub Pages',
    },

    // Cloudflare - Workers, Pages 및 2024 확장 패턴들
    {
      pattern:
        /cloudflare\.com|cdnjs\.cloudflare|pages\.dev|workers\.dev|cf_clearance|\/cdn-cgi\/challenge-platform/i,
      service: 'Cloudflare',
    },

    // 한국 호스팅 업체들 - 더 구체적 패턴들
    {
      pattern:
        /cafe24\.com|cafe24api\.com|echosting\.cafe24|CAFE24|window\.CAFE24/i,
      service: 'Cafe24',
    },
    { pattern: /gabia\.com|gabia\.co\.kr/i, service: 'Gabia' },
    {
      pattern: /godo\.co\.kr|godomall\.com|nhn\.com|nhn commerce/i,
      service: 'Godo Mall',
    },
    { pattern: /imweb\.me|imweb\.co\.kr/i, service: 'Imweb' },
    { pattern: /sixshop\.com/i, service: 'SixShop' },
    { pattern: /wisa\.co\.kr/i, service: 'WISA' },

    // WordPress 감지 패턴들
    {
      pattern:
        /wp-content\/themes|wp-content\/plugins|wp-admin|wordpress|wp-includes/i,
      service: 'WordPress',
    },
    {
      pattern: /<meta name=["']generator["'] content=["']WordPress[^"']*["']/i,
      service: 'WordPress',
    },

    // AWS EC2 자체구축 감지 패턴들
    {
      pattern:
        /Amazon Linux|X-Forwarded-Proto|X-Forwarded-For|Server: Apache.*Amazon|nginx.*ec2/i,
      service: 'AWS EC2',
    },

    // 자체구축/서버 감지 패턴들
    {
      pattern:
        /Server: Apache|Server: nginx|Server: IIS|X-Powered-By: PHP|X-Server/i,
      service: '자체구축',
    },
    {
      pattern: /cPanel|WHM|Plesk|DirectAdmin/i,
      service: '자체구축 (호스팅 패널)',
    },

    // CDN 및 기타 서비스들
    {
      pattern: /jsdelivr\.net|unpkg\.com|cdnjs\.com|bootstrap\.min/i,
      service: 'CDN (JSDelivr/Unpkg)',
    },
    { pattern: /heroku\.com|herokuapp\.com/i, service: 'Heroku' },
    {
      pattern: /azure\.com|azurewebsites\.net|azure-|windows\.net/i,
      service: 'Microsoft Azure',
    },
    { pattern: /digitalocean\.com|droplets/i, service: 'DigitalOcean' },
  ];

  for (const { pattern, service } of hostingPatterns) {
    if (pattern.test(htmlContent)) {
      Logger.log(`🌐 호스팅 감지: ${service}`);
      return service;
    }
  }

  return null;
}

/**
 * 스크립트 태그 내용 추출 (src 속성과 내부 코드)
 */
function extractScriptContents(htmlContent: string): string {
  const scripts: string[] = [];

  // script src 속성 추출
  const srcMatches = htmlContent.match(
    /<script[^>]*src=["']([^"']+)["'][^>]*>/gi
  );
  if (srcMatches) {
    srcMatches.forEach(match => {
      const srcMatch = match.match(/src=["']([^"']+)["']/i);
      if (srcMatch) scripts.push(srcMatch[1]);
    });
  }

  // script 내부 텍스트 추출 (analytics, tracking 코드 등)
  const inlineMatches = htmlContent.match(
    /<script[^>]*>([\s\S]*?)<\/script>/gi
  );
  if (inlineMatches) {
    inlineMatches.forEach(match => {
      const content = match.replace(/<script[^>]*>|<\/script>/gi, '').trim();
      if (content) scripts.push(content);
    });
  }

  return scripts.join(' ');
}

/**
 * 숨겨진 요소들 추출 (hidden div, meta, link 등)
 */
function extractHiddenElements(htmlContent: string): string {
  const elements: string[] = [];

  // hidden, collapse, invisible 클래스
  const hiddenDivs = htmlContent.match(
    /<div[^>]*(?:class[^>]*(?:hidden|collapse|invisible|d-none)|style[^>]*(?:display\s*:\s*none|visibility\s*:\s*hidden))[^>]*>[\s\S]*?<\/div>/gi
  );
  if (hiddenDivs) {
    hiddenDivs.forEach(div => {
      const text = div
        .replace(/<[^>]*>/g, ' ')
        .replace(/\s+/g, ' ')
        .trim();
      if (text) elements.push(text);
    });
  }

  // meta 태그 content 속성
  const metaTags = htmlContent.match(
    /<meta[^>]*content=["']([^"']+)["'][^>]*>/gi
  );
  if (metaTags) {
    metaTags.forEach(tag => {
      const contentMatch = tag.match(/content=["']([^"']+)["']/i);
      if (contentMatch) elements.push(contentMatch[1]);
    });
  }

  // data-* 속성들
  const dataAttrs = htmlContent.match(
    /data-[a-zA-Z-]+=["']([^"']*\d{8,}[^"']*)["']/gi
  );
  if (dataAttrs) {
    dataAttrs.forEach(attr => {
      const valueMatch = attr.match(/=["']([^"']+)["']/);
      if (valueMatch) elements.push(valueMatch[1]);
    });
  }

  return elements.join(' ');
}

/**
 * 향상된 사업자번호 패턴 매칭
 */
function extractBusinessNumberWithEnhancedPatterns(
  text: string
): string | null {
  const patterns = [
    // 한국어 패턴들 (확장) - 순서 중요: 구체적인 패턴을 먼저
    /사업자등록번호\s*[:：]\s*(\d{3}[-\s]?\d{2}[-\s]?\d{5})/gi,
    /사업자번호\s*[:：]\s*(\d{3}[-\s]?\d{2}[-\s]?\d{5})/gi,
    /사업\s*등록\s*번호\s*[:：]\s*(\d{3}[-\s]?\d{2}[-\s]?\d{5})/gi,
    /법인\s*(?:등록\s*)?번호\s*[:：]\s*(\d{3}[-\s]?\d{2}[-\s]?\d{5})/gi,
    /등록\s*번호\s*[:：]\s*(\d{3}[-\s]?\d{2}[-\s]?\d{5})/gi,
    /회사\s*번호\s*[:：]\s*(\d{3}[-\s]?\d{2}[-\s]?\d{5})/gi,

    // 영어 패턴들 (확장)
    /business\s+(?:registration\s+)?(?:number|no\.?)\s*[:：]\s*(\d{3}[-\s]?\d{2}[-\s]?\d{5})/gi,
    /business\s+(?:reg\s+)?(?:number|no\.?)\s*[:：]\s*(\d{3}[-\s]?\d{2}[-\s]?\d{5})/gi,
    /business\s+(?:licence?|license)\s+(?:number|no\.?)\s*[:：]\s*(\d{3}[-\s]?\d{2}[-\s]?\d{5})/gi,
    /company\s+(?:registration\s+)?(?:number|no\.?)\s*[:：]\s*(\d{3}[-\s]?\d{2}[-\s]?\d{5})/gi,
    /(?:registration|reg)\s+(?:number|no\.?)\s*[:：]\s*(\d{3}[-\s]?\d{2}[-\s]?\d{5})/gi,
    /(?:licence?|license)\s+(?:number|no\.?)\s*[:：]\s*(\d{3}[-\s]?\d{2}[-\s]?\d{5})/gi,

    // 축약형 패턴들
    /biz\s+(?:reg\s+)?(?:no\.?|number)\s*[:：]\s*(\d{3}[-\s]?\d{2}[-\s]?\d{5})/gi,
    /corp\s+(?:no\.?|number)\s*[:：]\s*(\d{3}[-\s]?\d{2}[-\s]?\d{5})/gi,

    // 숨겨진 패턴들 (괄호, 점, 화살표 등)
    /[▶•]\s*(\d{3}[-\s]?\d{2}[-\s]?\d{5})/gi,
    /\(\s*(\d{3}[-\s]?\d{2}[-\s]?\d{5})\s*\)/gi,
    /사업자\s*(\d{3}[-\s]?\d{2}[-\s]?\d{5})/gi,
    /business\s*(\d{3}[-\s]?\d{2}[-\s]?\d{5})/gi,

    // JavaScript 객체나 JSON 내부 (확장)
    /["']?(?:bizNo|businessNo|regNo|corpNo|companyNo|registrationNo|licenseNo|사업자번호|등록번호|법인번호)["']?\s*[:=]\s*["']?(\d{10})["']?/gi,

    // HTML 속성 내부 (확장)
    /(?:data-biz-no|data-reg-no|data-business-no|data-company-no|data-corp-no)\s*=\s*["'](\d{3}[-]?\d{2}[-]?\d{5})["']/gi,

    // 테이블이나 목록 형태
    /(?:사업자|business|registration|license|biz|corp)\s*[:|：|.]\s*(\d{3}[-\s]?\d{2}[-\s]?\d{5})/gi,

    // 연속 숫자 패턴 (더 유연하게)
    /(?:사업자등록번호|사업자번호|business\s*(?:registration\s*)?(?:number|no)|biz\s*no|reg\s*no)[\s\S]{0,20}?(\d{10})/gi,

    // MoneyWalk 특수 케이스 처리 - 더 유연한 공백 처리
    /사업자번호[\s\u00A0\u2000-\u200B\u2028\u2029]*[:：]?[\s\u00A0\u2000-\u200B\u2028\u2029]*(\d{3}[-\s]?\d{2}[-\s]?\d{5})/gi,

    // 백업 패턴: 키워드 근처의 10자리 또는 하이픈 포함 패턴
    /사업자번호[^0-9]*(\d{3}[-\s]?\d{2}[-\s]?\d{5})/gi,

    // 가장 단순한 백업: 하이픈 포함 10자리 패턴
    /(\d{3}-\d{2}-\d{5})/gi,
  ];

  for (const pattern of patterns) {
    const matches = text.match(pattern);
    if (matches) {
      for (const match of matches) {
        const numbers = match.replace(/[^\d]/g, '');
        if (numbers.length === 10) {
          Logger.log(
            `🎯 향상된 패턴으로 사업자번호 발견: ${numbers} (패턴: ${pattern.toString()})`
          );
          return numbers;
        }
      }
    }
  }

  // 마지막으로 기존 방식도 시도
  const candidates = extractBusinessNumberCandidates(text);
  return candidates.length > 0 ? candidates[0] : null;
}

/**
 * 🆕 향상된 HTML 분석 - 숨겨진 영역과 토글 콘텐츠 포함
 */
function extractAllHiddenContent(htmlContent: string): string {
  const hiddenContents: string[] = [];

  try {
    // 1. display:none 요소들
    const displayNoneRegex =
      /<[^>]*style[^>]*display\s*:\s*none[^>]*>([\s\S]*?)<\/[^>]+>/gi;
    let match;
    while ((match = displayNoneRegex.exec(htmlContent)) !== null) {
      hiddenContents.push(match[1]);
    }

    // 2. visibility:hidden 요소들
    const visibilityHiddenRegex =
      /<[^>]*style[^>]*visibility\s*:\s*hidden[^>]*>([\s\S]*?)<\/[^>]+>/gi;
    while ((match = visibilityHiddenRegex.exec(htmlContent)) !== null) {
      hiddenContents.push(match[1]);
    }

    // 3. 클래스로 숨겨진 요소들
    const hiddenClassRegex =
      /<[^>]*class[^>]*(?:hidden|hide|collapse|d-none|invisible)[^>]*>([\s\S]*?)<\/[^>]+>/gi;
    while ((match = hiddenClassRegex.exec(htmlContent)) !== null) {
      hiddenContents.push(match[1]);
    }

    // 4. 아코디언/토글 콘텐츠
    const accordionRegex =
      /<[^>]*class[^>]*(?:accordion|toggle|dropdown|collaps)[^>]*>([\s\S]*?)<\/[^>]+>/gi;
    while ((match = accordionRegex.exec(htmlContent)) !== null) {
      hiddenContents.push(match[1]);
    }

    // 5. data-toggle 속성이 있는 요소들
    const dataToggleRegex = /<[^>]*data-toggle[^>]*>([\s\S]*?)<\/[^>]+>/gi;
    while ((match = dataToggleRegex.exec(htmlContent)) !== null) {
      hiddenContents.push(match[1]);
    }

    // 6. 스크립트 태그 내부의 JSON 데이터
    const scriptRegex = /<script[^>]*>([\s\S]*?)<\/script>/gi;
    while ((match = scriptRegex.exec(htmlContent)) !== null) {
      const scriptContent = match[1];
      // JSON 형태의 데이터에서 사업자번호 키 찾기
      if (
        scriptContent.includes('bizNo') ||
        scriptContent.includes('businessNo') ||
        scriptContent.includes('regNo') ||
        scriptContent.includes('사업자번호')
      ) {
        hiddenContents.push(scriptContent);
      }
    }

    return hiddenContents.join('\n\n=== SEPARATOR ===\n\n');
  } catch (error) {
    Logger.log(`⚠️ 숨겨진 콘텐츠 추출 오류: ${error}`);
    return '';
  }
}

/**
 * 🆝 다단계 HTML 분석 - 구역별로 나누어 분석
 */
function analyzeHtmlInSections(
  companyName: string,
  htmlContent: string
): { businessNumber: string | null; hostingInfo: string | null } {
  try {
    Logger.log(`🔍 ${companyName} HTML 구역별 분석 시작`);

    // 1. 먼저 숨겨진 콘텐츠 추출
    const hiddenContent = extractAllHiddenContent(htmlContent);

    // 2. HTML을 주요 구역으로 나누기
    const sections = {
      header:
        htmlContent.match(/<header[\s\S]*?<\/header>/gi)?.[0] ||
        htmlContent.match(
          /<div[^>]*class[^>]*header[^>]*>[\s\S]*?<\/div>/gi
        )?.[0] ||
        '',

      footer:
        htmlContent.match(/<footer[\s\S]*?<\/footer>/gi)?.[0] ||
        htmlContent.match(
          /<div[^>]*class[^>]*footer[^>]*>[\s\S]*?<\/div>/gi
        )?.[0] ||
        '',

      main:
        htmlContent.match(/<main[\s\S]*?<\/main>/gi)?.[0] ||
        htmlContent.match(
          /<div[^>]*class[^>]*main[^>]*>[\s\S]*?<\/div>/gi
        )?.[0] ||
        '',

      // 회사 정보 관련 섹션들
      companyInfo: [
        ...(htmlContent.match(
          /<div[^>]*class[^>]*(?:company|about|info)[^>]*>[\s\S]*?<\/div>/gi
        ) || []),
        ...(htmlContent.match(
          /<section[^>]*class[^>]*(?:company|about|info)[^>]*>[\s\S]*?<\/section>/gi
        ) || []),
      ].join('\n'),

      // 법적 고지, 이용약관 등
      legal: [
        ...(htmlContent.match(
          /<div[^>]*class[^>]*(?:legal|terms|privacy)[^>]*>[\s\S]*?<\/div>/gi
        ) || []),
        ...(htmlContent.match(
          /<section[^>]*class[^>]*(?:legal|terms|privacy)[^>]*>[\s\S]*?<\/section>/gi
        ) || []),
      ].join('\n'),

      hidden: hiddenContent,
    };

    // 3. 각 구역을 순서대로 분석 (우선순위 순)
    const analysisOrder = [
      'footer',
      'companyInfo',
      'legal',
      'hidden',
      'header',
      'main',
    ];

    for (const sectionName of analysisOrder) {
      const sectionContent = sections[sectionName as keyof typeof sections];
      if (!sectionContent) continue;

      Logger.log(`🔍 ${sectionName} 구역 분석 중...`);
      Logger.log(
        `🔍 ${sectionName} 구역 내용 길이: ${sectionContent.length}자`
      );

      // 디버깅: 구역에 키워드가 있는지 확인
      const hasKeywordInSection =
        sectionContent.includes('사업자번호') ||
        sectionContent.includes('사업자등록번호');
      Logger.log(
        `🔍 ${sectionName} 구역 내 사업자번호 키워드: ${hasKeywordInSection}`
      );

      if (hasKeywordInSection) {
        // 키워드가 있으면 해당 부분 로깅
        const keywordIndex = sectionContent.indexOf('사업자번호');
        if (keywordIndex >= 0) {
          const start = Math.max(0, keywordIndex - 50);
          const end = Math.min(sectionContent.length, keywordIndex + 100);
          const snippet = sectionContent.substring(start, end);
          Logger.log(`🎯 ${sectionName} 사업자번호 위치 스니펫: ${snippet}`);
        }
      }

      // 먼저 정규식으로 빠른 검색
      const regexResult =
        extractBusinessNumberWithEnhancedPatterns(sectionContent);
      if (regexResult) {
        Logger.log(
          `✅ ${sectionName} 구역에서 정규식으로 사업자번호 발견: ${regexResult}`
        );
        return {
          businessNumber: regexResult,
          hostingInfo: extractHostingInfo(htmlContent),
        };
      } else {
        Logger.log(`❌ ${sectionName} 구역에서 정규식 패턴 매칭 실패`);
      }

      // 정규식 실패 시 Gemini로 정밀 분석
      const geminiResult = analyzeSectionWithGemini(
        companyName,
        sectionContent,
        sectionName
      );
      if (geminiResult.businessNumber) {
        Logger.log(
          `✅ ${sectionName} 구역에서 Gemini로 사업자번호 발견: ${geminiResult.businessNumber}`
        );
        return {
          businessNumber: geminiResult.businessNumber,
          hostingInfo:
            geminiResult.hostingInfo || extractHostingInfo(htmlContent),
        };
      }
    }

    Logger.log(`❌ 모든 구역 분석 완료 - 사업자번호 미발견`);
    return {
      businessNumber: null,
      hostingInfo: extractHostingInfo(htmlContent),
    };
  } catch (error) {
    Logger.log(`❌ 구역별 HTML 분석 오류: ${error}`);
    return { businessNumber: null, hostingInfo: null };
  }
}

/**
 * 🆕 개별 구역을 Gemini로 분석
 */
function analyzeSectionWithGemini(
  companyName: string,
  sectionContent: string,
  sectionName: string
): { businessNumber: string | null; hostingInfo: string | null } {
  try {
    if (!sectionContent || sectionContent.length < 100) {
      return { businessNumber: null, hostingInfo: null };
    }

    // HTML 태그 제거하고 텍스트만 추출 (더 정확한 분석을 위해)
    const cleanText = sectionContent
      .replace(/<style[\s\S]*?<\/style>/gi, '')
      .replace(/<script[\s\S]*?<\/script>/gi, match => {
        // 스크립트 내용 중 사업자번호 관련만 보존
        if (
          match.includes('bizNo') ||
          match.includes('businessNo') ||
          match.includes('regNo') ||
          match.includes('사업자번호')
        ) {
          return match;
        }
        return '';
      })
      .replace(/<[^>]*>/g, ' ')
      .replace(/\s+/g, ' ')
      .trim()
      .slice(0, 8000); // 구역별로 8KB 제한

    const prompt = `"${companyName}" 회사의 홈페이지 ${sectionName} 구역을 분석하여 사업자등록번호를 찾아주세요.

구역 내용:
${cleanText}

**정밀 분석 요청**:
- 이 구역에서 정확한 10자리 사업자등록번호를 찾아주세요
- 다양한 키워드: 사업자등록번호, 사업자번호, Business Registration Number, Biz No, Corp No 등
- 다양한 형태: 123-45-67890, 1234567890, (123-45-67890) 등

**응답 형식**:
사업자번호: [10자리 숫자 또는 '없음']

"${companyName}" 회사 본사의 사업자번호만 찾아주세요. 찾을 수 없으면 '없음'이라고 답해주세요.`;

    const response = UrlFetchApp.fetch(
      `https://generativelanguage.googleapis.com/v1beta/models/gemini-3-pro-preview:generateContent?key=${GEMINI_API_KEY}`,
      {
        method: 'post',
        contentType: 'application/json',
        payload: JSON.stringify({
          contents: [{ parts: [{ text: prompt }] }],
          generationConfig: {
            temperature: 0.1,
            maxOutputTokens: 2048,
          },
        }),
        muteHttpExceptions: true,
      }
    );

    if (response.getResponseCode() !== 200) {
      Logger.log(
        `❌ ${sectionName} 구역 Gemini 분석 실패: ${response.getResponseCode()}`
      );
      return { businessNumber: null, hostingInfo: null };
    }

    const data = JSON.parse(response.getContentText());
    const result = data.candidates?.[0]?.content?.parts?.[0]?.text?.trim();

    if (!result) {
      return { businessNumber: null, hostingInfo: null };
    }

    // 사업자번호 추출
    const businessMatch = result.match(/사업자번호:\s*(.+?)(?:\n|$)/i);
    let businessNumber = businessMatch?.[1]?.trim();

    if (businessNumber && businessNumber !== '없음') {
      const cleanedNumber = businessNumber.replace(/[^0-9]/g, '');
      businessNumber = cleanedNumber.length === 10 ? cleanedNumber : null;
    } else {
      businessNumber = null;
    }

    return {
      businessNumber,
      hostingInfo: null,
    };
  } catch (error) {
    Logger.log(`❌ ${sectionName} 구역 Gemini 분석 오류: ${error}`);
    return { businessNumber: null, hostingInfo: null };
  }
}

/**
 * 🆕 Gemini AI가 전체 HTML을 분석하여 사업자번호와 호스팅 정보 정확히 찾기 (개선됨)
 */
function analyzeFullHtmlWithGemini(
  companyName: string,
  fullHtmlContent: string
): { businessNumber: string | null; hostingInfo: string | null } {
  try {
    Logger.log(`🧠 Gemini로 ${companyName} 전체 HTML 분석 시작`);

    // 먼저 향상된 구역별 분석 시도
    Logger.log(`🔍 구역별 분석 시작 - HTML 길이: ${fullHtmlContent.length}자`);

    // 디버깅: HTML에 사업자번호 키워드가 있는지 확인
    const hasBusinessKeyword =
      fullHtmlContent.includes('사업자번호') ||
      fullHtmlContent.includes('사업자등록번호') ||
      fullHtmlContent.includes('business registration');
    Logger.log(`🔍 HTML 내 사업자번호 키워드 포함 여부: ${hasBusinessKeyword}`);

    if (hasBusinessKeyword) {
      Logger.log(`🎯 사업자번호 키워드 발견 - 상세 분석 시작`);
      // 키워드 주변 텍스트 로깅 (디버깅용)
      const businessKeywordIndex = fullHtmlContent.indexOf('사업자번호');
      if (businessKeywordIndex >= 0) {
        const contextStart = Math.max(0, businessKeywordIndex - 100);
        const contextEnd = Math.min(
          fullHtmlContent.length,
          businessKeywordIndex + 100
        );
        const context = fullHtmlContent.substring(contextStart, contextEnd);
        Logger.log(`🎯 사업자번호 키워드 컨텍스트: ${context}`);
      }
    }

    const sectionAnalysis = analyzeHtmlInSections(companyName, fullHtmlContent);
    if (sectionAnalysis.businessNumber) {
      Logger.log(
        `✅ 구역별 분석으로 사업자번호 발견: ${sectionAnalysis.businessNumber}`
      );
      return sectionAnalysis;
    } else {
      Logger.log(`❌ 구역별 분석 실패 - 사업자번호 미발견`);
    }

    // 구역별 분석 실패 시 기존 전체 분석 방식으로 폴백
    const processedHtml = fullHtmlContent
      .replace(/<style[\s\S]*?<\/style>/gi, '')
      .replace(/<!--[\s\S]*?-->/g, '')
      .slice(0, 20000);

    const prompt = `"${companyName}" 회사의 홈페이지 전체 HTML을 정밀 분석하여 다음 정보를 찾아주세요:

HTML 전체 내용:
${processedHtml}

🔍 **정밀 분석 요청**:

1. **사업자등록번호 (최우선)**: 
   - 정확한 10자리 숫자를 전체 HTML에서 찾아주세요
   - 다양한 형태: 123-45-67890, 1234567890, (123-45-67890), ▶123-45-67890 등
   - 위치 제한 없음: 헤더, 본문, 푸터, 회사소개, 이용약관, 개인정보처리방침, 스크립트 코드, 숨겨진 div, meta 태그, JSON 데이터 등 HTML 전체 어디든
   - 다양한 키워드 형태로 표시될 수 있음:
     * 한국어: 사업자등록번호, 사업자번호, 사업등록번호, 법인번호, 등록번호, 회사번호, 기업번호
     * 영어: Business Registration Number, Business Reg No, Business License Number, Company Registration No, Corp No
     * 축약형: Biz No, Reg No, BizNo, RegNo, Corp No
   - JavaScript 객체: bizNo, businessNo, regNo, corpNo, companyNo, registrationNo 등의 키값
   - HTML 속성: data-biz-no, data-reg-no, data-business-no, data-company-no 등

2. **호스팅 서비스**:
   - 스크립트 src 경로 분석으로 판단
   - Vercel: _next/static, vercel.app, vercel.com
   - AWS: cloudfront.net, amazonaws.com, s3.amazonaws.com
   - Netlify: netlify.app, netlify.com, netlify-cms
   - Firebase: firebase.com, googleapis.com, firebaseapp.com
   - GitHub: github.io, githubusercontent.com
   - 기타: cafe24.com, gabia.com, jsdelivr.net, unpkg.com

🎯 **특별 지시사항**:
- HTML 전체를 샅샅이 검토하여 사업자번호 찾기 (헤더, 본문, 푸터 모두 포함)
- 토글이나 아코디언으로 숨겨진 영역도 확인
- display:none, visibility:hidden 영역도 검사
- 채용사이트나 광고업체 사업자번호와 혼동하지 말고 "${companyName}" 본사의 사업자번호만 찾기
- 확실하지 않으면 "정보 없음"으로 응답

**응답 형식 (정확히 지켜주세요):**
사업자번호: [10자리 숫자 또는 '정보 없음']
호스팅: [서비스명 또는 '정보 없음']`;

    const response = UrlFetchApp.fetch(
      `https://generativelanguage.googleapis.com/v1beta/models/gemini-3-pro-preview:generateContent?key=${GEMINI_API_KEY}`,
      {
        method: 'post',
        contentType: 'application/json',
        payload: JSON.stringify({
          contents: [{ parts: [{ text: prompt }] }],
          generationConfig: {
            temperature: 0.1,
            maxOutputTokens: 2048,
          },
        }),
        muteHttpExceptions: true,
      }
    );

    if (response.getResponseCode() !== 200) {
      Logger.log(
        `❌ Gemini 전체 HTML 분석 API 오류: ${response.getResponseCode()}`
      );
      return { businessNumber: null, hostingInfo: null };
    }

    const data = JSON.parse(response.getContentText());
    const result = data.candidates?.[0]?.content?.parts?.[0]?.text?.trim();

    if (!result) {
      Logger.log('❌ Gemini 전체 HTML 분석 결과 없음');
      return { businessNumber: null, hostingInfo: null };
    }

    Logger.log(`🧠 Gemini 전체 분석 결과:\n${result}`);

    // 결과 파싱
    const businessMatch = result.match(/사업자번호:\s*(.+?)(?:\n|$)/i);
    const hostingMatch = result.match(/호스팅:\s*(.+?)(?:\n|$)/i);

    let businessNumber = businessMatch?.[1]?.trim();
    let hostingInfo = hostingMatch?.[1]?.trim();

    // 사업자번호 정제 및 검증
    if (businessNumber && businessNumber !== '정보 없음') {
      const cleanedNumber = businessNumber.replace(/[^0-9]/g, '');
      businessNumber = cleanedNumber.length === 10 ? cleanedNumber : null;
    } else {
      businessNumber = null;
    }

    // 호스팅 정보 정제
    if (hostingInfo && hostingInfo !== '정보 없음') {
      // 유지
    } else {
      hostingInfo = null;
    }

    Logger.log(
      `✅ Gemini 최종 결과 - 사업자번호: ${businessNumber || '없음'}, 호스팅: ${hostingInfo || '없음'}`
    );

    return {
      businessNumber,
      hostingInfo,
    };
  } catch (error) {
    Logger.log(
      `❌ Gemini 전체 HTML 분석 오류: ${error instanceof Error ? error.message : String(error)}`
    );
    return { businessNumber: null, hostingInfo: null };
  }
}

/**
 * 🆕 Gemini AI로 HTML 하단부에서 사업자번호와 호스팅 정보 동시 분석 (기존 함수)
 */
function analyzeBottomSectionWithGemini(
  companyName: string,
  fullBottomSection: string,
  detectedHosting: string | null
): { businessNumber: string | null; hostingInfo: string | null } {
  try {
    Logger.log(`🧠 Gemini로 HTML 하단부 종합 분석 시작: ${companyName}`);

    // HTML 전처리 (토큰 제한 고려)
    const processedHtml = fullBottomSection
      .replace(/<!--[\s\S]*?-->/g, '') // 주석 제거
      .slice(0, 12000); // 12KB로 제한

    const prompt = `"${companyName}" 회사의 홈페이지 HTML 하단부를 분석하여 다음 정보를 찾아주세요:

HTML 내용:
${processedHtml}

분석 요청:
1. **사업자등록번호**: 10자리 숫자를 정확히 찾아주세요
   - 형태: 123-45-67890, 1234567890, (123-45-67890) 등
   - 위치: 푸터, 스크립트, 숨겨진 div, meta 태그 등 어디든
   
2. **호스팅 서비스**: 다음 패턴으로 판단해주세요
   - Vercel: _next/static, vercel.app 등
   - AWS: cloudfront.net, amazonaws.com 등  
   - Netlify: netlify.app, netlify.com 등
   - Firebase: firebase.com, googleapis.com 등
   - GitHub Pages: github.io, githubusercontent 등
   - Cafe24/Gabia: cafe24.com, gabia.com 등
   - CDN: jsdelivr.net, unpkg.com 등

현재 감지된 호스팅: ${detectedHosting || '없음'}

**응답 형식 (정확히 지켜주세요):**
사업자번호: [10자리 숫자 또는 '없음']
호스팅: [서비스명 또는 '없음']

찾을 수 없으면 '없음'이라고 답해주세요.`;

    const response = UrlFetchApp.fetch(
      `https://generativelanguage.googleapis.com/v1beta/models/gemini-3-pro-preview:generateContent?key=${GEMINI_API_KEY}`,
      {
        method: 'post',
        contentType: 'application/json',
        payload: JSON.stringify({
          contents: [{ parts: [{ text: prompt }] }],
          generationConfig: {
            temperature: 0.1,
            maxOutputTokens: 2048,
          },
        }),
        muteHttpExceptions: true,
      }
    );

    if (response.getResponseCode() !== 200) {
      Logger.log(
        `❌ Gemini 하단부 분석 API 오류: ${response.getResponseCode()}`
      );
      return { businessNumber: null, hostingInfo: null };
    }

    const data = JSON.parse(response.getContentText());
    const result = data.candidates?.[0]?.content?.parts?.[0]?.text?.trim();

    if (!result) {
      Logger.log('❌ Gemini 하단부 분석 결과 없음');
      return { businessNumber: null, hostingInfo: null };
    }

    Logger.log(`🧠 Gemini 분석 결과:\n${result}`);

    // 결과 파싱
    const businessMatch = result.match(/사업자번호:\s*(.+?)(?:\n|$)/i);
    const hostingMatch = result.match(/호스팅:\s*(.+?)(?:\n|$)/i);

    const businessNumber = businessMatch?.[1]?.trim();
    const hostingInfo = hostingMatch?.[1]?.trim();

    // 사업자번호 검증 (10자리 숫자인지 확인)
    const finalBusinessNumber =
      businessNumber &&
      businessNumber !== '없음' &&
      /^\d{10}$/.test(businessNumber.replace(/[^0-9]/g, ''))
        ? businessNumber.replace(/[^0-9]/g, '')
        : null;

    const finalHostingInfo =
      hostingInfo && hostingInfo !== '없음' ? hostingInfo : detectedHosting;

    Logger.log(
      `✅ Gemini 최종 결과 - 사업자번호: ${finalBusinessNumber || '없음'}, 호스팅: ${finalHostingInfo || '없음'}`
    );

    return {
      businessNumber: finalBusinessNumber,
      hostingInfo: finalHostingInfo,
    };
  } catch (error) {
    Logger.log(
      `❌ Gemini 하단부 분석 오류: ${error instanceof Error ? error.message : String(error)}`
    );
    return { businessNumber: null, hostingInfo: detectedHosting };
  }
}

/**
 * Perplexity API 호출 공통 함수
 */
function callPerplexityAPI(
  systemPrompt: string,
  userPrompt: string,
  logPrefix: string
): string | null {
  try {
    const response = UrlFetchApp.fetch(
      'https://api.perplexity.ai/chat/completions',
      {
        method: 'post',
        contentType: 'application/json',
        headers: { Authorization: 'Bearer ' + PPLX_API_KEY },
        payload: JSON.stringify({
          model: 'sonar-pro',
          messages: [
            { role: 'system', content: systemPrompt },
            { role: 'user', content: userPrompt },
          ],
          max_tokens: 50,
          temperature: 0.1,
        }),
        muteHttpExceptions: true,
      }
    );

    if (response.getResponseCode() !== 200) {
      Logger.log(
        `❌ ${logPrefix} API 호출 실패: ${response.getResponseCode()} - ${response.getContentText()}`
      );
      return null;
    }

    const data = JSON.parse(response.getContentText());
    const result = data.choices?.[0]?.message?.content?.trim();

    if (!result || result.includes('정보 없음')) {
      Logger.log(`❌ ${logPrefix} 결과 없음: ${result}`);
      return null;
    }

    // 정확한 10자리 사업자번호 추출
    const cleanedResult = result.replace(/[^0-9]/g, '');

    // 10자리 숫자 패턴 찾기
    const tenDigitMatches = cleanedResult.match(/\d{10}/g);
    if (tenDigitMatches && tenDigitMatches.length > 0) {
      const businessNumber = tenDigitMatches[0]; // 첫 번째 10자리 사용
      Logger.log(`✅ ${logPrefix} 성공: ${businessNumber}`);
      return businessNumber;
    }

    // 10자리가 없으면 전체 길이 확인
    if (cleanedResult.length === 10) {
      Logger.log(`✅ ${logPrefix} 성공: ${cleanedResult}`);
      return cleanedResult;
    } else {
      Logger.log(
        `❌ ${logPrefix} 형식 오류: ${cleanedResult} (길이: ${cleanedResult.length})`
      );
      return null;
    }
  } catch (error) {
    Logger.log(
      `❌ ${logPrefix} 오류: ${error instanceof Error ? error.message : String(error)}`
    );
    return null;
  }
}

/**
 * 홈페이지 HTML 푸터에서 대표자명 추출
 */
export function getCEOFromWebsiteFooter(websiteUrl: string): string | null {
  try {
    Logger.log(`👤 푸터에서 대표자명 검색: ${websiteUrl}`);

    const response = UrlFetchApp.fetch(websiteUrl, {
      method: 'get',
      headers: {
        'User-Agent':
          'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36',
      },
      muteHttpExceptions: true,
      followRedirects: true,
    });

    if (response.getResponseCode() !== 200) {
      return null;
    }

    let htmlContent = response.getContentText();

    if (htmlContent.length < 1000) {
      const redirectUrl = detectJavaScriptRedirect(htmlContent, websiteUrl);
      if (redirectUrl) {
        try {
          const redirectResponse = UrlFetchApp.fetch(redirectUrl, {
            method: 'get',
            headers: { 'User-Agent': 'Mozilla/5.0' },
            muteHttpExceptions: true,
          });
          if (redirectResponse.getResponseCode() === 200) {
            htmlContent = redirectResponse.getContentText();
          }
        } catch {
          return null;
        }
      }
    }

    // 푸터 영역 추출 (footer 태그, 하단 20% 등)
    const footerSection = extractFooterSection(htmlContent);
    const searchTarget = footerSection || htmlContent;

    if (footerSection) {
      Logger.log(`👤 푸터 영역 추출 성공 (${footerSection.length}자)`);
    } else {
      Logger.log(`⚠️ 푸터 영역 추출 실패, 전체 HTML에서 검색`);
    }

    // 구분자(: 또는 ：)가 있는 정확한 패턴만 사용
    const ceoPatterns = [
      /대표(?:이사|자)\s*[:：]\s*([가-힣]{2,4})/gi,
      /CEO\s*[:：]\s*([가-힣]{2,4})/gi,
      /대표\s*[:：]\s*([가-힣]{2,4})/gi,
    ];

    const invalidNames = [
      '이미지',
      '사진',
      '로고',
      '아이콘',
      '회사',
      '주식',
      '법인',
      '대표',
      '서비스',
      '제품',
      '문의',
      '연락',
      '전화',
      '메일',
      '주소',
      '정보',
      '인사',
      '소개',
      '번호',
      '이사',
      '취소',
      '확인',
      '센터',
      '담당',
      '고객',
      '상담',
      '이용',
      '약관',
      '개인',
      '보호',
      '처리',
      '방침',
      '안내',
      '공지',
      '사항',
    ];

    const result = matchCeoFromText(searchTarget, ceoPatterns, invalidNames);
    if (result) {
      Logger.log(`✅ 푸터에서 대표자명 발견: ${result}`);
      return result;
    }

    Logger.log(`❌ 푸터에서 대표자명 미발견`);
    return null;
  } catch (error) {
    Logger.log(`❌ 푸터 대표자명 검색 오류: ${error}`);
    return null;
  }
}

/**
 * HTML에서 푸터 영역만 추출
 */
function extractFooterSection(html: string): string | null {
  // 1. <footer> 태그 추출
  const footerTagMatch = html.match(/<footer[\s>][\s\S]*?<\/footer>/gi);
  if (footerTagMatch) {
    const combined = footerTagMatch.join('\n');
    if (combined.length > 50) {
      return combined;
    }
  }

  // 2. id/class에 footer가 포함된 영역
  const footerDivMatch = html.match(
    /<(?:div|section)[^>]*(?:id|class)\s*=\s*"[^"]*footer[^"]*"[^>]*>[\s\S]*?<\/(?:div|section)>/gi
  );
  if (footerDivMatch) {
    const combined = footerDivMatch.join('\n');
    if (combined.length > 50) {
      return combined;
    }
  }

  // 3. 하단 25% 텍스트 (마지막 수단)
  const quarterLength = Math.floor(html.length / 4);
  const bottomQuarter = html.substring(html.length - quarterLength);
  if (bottomQuarter.length > 200) {
    return bottomQuarter;
  }

  return null;
}

/**
 * 텍스트에서 대표자명 패턴 매칭
 */
function matchCeoFromText(
  text: string,
  patterns: RegExp[],
  invalidNames: string[]
): string | null {
  // HTML 태그 제거한 텍스트에서도 검색
  const plainText = text.replace(/<[^>]*>/g, ' ').replace(/\s+/g, ' ');

  for (const pattern of patterns) {
    // RegExp는 stateful이므로 lastIndex 리셋
    pattern.lastIndex = 0;
    const matches = plainText.matchAll(pattern);
    for (const match of matches) {
      const name = match[1]?.trim();
      if (!name || name.length < 2 || name.length > 4) continue;

      // 주변 컨텍스트 확인 (매칭 위치 앞뒤 30자)
      const matchIndex = match.index || 0;
      const context = plainText
        .substring(Math.max(0, matchIndex - 30), matchIndex + 30)
        .toLowerCase();

      // "인사말", "인사", "소개", "이야기" 등이 주변에 있으면 스킵
      const contextBlacklist = [
        '인사말',
        '인사',
        '소개',
        '이야기',
        '메시지',
        '영상',
        '철학',
        '비전',
        '축사',
        '환영',
        '편지',
      ];
      if (contextBlacklist.some(word => context.includes(word))) {
        Logger.log(`⚠️ 컨텍스트 필터링: "${name}" (주변: "${context.trim()}")`);
        continue;
      }

      if (invalidNames.some(invalid => name.includes(invalid))) {
        Logger.log(`⚠️ 무효한 이름 필터링: ${name}`);
        continue;
      }

      return name;
    }
  }

  return null;
}

/**
 * 🖼️ Google PageSpeed Insights API로 웹페이지 스크린샷(base64) 가져오기
 * 복사 방지/JS 렌더링 사이트의 푸터를 시각적으로 캡처하기 위해 사용
 */
function getPageScreenshotBase64(websiteUrl: string): string | null {
  try {
    Logger.log(`📸 PageSpeed 스크린샷 요청: ${websiteUrl}`);

    const apiUrl =
      `https://www.googleapis.com/pagespeedonline/v5/runPagespeed` +
      `?url=${encodeURIComponent(websiteUrl)}&strategy=mobile&key=${GEMINI_API_KEY}`;

    const response = UrlFetchApp.fetch(apiUrl, { muteHttpExceptions: true });

    if (response.getResponseCode() !== 200) {
      Logger.log(`❌ PageSpeed API 오류: ${response.getResponseCode()}`);
      return null;
    }

    const data = JSON.parse(response.getContentText());

    // 최종 렌더링 스크린샷 (full-page-screenshot 우선, final-screenshot 폴백)
    const screenshotData =
      data?.lighthouseResult?.audits?.['full-page-screenshot']?.details
        ?.screenshot?.data ||
      data?.lighthouseResult?.audits?.['final-screenshot']?.details?.data;

    if (!screenshotData) {
      Logger.log(`❌ PageSpeed 스크린샷 데이터 없음`);
      return null;
    }

    // "data:image/jpeg;base64," 접두사 제거하여 순수 base64만 반환
    const base64 = screenshotData.replace(/^data:image\/[a-z]+;base64,/, '');
    Logger.log(`✅ PageSpeed 스크린샷 획득 - base64 길이: ${base64.length}`);
    return base64;
  } catch (error) {
    Logger.log(
      `❌ PageSpeed 스크린샷 오류: ${error instanceof Error ? error.message : String(error)}`
    );
    return null;
  }
}

/**
 * 🤖 Gemini Vision OCR로 스크린샷에서 사업자번호 추출
 * HTML 파싱으로 못 가져오는 복사 방지/렌더링 의존 푸터에 사용
 */
export function extractBusinessNumberByOcr(
  companyName: string,
  websiteUrl: string
): string | null {
  try {
    Logger.log(`🔍 OCR 폴백 시작: ${companyName} - ${websiteUrl}`);

    const base64Image = getPageScreenshotBase64(websiteUrl);
    if (!base64Image) {
      Logger.log(`❌ OCR 스크린샷 획득 실패`);
      return null;
    }

    const prompt = `이 이미지는 "${companyName}" 회사 홈페이지의 스크린샷입니다.
이미지 하단 푸터 영역에서 사업자등록번호(사업자번호)를 찾아주세요.

- 형태: 숫자 10자리 (예: 123-45-67890 또는 1234567890)
- 키워드: 사업자등록번호, 사업자번호, 사업등록번호, Biz No 등
- 주의: 전화번호, 우편번호, 계좌번호와 혼동 금지

**응답 형식 (정확히):**
사업자번호: [10자리 숫자 또는 '정보 없음']`;

    const models = ['gemini-3-pro-preview', 'gemini-3.5-flash-lite'];
    for (const model of models) {
      try {
        const response = UrlFetchApp.fetch(
          `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent?key=${GEMINI_API_KEY}`,
          {
            method: 'post',
            contentType: 'application/json',
            payload: JSON.stringify({
              contents: [
                {
                  parts: [
                    { text: prompt },
                    {
                      inlineData: {
                        mimeType: 'image/jpeg',
                        data: base64Image,
                      },
                    },
                  ],
                },
              ],
              generationConfig: { temperature: 0.1, maxOutputTokens: 512 },
            }),
            muteHttpExceptions: true,
          }
        );

        if (response.getResponseCode() !== 200) {
          Logger.log(
            `❌ Gemini OCR(${model}) API 오류: ${response.getResponseCode()}`
          );
          continue;
        }

        const data = JSON.parse(response.getContentText());
        const result = data.candidates?.[0]?.content?.parts?.[0]?.text?.trim();
        if (!result) continue;

        Logger.log(`🧠 Gemini OCR 결과(${model}):\n${result}`);

        const match = result.match(/사업자번호:\s*(.+?)(?:\n|$)/i);
        const raw = match?.[1]?.trim();
        if (!raw || raw === '정보 없음') {
          Logger.log(`ℹ️ OCR 결과: 사업자번호 없음`);
          return null;
        }

        const cleaned = raw.replace(/[^0-9]/g, '');
        if (cleaned.length === 10) {
          Logger.log(`✅ OCR로 사업자번호 발견: ${cleaned}`);
          return cleaned;
        }

        Logger.log(`⚠️ OCR 결과 형식 불일치: ${raw}`);
        return null;
      } catch (modelError) {
        Logger.log(`⚠️ Gemini OCR(${model}) 오류 - 다음 모델 시도`);
      }
    }

    return null;
  } catch (error) {
    Logger.log(
      `❌ OCR 전체 오류: ${error instanceof Error ? error.message : String(error)}`
    );
    return null;
  }
}
