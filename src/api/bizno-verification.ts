/**
 * bizno.net 직접 접근을 통한 사업자번호 역검증 모듈
 */

/**
 * bizno.net에서 직접 사업자번호 검증
 */
export function verifyBusinessNumberDirectly(
  businessNumber: string,
  expectedCompanyName: string
): boolean {
  try {
    Logger.log(`🔍 bizno.net 직접 검증 시작: ${businessNumber}`);

    // bizno.net에서 직접 회사 정보 조회
    const companyInfo = fetchCompanyInfoFromBizno(businessNumber);

    if (!companyInfo) {
      Logger.log(`❌ bizno.net에서 사업자번호 ${businessNumber} 정보 없음`);
      return false;
    }

    // Gemini AI를 통한 지능적 매칭
    const isMatch = isCompanyMatchUsingGemini(
      expectedCompanyName,
      companyInfo.companyName,
      companyInfo.ceo
    );

    Logger.log(
      `🔍 bizno.net 직접 검증 결과: 예상="${expectedCompanyName}" vs 실제="${companyInfo.companyName}" → ${isMatch ? '일치' : '불일치'}`
    );

    return isMatch;
  } catch (error) {
    Logger.log(
      `❌ bizno.net 직접 검증 오류: ${error instanceof Error ? error.message : String(error)}`
    );
    return false;
  }
}

/**
 * bizno.net에서 회사 정보 조회
 */
function fetchCompanyInfoFromBizno(
  businessNumber: string
): { companyName: string; ceo?: string } | null {
  try {
    const cleanedNumber = businessNumber.replace(/[^0-9]/g, '');
    if (cleanedNumber.length !== 10) {
      Logger.log(`❌ 잘못된 사업자번호 형식: ${businessNumber}`);
      return null;
    }

    // bizno.net URL (가장 안정적인 article 패턴만 사용)
    const urls = [`https://bizno.net/article/${cleanedNumber}`];

    // 여러 URL을 순차적으로 시도
    let response: GoogleAppsScript.URL_Fetch.HTTPResponse | null = null;
    let responseText = '';

    for (const url of urls) {
      try {
        Logger.log(`🔍 bizno.net URL 시도: ${url}`);
        response = UrlFetchApp.fetch(url, {
          method: 'get',
          headers: {
            'User-Agent':
              'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36',
            'Accept':
              'text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8',
            'Referer': 'https://bizno.net/',
          },
          muteHttpExceptions: true,
        });

        const statusCode = response.getResponseCode();
        if (statusCode === 200) {
          responseText = response.getContentText();
          // HTML 404 페이지가 아닌지 확인 (실제 회사 정보 페이지인지 검증)
          if (
            responseText.length > 1000 &&
            !responseText.includes('404') &&
            !responseText.includes('not found') &&
            (responseText.includes('회사명') ||
              responseText.includes('대표자') ||
              responseText.includes('사업자') ||
              responseText.includes('기업정보'))
          ) {
            Logger.log(`✅ bizno.net 성공: ${url}`);
            break;
          } else {
            Logger.log(
              `❌ bizno.net 유효하지 않은 응답: ${url} (길이: ${responseText.length})`
            );
          }
        } else {
          Logger.log(`❌ bizno.net HTTP 오류: ${url} (${statusCode})`);
        }
      } catch (error) {
        Logger.log(`❌ bizno.net URL 오류: ${url} - ${error}`);
        continue;
      }
    }

    if (!response || response.getResponseCode() !== 200 || !responseText) {
      Logger.log(`❌ 모든 bizno.net URL 시도 실패`);
      return null;
    }
    Logger.log(`🔍 bizno.net 응답 길이: ${responseText.length} 문자`);

    // HTML에서 직접 파싱
    const result = parseCompanyInfoFromHTML(responseText);

    if (!result) {
      Logger.log(`❌ bizno.net에서 회사 정보 파싱 실패`);
    }

    return result;
  } catch (error) {
    Logger.log(
      `❌ bizno.net 조회 오류: ${error instanceof Error ? error.message : String(error)}`
    );
    return null;
  }
}

/**
 * HTML에서 회사 정보 파싱 (회사명 + 대표자명)
 */
