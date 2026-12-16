/**
 * HTML을 텍스트로 변환해서 사업자번호 추출하는 모듈
 */

/**
 * HTML을 텍스트로 변환해서 사업자번호 추출 (새로운 방식)
 */
export function extractBusinessNumberFromHTMLText(
  html: string,
  companyName: string
): string | null {
  try {
    // HTML을 텍스트로 변환
    const plainText = convertHTMLToText(html);
    Logger.log(`🔍 HTML 텍스트 변환 완료: ${plainText.length}자`);

    // 텍스트에서 사업자번호 패턴 검색
    const businessNumbers = extractBusinessNumbersFromText(plainText);

    if (businessNumbers.length > 0) {
      Logger.log(
        `✅ 텍스트에서 사업자번호 발견: ${businessNumbers.join(', ')}`
      );
      return businessNumbers[0]; // 첫 번째 발견된 번호 반환
    }

    Logger.log(`❌ 텍스트에서 사업자번호 미발견`);
    return null;
  } catch (error) {
    Logger.log(`❌ HTML 텍스트 변환 오류: ${error}`);
    return null;
  }
}

/**
 * HTML을 순수 텍스트로 변환 (숨겨진 콘텐츠 포함)
 */
function convertHTMLToText(html: string): string {
  // 1. 스크립트와 스타일 태그 제거 (하지만 내용은 보존)
  let text = html.replace(/<script[^>]*>[\s\S]*?<\/script>/gi, '');
  text = text.replace(/<style[^>]*>[\s\S]*?<\/style>/gi, '');

  // 2. 숨겨진 콘텐츠도 포함하여 모든 HTML 태그 제거
  // display:none, visibility:hidden 등으로 숨겨진 내용도 텍스트로 변환
  text = text.replace(/<[^>]+>/g, ' ');

  // 3. HTML 엔티티 디코딩 (더 포괄적)
  text = text.replace(/&nbsp;/g, ' ');
  text = text.replace(/&amp;/g, '&');
  text = text.replace(/&lt;/g, '<');
  text = text.replace(/&gt;/g, '>');
  text = text.replace(/&quot;/g, '"');
  text = text.replace(/&#39;/g, "'");
  text = text.replace(/&apos;/g, "'");
  text = text.replace(/&copy;/g, '©');
  text = text.replace(/&reg;/g, '®');
  text = text.replace(/&trade;/g, '™');

  // 4. 숫자 엔티티도 디코딩
  text = text.replace(/&#(\d+);/g, (match, dec) => {
    return String.fromCharCode(dec);
  });
  text = text.replace(/&#x([0-9a-f]+);/gi, (match, hex) => {
    return String.fromCharCode(parseInt(hex, 16));
  });

  // 5. 공백 정리 (더 철저하게)
  text = text.replace(/[\r\n\t]+/g, ' '); // 모든 개행/탭을 공백으로
  text = text.replace(/\s+/g, ' '); // 연속 공백을 하나로
  text = text.replace(/\s*\n\s*/g, '\n'); // 줄바꿈 정리

  return text.trim();
}

/**
 * 텍스트에서 사업자번호 패턴 추출
 */