function parseCompanyInfoFromHTML(
  html: string
): { companyName: string; ceo?: string } | null {
  try {
    let companyName = '';
    let ceoName = '';

    // 회사명 추출 패턴 (bizno.net 새로운 구조에 맞게 개선)
    const companyPatterns = [
      // 테이블 형태
      /<td[^>]*>상호<\/td>\s*<td[^>]*>([^<]+)<\/td>/i,
      /<th[^>]*>상호<\/th>\s*<td[^>]*>([^<]+)<\/td>/i,
      /<td[^>]*>\s*상호명?\s*<\/td>\s*<td[^>]*>([^<]+)<\/td>/i,
      /<th[^>]*>\s*상호명?\s*<\/th>\s*<td[^>]*>([^<]+)<\/td>/i,

      // div, span 형태
      /<div[^>]*class="[^"]*name[^"]*"[^>]*>([^<]+)<\/div>/i,
      /<span[^>]*class="[^"]*name[^"]*"[^>]*>([^<]+)<\/span>/i,
      /<div[^>]*class="[^"]*company[^"]*"[^>]*>([^<]+)<\/div>/i,
      /<span[^>]*class="[^"]*company[^"]*"[^>]*>([^<]+)<\/span>/i,

      // 헤딩 태그
      /<h[1-6][^>]*>([^<]*(?:주식회사|㈜|유한회사|㈲)[^<]*)<\/h[1-6]>/i,
      /<strong[^>]*>([^<]*(?:주식회사|㈜|유한회사|㈲)[^<]*)<\/strong>/i,
      /<b[^>]*>([^<]*(?:주식회사|㈜|유한회사|㈲)[^<]*)<\/b>/i,

      // JSON-LD 구조화 데이터
      /"name"\s*:\s*"([^"]+)"/i,
      /"legalName"\s*:\s*"([^"]+)"/i,

      // 메타 태그
      /<meta[^>]*property="og:title"[^>]*content="([^"]+)"/i,
      /<title[^>]*>([^<]*(?:주식회사|㈜|유한회사|㈲)[^<]*)<\/title>/i,

      // 일반 텍스트 패턴 (더 정확하게)
      /회사명\s*[:ㅡ-]\s*([^\n\r<>]+)/i,
      /상호\s*[:ㅡ-]\s*([^\n\r<>]+)/i,
    ];

    for (const pattern of companyPatterns) {
      const match = html.match(pattern);
      if (match && match[1]) {
        const extractedName = match[1].trim();
        // 유효한 회사명인지 검증
        if (
          extractedName &&
          extractedName.length > 1 &&
          isValidCompanyName(extractedName)
        ) {
          companyName = extractedName;
          Logger.log(`✅ HTML에서 회사명 추출: ${companyName}`);
          break;
        } else if (extractedName) {
          Logger.log(`⚠️ 의심스러운 회사명 패턴 무시: ${extractedName}`);
        }
      }
    }

    // 대표자명 추출 패턴 (개선된 버전)
    const ceoPatterns = [
      // 테이블 형태
      /<td[^>]*>대표자<\/td>\s*<td[^>]*>([^<]+)<\/td>/i,
      /<th[^>]*>대표자<\/th>\s*<td[^>]*>([^<]+)<\/td>/i,
      /<td[^>]*>대표이사<\/td>\s*<td[^>]*>([^<]+)<\/td>/i,
      /<th[^>]*>대표이사<\/th>\s*<td[^>]*>([^<]+)<\/td>/i,
      /<td[^>]*>\s*대표자명?\s*<\/td>\s*<td[^>]*>([^<]+)<\/td>/i,
      /<th[^>]*>\s*대표자명?\s*<\/th>\s*<td[^>]*>([^<]+)<\/td>/i,

      // div, span 형태
      /<div[^>]*class="[^"]*ceo[^"]*"[^>]*>([^<]+)<\/div>/i,
      /<span[^>]*class="[^"]*ceo[^"]*"[^>]*>([^<]+)<\/span>/i,
      /<div[^>]*class="[^"]*representative[^"]*"[^>]*>([^<]+)<\/div>/i,

      // JSON-LD 구조화 데이터
      /"ceo"\s*:\s*"([^"]+)"/i,
      /"representative"\s*:\s*"([^"]+)"/i,

      // 일반 텍스트 패턴 (더 정확하게)
      /대표자\s*[:ㅡ-]\s*([^\n\r<>]+)/i,
      /대표이사\s*[:ㅡ-]\s*([^\n\r<>]+)/i,
      /CEO\s*[:ㅡ-]\s*([^\n\r<>]+)/i,
      /사장\s*[:ㅡ-]\s*([^\n\r<>]+)/i,
    ];

    for (const pattern of ceoPatterns) {
      const match = html.match(pattern);
      if (match && match[1]) {
        const extractedCeo = match[1].trim();
        // 유효한 대표자명인지 검증
        if (
          extractedCeo &&
          extractedCeo.length > 1 &&
          isValidCeoName(extractedCeo)
        ) {
          ceoName = extractedCeo;
          Logger.log(`✅ HTML에서 대표자명 추출: ${ceoName}`);
          break;
        } else if (extractedCeo) {
          Logger.log(`⚠️ 의심스러운 대표자명 패턴 무시: ${extractedCeo}`);
        }
      }
    }

    if (!companyName) {
      Logger.log(`❌ HTML에서 회사명 추출 실패`);
      return null;
    }

    const result = { companyName, ...(ceoName && { ceo: ceoName }) };
    Logger.log(`✅ HTML 파싱 완료: ${JSON.stringify(result)}`);
    return result;
  } catch (error) {
    Logger.log(
      `❌ HTML 파싱 오류: ${error instanceof Error ? error.message : String(error)}`
    );
    return null;
  }
}

/**
 * 회사명 정규화
 */
function normalizeCompanyName(name: string): string {
  return name
    .replace(/\s+/g, '')
    .replace(/[()（）]/g, '')
    .replace(
      /(주식회사|㈜|유한회사|㈲|회사|그룹|코퍼레이션|corporation|corp|inc|ltd|co|company)/gi,
      ''
    )
    .toLowerCase();
}

/**
 * 🆕 회사명으로 비즈노에서 사업자번호를 검색하는 함수 (신뢰도 높은 검증을 위함)
 */
export function getBusinessNumberFromBiznoByCompanyName(
  companyName: string,
  ceoName?: string
): string | null {
  try {
    Logger.log(`🔍 비즈노 검색 시작: ${companyName}`);

    // Perplexity를 통해 비즈노에서 사업자번호 검색
    const PPLX_API_KEY =
      PropertiesService.getScriptProperties().getProperty('PPLX_API_KEY') || '';

    if (!PPLX_API_KEY) {
      Logger.log(`⚠️ Perplexity API 키 없음`);
      return null;
    }

    // 비즈노 전용 검색 쿼리
    let searchQuery = `"${companyName}" 사업자등록번호 site:bizno.net`;
    if (ceoName) {
      searchQuery += ` 대표이사 ${ceoName}`;
    }

    const prompt = `비즈노(bizno.net)에서 "${companyName}" 회사의 사업자등록번호를 찾아주세요.${ceoName ? ` 대표이사는 ${ceoName}입니다.` : ''}

응답 형식:
- 정확한 10자리 숫자만 반환 (예: 1234567890)
- 확실하지 않으면 "정보 없음"`;

    const response = UrlFetchApp.fetch(
      'https://api.perplexity.ai/chat/completions',
      {
        method: 'post',
        headers: {
          'Content-Type': 'application/json',
          'Authorization': 'Bearer ' + PPLX_API_KEY,
        },
        payload: JSON.stringify({
          model: 'sonar-pro',
          messages: [
            {
              role: 'system',
              content:
                '당신은 한국 기업 정보 전문가입니다. bizno.net에서 정확한 사업자등록번호만 찾아주세요.',
            },
            {
              role: 'user',
              content: prompt,
            },
          ],
          max_tokens: 50,
          temperature: 0.1,
        }),
        muteHttpExceptions: true,
      }
    );

    if (response.getResponseCode() === 200) {
      const jsonResponse = JSON.parse(response.getContentText());
      if (jsonResponse.choices && jsonResponse.choices.length > 0) {
        const result = jsonResponse.choices[0].message.content.trim();

        // 10자리 숫자 추출
        const numberMatch = result.match(/\b(\d{10})\b/);
        if (numberMatch) {
          const businessNumber = numberMatch[1];
          Logger.log(`✅ 비즈노 검색 성공: ${businessNumber}`);

          // 🔒 비즈노로 역검증
          const companyInfo = fetchCompanyInfoFromBizno(businessNumber);
          if (companyInfo) {
            Logger.log(`✅ 비즈노 역검증 성공: ${companyInfo.companyName}`);
            return businessNumber;
          } else {
            Logger.log(`⚠️ 비즈노 역검증 실패: ${businessNumber}`);
            return null;
          }
        }
      }
    } else {
      Logger.log(`⚠️ Perplexity API 오류: ${response.getResponseCode()}`);
    }

    return null;
  } catch (error) {
    Logger.log(
      `❌ 비즈노 검색 오류: ${error instanceof Error ? error.message : String(error)}`
    );
    return null;
  }
}