function extractBusinessNumbersFromText(text: string): string[] {
  const businessNumbers: string[] = [];

  // 사업자번호 패턴들 (한국어 + 영어)
  const patterns = [
    // 한국어 기본 패턴들
    /사업자\s*등록\s*번호\s*[:：]\s*(\d{3}[-\s]?\d{2}[-\s]?\d{5})/gi,
    /사업자\s*번호\s*[:：]\s*(\d{3}[-\s]?\d{2}[-\s]?\d{5})/gi,
    /등록\s*번호\s*[:：]\s*(\d{3}[-\s]?\d{2}[-\s]?\d{5})/gi,
    /사업자\s*[:：]\s*(\d{3}[-\s]?\d{2}[-\s]?\d{5})/gi,

    // 영어 패턴들 (개선된 버전 - 공백 유연성 추가)
    /Company\s*Registration\s*Number\s*[:：]\s*(\d{3}[-\s]?\d{2}[-\s]?\d{5})/gi,
    /Business\s*Registration\s*Number\s*[:：]\s*(\d{3}[-\s]?\d{2}[-\s]?\d{5})/gi,
    /Registration\s*Number\s*[:：]\s*(\d{3}[-\s]?\d{2}[-\s]?\d{5})/gi,
    /Business\s*Number\s*[:：]\s*(\d{3}[-\s]?\d{2}[-\s]?\d{5})/gi,
    /Corp\s*Registration\s*[:：]\s*(\d{3}[-\s]?\d{2}[-\s]?\d{5})/gi,
    /Corporate\s*Number\s*[:：]\s*(\d{3}[-\s]?\d{2}[-\s]?\d{5})/gi,

    // 영어 패턴들 - 연속 10자리 버전 (개선된)
    /Company\s*Registration\s*Number\s*[:：]\s*(\d{10})/gi,
    /Business\s*Registration\s*Number\s*[:：]\s*(\d{10})/gi,
    /Registration\s*Number\s*[:：]\s*(\d{10})/gi,
    /Business\s*Number\s*[:：]\s*(\d{10})/gi,

    // 괄호 안 패턴
    /\(\s*사업자\s*등록\s*번호\s*[:：]?\s*(\d{3}[-\s]?\d{2}[-\s]?\d{5})\s*\)/gi,
    /\(\s*(\d{3}[-\s]?\d{2}[-\s]?\d{5})\s*\)/gi,

    // 연속 숫자 패턴 (10자리)
    /\b(\d{10})\b/g,

    // 하이픈 포함 패턴
    /\b(\d{3}-\d{2}-\d{5})\b/g,

    // 공백 포함 패턴
    /\b(\d{3}\s\d{2}\s\d{5})\b/g,
  ];

  for (const pattern of patterns) {
    let match;
    while ((match = pattern.exec(text)) !== null) {
      const number = match[1].replace(/[-\s]/g, ''); // 하이픈, 공백 제거

      // 10자리 숫자인지 확인
      if (number.length === 10 && /^\d{10}$/.test(number)) {
        // 사업자번호 체크섬 검증
        if (isValidBusinessNumber(number)) {
          businessNumbers.push(number);
        }
      }
    }
  }

  // 중복 제거
  return [...new Set(businessNumbers)];
}

/**
 * 사업자번호 체크섬 검증
 */
function isValidBusinessNumber(number: string): boolean {
  if (number.length !== 10) return false;

  const digits = number.split('').map(Number);
  const weights = [1, 3, 7, 1, 3, 7, 1, 3, 5];

  let sum = 0;
  for (let i = 0; i < 9; i++) {
    sum += digits[i] * weights[i];
  }

  sum += Math.floor((digits[8] * 5) / 10);
  const checkDigit = (10 - (sum % 10)) % 10;

  return checkDigit === digits[9];
}

/**
 * Google 검색 결과를 시뮬레이션하는 Gemini 프롬프트
 */