/**
 * 비즈노 검색 결과 파싱
 */
function parseSearchResultsFromBizno(
  html: string
): Array<{ url: string; title: string }> {
  const results: Array<{ url: string; title: string }> = [];

  try {
    // 검색 결과 링크 패턴 (다양한 비즈노 구조 지원)
    const linkPatterns = [
      // 기본 article 링크
      /<a[^>]*href="(\/article\/[^"]*)"[^>]*>([^<]*)<\/a>/g,
      // 회사 링크
      /<a[^>]*href="(\/company\/[^"]*)"[^>]*>([^<]*)<\/a>/g,
      // 검색 결과 내 다른 패턴
      /<a[^>]*href="([^"]*)"[^>]*class="[^"]*result[^"]*"[^>]*>([^<]*)<\/a>/g,
      // 일반적인 회사 정보 링크
      /<a[^>]*href="([^"]*)"[^>]*title="[^"]*회사[^"]*"[^>]*>([^<]*)<\/a>/g,
    ];

    for (const linkPattern of linkPatterns) {
      let match;
      while ((match = linkPattern.exec(html)) !== null) {
        const relativeUrl = match[1];
        const title = match[2].trim();

        if (relativeUrl && title) {
          results.push({
            url: `https://bizno.net${relativeUrl}`,
            title: title,
          });
        }
      }
    }

    Logger.log(`🔍 파싱된 검색 결과: ${results.length}개`);
    return results;
  } catch (error) {
    Logger.log(
      `❌ 검색 결과 파싱 오류: ${error instanceof Error ? error.message : String(error)}`
    );
    return [];
  }
}

/**
 * 비즈노 URL에서 사업자번호 추출
 */
function fetchBusinessNumberFromBiznoUrl(url: string): string | null {
  try {
    const response = UrlFetchApp.fetch(url, {
      method: 'get',
      headers: {
        'User-Agent':
          'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36',
        'Accept':
          'text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8',
      },
      muteHttpExceptions: true,
    });

    if (response.getResponseCode() !== 200) {
      Logger.log(`❌ 비즈노 페이지 조회 실패: ${response.getResponseCode()}`);
      return null;
    }

    const html = response.getContentText();
    const companyInfo = parseCompanyInfoFromHTML(html);

    if (companyInfo) {
      // URL에서 사업자번호 추출 (URL 패턴: /article/1234567890)
      const urlMatch = url.match(/\/article\/(\d{10})/);
      if (urlMatch) {
        Logger.log(`✅ URL에서 사업자번호 추출: ${urlMatch[1]}`);
        return urlMatch[1];
      }
    }

    return null;
  } catch (error) {
    Logger.log(
      `❌ 사업자번호 추출 오류: ${error instanceof Error ? error.message : String(error)}`
    );
    return null;
  }
}

/**
 * 비즈노 페이지에서 회사 상세정보 추출
 */
function fetchCompanyDetailFromBizno(
  url: string
): { businessNumber: string; companyName: string; ceo?: string } | null {
  try {
    const response = UrlFetchApp.fetch(url, {
      method: 'get',
      headers: {
        'User-Agent':
          'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36',
        'Accept':
          'text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8',
      },
      muteHttpExceptions: true,
    });

    if (response.getResponseCode() !== 200) {
      return null;
    }

    const html = response.getContentText();

    // URL에서 사업자번호 추출
    const urlMatch = url.match(/\/article\/(\d{10})/);
    if (!urlMatch) return null;

    const businessNumber = urlMatch[1];
    const companyInfo = parseCompanyInfoFromHTML(html);

    if (companyInfo) {
      return {
        businessNumber: businessNumber,
        companyName: companyInfo.companyName,
        ceo: companyInfo.ceo,
      };
    }

    return null;
  } catch (error) {
    Logger.log(
      `❌ 회사 상세정보 추출 오류: ${error instanceof Error ? error.message : String(error)}`
    );
    return null;
  }
}

/**
 * 대표자명 정규화
 */