export function searchBusinessNumberWithGemini(
  companyName: string,
  existingInfo: any = {}
): string | null {
  try {
    let contextInfo = '';
    if (existingInfo.website) {
      contextInfo += ` 홈페이지: ${existingInfo.website}`;
    }
    if (existingInfo.ceo) {
      contextInfo += ` 대표자: ${existingInfo.ceo}`;
    }

    const prompt = `"${companyName} 사업자번호" 검색 결과를 알려주세요.${contextInfo}

다음과 같은 정보를 찾아주세요:
- 회사명: ${companyName}
- 사업자등록번호: ?

응답 형식:
- 10자리 숫자만 (예: 1234567890)
- 확실하지 않으면 "정보 없음"`;

    // Fallback 로직 적용
    const models = ['gemini-3-pro-preview', 'gemini-3.5-flash-lite'];
    let response: GoogleAppsScript.URL_Fetch.HTTPResponse | null = null;

    for (let modelIndex = 0; modelIndex < models.length; modelIndex++) {
      const model = models[modelIndex];
      const attempts = modelIndex === 0 ? 3 : 1;

      for (let retry = 0; retry < attempts; retry++) {
        try {
          response = UrlFetchApp.fetch(
            `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent?key=${getGeminiApiKey()}`,
            {
              method: 'post',
              headers: { 'Content-Type': 'application/json' },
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
            break; // 성공
          } else if (response.getResponseCode() === 429) {
            Logger.log(`⚠️ Gemini(${model}) 할당량 초과 - fallback`);
            break; // 다음 모델로
          }
        } catch (retryError) {
          if (retry < attempts - 1) {
            Utilities.sleep(2000);
            continue;
          }
        }
      }

      if (response && response.getResponseCode() === 200) {
        break; // 성공했으면 중단
      }
    }

    if (response && response.getResponseCode() === 200) {
      const jsonResponse = JSON.parse(response.getContentText());

      // 🔒 안전한 응답 파싱 (중첩 객체 존재 여부 확인)
      if (
        jsonResponse.candidates &&
        jsonResponse.candidates.length > 0 &&
        jsonResponse.candidates[0]?.content?.parts &&
        jsonResponse.candidates[0].content.parts.length > 0 &&
        jsonResponse.candidates[0].content.parts[0]?.text
      ) {
        const result = jsonResponse.candidates[0].content.parts[0].text.trim();

        // 10자리 숫자 추출
        const numberMatch = result.match(/\b(\d{10})\b/);
        if (numberMatch && isValidBusinessNumber(numberMatch[1])) {
          Logger.log(`✅ Gemini 검색으로 사업자번호 발견: ${numberMatch[1]}`);
          return numberMatch[1];
        } else {
          Logger.log(
            `⚠️ Gemini 응답에 유효한 사업자번호 없음: "${result.substring(0, 100)}"`
          );
        }
      } else {
        Logger.log(
          `⚠️ Gemini 응답 구조 이상: ${JSON.stringify(jsonResponse).substring(0, 200)}`
        );
      }
    } else {
      Logger.log(`❌ 모든 Gemini 모델 실패`);
    }

    return null;
  } catch (error) {
    Logger.log(`❌ Gemini 검색 예외: ${error}`);
    return null;
  }
}

// Gemini API 키 가져오기 (다른 파일에서 import)
function getGeminiApiKey(): string {
  // 실제 구현에서는 constants에서 import
  return (
    PropertiesService.getScriptProperties().getProperty('GEMINI_API_KEY') || ''
  );
}

/**
 * 사업자번호 추출 기능 테스트 (영어 패턴 포함)
 */
export function testBusinessNumberExtraction(): void {
  const testHTML = `
    <html>
    <body>
      <p>Company Registration Number : 872-87-01915</p>
      <p>사업자등록번호: 123-45-67890</p>
      <p>Business Number: 9876543210</p>
      <p>Registration Number : 555-44-33333</p>
      <div>CompanyRegistrationNumber:111-22-33333</div>
      <span>Business Registration Number   :   444-55-66666</span>
    </body>
    </html>
  `;

  Logger.log('🧪 사업자번호 추출 테스트 시작');
  const result = extractBusinessNumberFromHTMLText(testHTML, 'Test Company');

  if (result) {
    Logger.log(`✅ 테스트 성공: 추출된 사업자번호 = ${result}`);
  } else {
    Logger.log('❌ 테스트 실패: 사업자번호를 찾을 수 없음');
  }

  // 개별 패턴 테스트 (다양한 공백 패턴 포함)
  const testTexts = [
    'Company Registration Number : 872-87-01915',
    'CompanyRegistrationNumber:872-87-01915',
    'Business Registration Number   :   1234567890',
    'Registration Number : 555-44-33333',
    'Business Number: 9876543210',
    '사업자등록번호: 123-45-67890',
  ];

  testTexts.forEach((text, index) => {
    const numbers = extractBusinessNumbersFromText(text);
    Logger.log(
      `테스트 ${index + 1}: "${text}" → ${numbers.join(', ') || '없음'}`
    );
  });
}