function normalizeCeoName(ceoName: string): string {
  return ceoName
    .replace(/\s+/g, '')
    .replace(/[()（）]/g, '')
    .replace(/(대표이사|CEO|사장|회장)/gi, '')
    .toLowerCase()
    .trim();
}

/**
 * 회사명 유효성 검증
 */
function isValidCompanyName(name: string): boolean {
  // 의심스러운 패턴들 제거
  const suspiciousPatterns = [
    /조회/,
    /검색/,
    /사업자등록번호/,
    /^\s*$/, // 빈 문자열
    /^[^가-힣a-zA-Z0-9]+$/, // 특수문자만
    /href=/i,
    /\/>/,
    /<[^>]*>/,
    /javascript:/i,
    /onclick/i,
  ];

  for (const pattern of suspiciousPatterns) {
    if (pattern.test(name)) {
      return false;
    }
  }

  // 최소 길이 체크
  return name.length >= 2 && name.length <= 50;
}

const INVALID_CEO_PATTERNS = [
  '이미지',
  '사진',
  '로고',
  'logo',
  'image',
  'photo',
  'img',
  '대표이미지',
  '프로필',
  'profile',
  'icon',
  '아이콘',
  'banner',
  '배너',
  'thumbnail',
  '썸네일',
  'alt',
  'src',
  'http',
  'www',
  '.png',
  '.jpg',
  '.jpeg',
  '.gif',
  '.svg',
  '.webp',
  '인사말',
  '인사',
  '소개',
  '이야기',
  '메시지',
  '안내',
  '공지',
];

function isValidCeoName(name: string): boolean {
  if (!name || name.trim().length < 2) {
    return false;
  }

  const nameLower = name.toLowerCase().trim();

  for (const pattern of INVALID_CEO_PATTERNS) {
    if (nameLower.includes(pattern)) {
      return false;
    }
  }

  const suspiciousPatterns = [
    /조회/,
    /검색/,
    /이름으로/,
    /^\s*$/,
    /^[^가-힣a-zA-Z]+$/,
    /href=/i,
    /\/>/,
    /<[^>]*>/,
    /javascript:/i,
    /onclick/i,
    /^[\d\s\-_.]+$/,
  ];

  for (const pattern of suspiciousPatterns) {
    if (pattern.test(name)) {
      return false;
    }
  }

  if (name.trim().length > 20) {
    return false;
  }

  // 이름이 아닌 일반 한글 단어 블랙리스트
  const notNameWords = [
    '인사',
    '이사',
    '소개',
    '안내',
    '문의',
    '서비스',
    '제품',
    '센터',
    '담당',
    '고객',
    '상담',
    '전화',
    '번호',
    '주소',
    '정보',
    '취소',
    '확인',
    '이용',
    '약관',
    '처리',
    '방침',
    '공지',
    '사항',
    '보호',
    '개인',
    '회사',
    '주식',
    '법인',
  ];
  if (notNameWords.includes(name.trim())) {
    return false;
  }

  const koreanNamePattern = /^[가-힣]{2,4}$/;
  const englishNamePattern = /^[a-zA-Z\s]{2,20}$/;

  return koreanNamePattern.test(name) || englishNamePattern.test(name);
}

function isCeoNameMatch(csvName: string, biznoName: string): boolean {
  if (!csvName || !biznoName) {
    return false;
  }

  const csvClean = csvName.trim().replace(/\s/g, '');
  const biznoClean = biznoName.trim().replace(/\s/g, '');

  if (csvClean === biznoClean) {
    return true;
  }

  if (csvClean.includes(biznoClean) || biznoClean.includes(csvClean)) {
    return true;
  }

  if (csvClean.length >= 2 && biznoClean.length >= 2) {
    if (csvClean[0] === biznoClean[0]) {
      return true;
    }
  }

  return false;
}

export function getCeoNameFromBizno(
  businessNumber: string,
  expectedCompanyName?: string
): string | null {
  try {
    const cleanedNumber = businessNumber.replace(/[^0-9]/g, '');
    if (cleanedNumber.length !== 10) {
      Logger.log(`❌ 잘못된 사업자번호 형식: ${businessNumber}`);
      return null;
    }

    const companyInfo = fetchCompanyInfoFromBizno(cleanedNumber);

    if (!companyInfo) {
      Logger.log(`❌ 비즈노에서 회사 정보 없음: ${cleanedNumber}`);
      return null;
    }

    if (expectedCompanyName && companyInfo.companyName) {
      const normalizedExpected = normalizeCompanyName(expectedCompanyName);
      const normalizedActual = normalizeCompanyName(companyInfo.companyName);

      const isMatch =
        normalizedExpected.includes(normalizedActual) ||
        normalizedActual.includes(normalizedExpected) ||
        calculateNameSimilarity(normalizedExpected, normalizedActual) > 0.5;

      if (!isMatch) {
        Logger.log(
          `❌ 비즈노 회사명 불일치: CSV='${expectedCompanyName}' vs 비즈노='${companyInfo.companyName}'`
        );
        return null;
      }
      Logger.log(
        `✅ 회사명 검증 통과: '${expectedCompanyName}' ≈ '${companyInfo.companyName}'`
      );
    }

    if (companyInfo.ceo && isValidCeoName(companyInfo.ceo)) {
      Logger.log(
        `💼 비즈노 대표자명 조회 성공: ${companyInfo.companyName} - ${companyInfo.ceo}`
      );
      return companyInfo.ceo;
    }

    Logger.log(`⚠️ 비즈노에서 유효한 대표자명 없음: ${cleanedNumber}`);
    return null;
  } catch (error) {
    Logger.log(
      `❌ 비즈노 대표자명 조회 오류: ${error instanceof Error ? error.message : String(error)}`
    );
    return null;
  }
}

export function getVerifiedCeoName(
  csvCeoName: string,
  businessNumber: string,
  companyName: string
): string {
  const csvValid = isValidCeoName(csvCeoName);

  let biznoName: string | null = null;
  if (businessNumber) {
    biznoName = getCeoNameFromBizno(businessNumber, companyName);
  }

  if (csvValid && biznoName) {
    if (isCeoNameMatch(csvCeoName, biznoName)) {
      Logger.log(
        `✅ 대표자명 검증 통과: CSV='${csvCeoName}' ≈ 비즈노='${biznoName}'`
      );
      return csvCeoName;
    } else {
      Logger.log(
        `❌ 대표자명 불일치: CSV='${csvCeoName}' vs 비즈노='${biznoName}' → 비즈노 값 사용`
      );
      return biznoName;
    }
  }

  if (csvValid && !biznoName) {
    Logger.log(
      `⚠️ 대표자명 검증 불가 (비즈노 조회 실패): '${csvCeoName}' 그대로 사용`
    );
    return csvCeoName;
  }

  if (!csvValid && biznoName) {
    Logger.log(
      `🔄 비정상 대표자명 '${csvCeoName}' → 비즈노 대표자명 '${biznoName}' 사용`
    );
    return biznoName;
  }

  if (csvCeoName) {
    Logger.log(
      `⚠️ 대표자명 조회 실패: CSV='${csvCeoName}' (비정상), 비즈노도 없음`
    );
  }
  return '';
}

/**
 * Gemini AI를 사용한 회사명 매칭 판단
 */
function isCompanyMatchUsingGemini(
  expectedCompanyName: string,
  actualCompanyName: string,
  ceoName?: string
): boolean {
  try {
    const apiKey =
      PropertiesService.getScriptProperties().getProperty('GEMINI_API_KEY');
    if (!apiKey) {
      Logger.log('❌ GEMINI_API_KEY 없음 - 기존 로직 사용');
      return fallbackMatching(expectedCompanyName, actualCompanyName);
    }

    const prompt = `두 회사명이 같은 회사인지 판단해주세요.

예상 회사명: "${expectedCompanyName}"
실제 회사명: "${actualCompanyName}"
${ceoName ? `대표자명: "${ceoName}"` : ''}

판단 기준:
1. 예상 회사명의 핵심 단어가 실제 회사명에 포함되어 있는지
2. 실제 회사명에 "주식회사", "(주)", "㈜", "유한회사", "(유)", "Co.,Ltd", "Inc", "Corp" 등 법인 형태가 추가되어 있어도 같은 회사로 판단
3. 영문명과 한글명의 차이도 같은 회사로 판단 (예: "트레블월렛" vs "트래블월렛")
4. 괄호 안에 영문명, 약어, 법인형태 약어가 추가된 경우도 같은 회사로 판단 (예: "에이지엘" vs "에이지엘(AGL)", "벳칭" vs "벳칭(주)")
5. 대표자명이 제공된 경우 이것도 고려
6. 단순한 오타나 표기 차이는 같은 회사로 판단

예시:
- "트레블월렛" vs "주식회사트래블월렛" → YES (법인 형태 추가)
- "에이지엘" vs "에이지엘(AGL)" → YES (괄호 안 영문명 추가)
- "벳칭" vs "벳칭(주)" → YES (괄호 안 법인형태 약어 추가)
- "삼성전자" vs "삼성전자주식회사" → YES (법인 형태 추가)
- "네이버" vs "네이버 주식회사" → YES (법인 형태 추가)
- "카카오" vs "카카오(Kakao)" → YES (괄호 안 영문명 추가)
- "LG전자" vs "LG전자(유)" → YES (괄호 안 법인형태 약어 추가)

응답은 반드시 "YES" 또는 "NO"로만 답변해주세요.`;

    // Fallback 로직 적용
    const models = ['gemini-3-pro-preview', 'gemini-3.5-flash-lite'];
    let response: GoogleAppsScript.URL_Fetch.HTTPResponse | null = null;

    for (let modelIndex = 0; modelIndex < models.length; modelIndex++) {
      const model = models[modelIndex];
      const attempts = modelIndex === 0 ? 3 : 1;

      for (let retry = 0; retry < attempts; retry++) {
        try {
          response = UrlFetchApp.fetch(
            `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent?key=${apiKey}`,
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
      Logger.log(`❌ 모든 Gemini 모델 실패 - fallback 매칭 사용`);
      return fallbackMatching(expectedCompanyName, actualCompanyName);
    }

    const result = JSON.parse(response.getContentText());
    Logger.log(`🤖 Gemini AI 전체 응답: ${JSON.stringify(result)}`);

    const answer = result.candidates?.[0]?.content?.parts?.[0]?.text
      ?.trim()
      .toUpperCase();

    Logger.log(`🤖 Gemini AI 원본 응답: "${answer}"`);

    // Gemini가 NO라고 답해도 fallback 로직으로 재검증
    const isMatch =
      answer === 'YES' ||
      fallbackMatching(expectedCompanyName, actualCompanyName);

    Logger.log(
      `🤖 Gemini AI 판단: "${expectedCompanyName}" vs "${actualCompanyName}" → ${answer === 'YES' ? 'YES' : 'NO'} (최종: ${isMatch ? 'YES' : 'NO'})`
    );

    return isMatch;
  } catch (error) {
    Logger.log(
      `❌ Gemini AI 호출 오류: ${error instanceof Error ? error.message : String(error)}`
    );
    return fallbackMatching(expectedCompanyName, actualCompanyName);
  }
}

/**
 * Gemini AI 실패시 폴백 매칭 로직
 */
function fallbackMatching(
  expectedCompanyName: string,
  actualCompanyName: string
): boolean {
  const normalizedActual = normalizeCompanyName(actualCompanyName);
  const normalizedExpected = normalizeCompanyName(expectedCompanyName);

  return (
    normalizedActual.includes(normalizedExpected) ||
    normalizedExpected.includes(normalizedActual) ||
    calculateNameSimilarity(normalizedActual, normalizedExpected) > 0.7
  );
}

/**
 * 회사명 유사도 계산 (레벤슈타인 거리 기반)
 */
function calculateNameSimilarity(str1: string, str2: string): number {
  if (str1 === str2) return 1.0;
  if (str1.length === 0 || str2.length === 0) return 0.0;

  const matrix: number[][] = [];

  // 초기화
  for (let i = 0; i <= str1.length; i++) {
    matrix[i] = [i];
  }
  for (let j = 0; j <= str2.length; j++) {
    matrix[0][j] = j;
  }

  // 동적 계획법
  for (let i = 1; i <= str1.length; i++) {
    for (let j = 1; j <= str2.length; j++) {
      const cost = str1[i - 1] === str2[j - 1] ? 0 : 1;
      matrix[i][j] = Math.min(
        matrix[i - 1][j] + 1, // 삭제
        matrix[i][j - 1] + 1, // 삽입
        matrix[i - 1][j - 1] + cost // 교체
      );
    }
  }

  const distance = matrix[str1.length][str2.length];
  const maxLength = Math.max(str1.length, str2.length);
  return 1.0 - distance / maxLength;
}

/**
 * 외부 시트와 bizno.net을 결합한 역검증 (개선된 버전)
 */
export function verifyBusinessNumberWithMultipleSources(
  businessNumber: string,
  expectedCompanyName: string,
  ceoName?: string
): boolean {
  try {
    Logger.log(`🔍 다중 소스 역검증 시작: ${businessNumber}`);

    // 1. 회사명으로 비즈노 검색하여 사업자번호 획득 (더 신뢰도 높음)
    Logger.log(`🔍 1단계: 회사명으로 비즈노 검색 - "${expectedCompanyName}"`);
    const biznoSearchResult = getBusinessNumberFromBiznoByCompanyName(
      expectedCompanyName,
      ceoName
    );

    if (biznoSearchResult === businessNumber) {
      Logger.log(
        `✅ 비즈노 회사명 검색으로 사업자번호 일치 확인: ${biznoSearchResult}`
      );
      return true;
    }

    // 2. bizno.net 직접 검증 (Gemini AI 매칭)
    Logger.log(`🔍 2단계: 사업자번호로 비즈노 직접 검증 (Gemini AI 매칭)`);
    const biznoResult = verifyBusinessNumberDirectly(
      businessNumber,
      expectedCompanyName
    );
    if (biznoResult) {
      Logger.log(`✅ bizno.net 직접 검증 성공`);
      return true;
    } else {
      Logger.log(
        `⚠️ bizno.net 직접 검증에서 정확한 매칭 실패 - 다음 단계로 진행`
      );
    }

    // 3. 외부 시트에서 검증
    Logger.log(`🔍 3단계: 외부 시트에서 역검증 시도`);
    const sheetResult = verifyWithExternalSheet(
      businessNumber,
      expectedCompanyName
    );
    if (sheetResult) {
      Logger.log(`✅ 외부 시트 역검증 성공`);
      return true;
    }

    Logger.log(`❌ 모든 역검증 방법 실패`);
    return false;
  } catch (error) {
    Logger.log(
      `❌ 다중 소스 역검증 오류: ${error instanceof Error ? error.message : String(error)}`
    );
    return false;
  }
}

/**
 * 외부 시트를 통한 역검증
 */
function verifyWithExternalSheet(
  businessNumber: string,
  expectedCompanyName: string
): boolean {
  try {
    const EXTERNAL_SHEET_ID = '14o4DqzWVj7eJLsna-ysvWOMETlLpJI9sgTYH8a-xUy4';
    const SHEET_NAME = 'main';
    const RANGE = 'B:C'; // B열: 사업자번호, C열: 회사명

    const url = `https://sheets.googleapis.com/v4/spreadsheets/${EXTERNAL_SHEET_ID}/values/${SHEET_NAME}!${RANGE}?key=${PropertiesService.getScriptProperties().getProperty('GEMINI_API_KEY')}`;

    const response = UrlFetchApp.fetch(url, {
      method: 'get',
      muteHttpExceptions: true,
    });

    if (response.getResponseCode() !== 200) {
      Logger.log(`❌ 외부 시트 API 호출 실패: ${response.getResponseCode()}`);
      return false;
    }

    const data = JSON.parse(response.getContentText());
    const rows = data.values || [];

    const cleanedSearchNumber = businessNumber.replace(/[^0-9]/g, '');

    // 시트에서 사업자번호 검색
    for (let i = 1; i < rows.length; i++) {
      const row = rows[i];
      if (!row || row.length < 2) continue;

      const sheetBusinessNumber = row[0]
        ?.toString()
        .trim()
        .replace(/[^0-9]/g, '');
      const sheetCompanyName = row[1]?.toString().trim();

      if (!sheetBusinessNumber || !sheetCompanyName) continue;

      // 사업자번호 일치 확인
      if (sheetBusinessNumber === cleanedSearchNumber) {
        // Gemini AI를 통한 회사명 매칭
        const isMatch = isCompanyMatchUsingGemini(
          expectedCompanyName,
          sheetCompanyName
        );

        Logger.log(
          `🔍 외부 시트 역검증: 예상="${expectedCompanyName}" vs 시트="${sheetCompanyName}" → ${isMatch ? '일치' : '불일치'}`
        );

        return isMatch;
      }
    }

    Logger.log(`❌ 외부 시트에서 사업자번호 ${businessNumber} 미발견`);
    return false;
  } catch (error) {
    Logger.log(
      `❌ 외부 시트 역검증 오류: ${error instanceof Error ? error.message : String(error)}`
    );
    return false;
  }
}
