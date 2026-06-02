/**
 * 웹사이트 URL 검증 모듈
 * 만료되었거나 신뢰할 수 없는 사이트를 필터링
 */

/**
 * 웹사이트 URL의 유효성과 신뢰성을 검증
 */
export function validateWebsiteUrl(
  url: string,
  companyName: string
): { isValid: boolean; reason?: string } {
  try {
    Logger.log(`🔍 웹사이트 URL 검증 시작: ${url}`);

    // 1. 기본 URL 형식 검증
    const basicValidation = validateBasicUrlFormat(url);
    if (!basicValidation.isValid) {
      return basicValidation;
    }

    // 2. 블랙리스트 도메인 검사
    const blacklistCheck = checkBlacklistedDomains(url);
    if (!blacklistCheck.isValid) {
      return blacklistCheck;
    }

    // 3. 사이트 접근 가능성 및 콘텐츠 검증
    const accessibilityCheck = checkWebsiteAccessibility(url, companyName);
    if (!accessibilityCheck.isValid) {
      return accessibilityCheck;
    }

    Logger.log(`✅ 웹사이트 URL 검증 통과: ${url}`);
    return { isValid: true };
  } catch (error) {
    Logger.log(
      `❌ 웹사이트 검증 오류: ${error instanceof Error ? error.message : String(error)}`
    );
    return { isValid: false, reason: '검증 중 오류 발생' };
  }
}

/**
 * 기본 URL 형식 검증
 */
function validateBasicUrlFormat(url: string): {
  isValid: boolean;
  reason?: string;
} {
  // 빈 값 체크
  if (!url || typeof url !== 'string') {
    return { isValid: false, reason: '빈 URL' };
  }

  // HTTP/HTTPS 프로토콜 체크
  if (!url.startsWith('http://') && !url.startsWith('https://')) {
    return { isValid: false, reason: 'HTTP/HTTPS 프로토콜이 아님' };
  }

  // 도메인 존재 여부
  if (!url.includes('.') || url.length < 10) {
    return { isValid: false, reason: '유효하지 않은 도메인 형식' };
  }

  // IP 주소 형태 필터링 (일반적으로 기업 홈페이지는 도메인 사용)
  const ipPattern = /^https?:\/\/\d{1,3}\.\d{1,3}\.\d{1,3}\.\d{1,3}/;
  if (ipPattern.test(url)) {
    return { isValid: false, reason: 'IP 주소 형태의 URL' };
  }

  return { isValid: true };
}

/**
 * 블랙리스트 도메인 검사
 */
function checkBlacklistedDomains(url: string): {
  isValid: boolean;
  reason?: string;
} {
  const blacklistedDomains = [
    // 파킹/만료 도메인 서비스
    'sedo.com',
    'parkingcrew.net',
    'bodis.com',
    'sedoparking.com',
    'namefind.com',

    // 임시/테스트 사이트
    'example.com',
    'test.com',
    'localhost',
    'example.org',
    'example.net',

    // 소셜미디어 (공식 홈페이지가 아님)
    'facebook.com',
    'instagram.com',
    'twitter.com',
    'linkedin.com',
    'youtube.com',
    'blog.naver.com',
    'cafe.naver.com',

    // 쇼핑몰 플랫폼 (자체 홈페이지가 아님)
    'smartstore.naver.com',
    'coupang.com',
    '11st.co.kr',
    'gmarket.co.kr',

    // 온라인 빌더 서비스
    'wix.com',
    'weebly.com',
    'wordpress.com',
    'blogspot.com',
    'github.io',

    // 기타 신뢰할 수 없는 도메인
    'bit.ly',
    'tinyurl.com',
    'short.link',
  ];

  const domain = extractDomainFromUrl(url).toLowerCase();

  for (const blacklisted of blacklistedDomains) {
    if (domain.includes(blacklisted)) {
      Logger.log(`❌ 블랙리스트 도메인 감지: ${blacklisted}`);
      return {
        isValid: false,
        reason: `신뢰할 수 없는 도메인: ${blacklisted}`,
      };
    }
  }

  return { isValid: true };
}

/**
 * 웹사이트 접근 가능성 및 콘텐츠 검증 (개선된 버전 - 덜 엄격함)
 */
function checkWebsiteAccessibility(
  url: string,
  companyName: string
): { isValid: boolean; reason?: string } {
  try {
    Logger.log(`🔍 웹사이트 접근성 검사: ${url}`);

    const response = UrlFetchApp.fetch(url, {
      method: 'get',
      headers: {
        'User-Agent':
          'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36',
        'Accept':
          'text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8',
      },
      muteHttpExceptions: true,
      followRedirects: true,
    });

    const statusCode = response.getResponseCode();
    const contentText = response.getContentText();

    // HTTP 상태 코드 검사 (더 관대하게)
    if (statusCode >= 500) {
      Logger.log(`❌ 서버 오류: ${statusCode}`);
      return { isValid: false, reason: `서버 오류 (${statusCode})` };
    }

    // 4xx 오류도 일부는 허용 (403, 401 등은 사이트가 존재할 수 있음)
    if (statusCode === 404) {
      Logger.log(`❌ 페이지를 찾을 수 없음: ${statusCode}`);
      return { isValid: false, reason: '페이지를 찾을 수 없음' };
    }

    // 리다이렉션 후 최종 URL 검사
    const headers = response.getHeaders() as { [key: string]: string };
    const finalUrl = headers['location'] || url;
    const blacklistCheck = checkBlacklistedDomains(finalUrl);
    if (!blacklistCheck.isValid) {
      return {
        isValid: false,
        reason: `리다이렉션된 ${blacklistCheck.reason}`,
      };
    }

    // 만료/파킹 페이지 감지 (더 관대하게)
    const expiredCheck = detectExpiredOrParkedSite(contentText);
    if (!expiredCheck.isValid) {
      Logger.log(`⚠️ ${expiredCheck.reason} - 그래도 진행`);
      // 만료/파킹 페이지로 의심되어도 일단 통과시킴 (false positive 방지)
    }

    // 회사명 관련성 검사는 로그만 남기고 통과
    const relevanceCheck = checkCompanyRelevance(contentText, companyName);
    if (!relevanceCheck.isValid) {
      Logger.log(
        `⚠️ 회사명 관련성 낮음 - 그래도 진행: ${relevanceCheck.reason}`
      );
    }

    Logger.log(`✅ 웹사이트 접근성 검사 통과`);
    return { isValid: true };
  } catch (error) {
    Logger.log(
      `⚠️ 웹사이트 접근 실패하지만 URL은 유효할 수 있음: ${error instanceof Error ? error.message : String(error)}`
    );
    // 접근 실패해도 URL 형식이 맞으면 통과시킴
    return { isValid: true };
  }
}

/**
 * 만료되거나 파킹된 사이트 감지 (개선된 버전 - 덜 엄격함)
 */
function detectExpiredOrParkedSite(htmlContent: string): {
  isValid: boolean;
  reason?: string;
} {
  if (!htmlContent) {
    return { isValid: true }; // 콘텐츠가 없어도 일단 통과
  }

  const lowerContent = htmlContent.toLowerCase();

  // 확실한 만료/파킹 페이지 키워드만 체크
  const definiteExpiredKeywords = [
    'domain expired',
    'domain has expired',
    'this domain may be for sale',
    'domain parking',
    'parked domain',
    'buy this domain',
    '도메인 만료',
    '도메인 판매',
    'sedo parking',
    'namecheap parking',
    'godaddy parking',
  ];

  for (const keyword of definiteExpiredKeywords) {
    if (lowerContent.includes(keyword)) {
      Logger.log(`❌ 확실한 만료/파킹 사이트 감지: ${keyword}`);
      return { isValid: false, reason: '만료되거나 파킹된 도메인' };
    }
  }

  // 명확한 에러 페이지만 감지 (under construction, coming soon 제거)
  const definiteErrorKeywords = [
    '404 error',
    'site not found',
    'website not found',
  ];

  for (const keyword of definiteErrorKeywords) {
    if (lowerContent.includes(keyword)) {
      Logger.log(`❌ 명확한 오류 페이지 감지: ${keyword}`);
      return { isValid: false, reason: '사용할 수 없는 웹사이트' };
    }
  }

  // 콘텐츠 길이 체크를 더 관대하게 (100자로 줄임)
  if (htmlContent.length < 100) {
    Logger.log(
      `⚠️ 매우 짧은 콘텐츠: ${htmlContent.length} chars - 그래도 진행`
    );
    return { isValid: false, reason: '매우 짧은 콘텐츠' };
  }

  return { isValid: true };
}

/**
 * 회사명과의 관련성 검사
 */
function checkCompanyRelevance(
  htmlContent: string,
  companyName: string
): { isValid: boolean; reason?: string } {
  if (!companyName) {
    return { isValid: true }; // 회사명이 없으면 검사 생략
  }

  const normalizedContent = htmlContent.toLowerCase();
  const normalizedCompany = companyName
    .replace(/\s+/g, '')
    .replace(/[()（）]/g, '')
    .replace(
      /(주식회사|㈜|유한회사|㈲|회사|그룹|코퍼레이션|corporation|corp|inc|ltd|co|company)/gi,
      ''
    )
    .toLowerCase();

  // 회사명의 핵심 키워드가 포함되어 있는지 확인
  const companyKeywords = normalizedCompany
    .split('')
    .filter(char => char.length > 0);
  const minMatches = Math.max(2, Math.floor(companyKeywords.length * 0.3)); // 최소 30% 매칭

  let matches = 0;
  for (const keyword of companyKeywords) {
    if (normalizedContent.includes(keyword)) {
      matches++;
    }
  }

  if (matches < minMatches) {
    return {
      isValid: false,
      reason: `회사명 관련성 부족 (${matches}/${minMatches})`,
    };
  }

  return { isValid: true };
}

/**
 * URL에서 도메인 추출
 */
function extractDomainFromUrl(url: string): string {
  try {
    // protocol 제거
    const withoutProtocol = url.replace(/^https?:\/\//, '');
    // path 제거
    const domainWithPort = withoutProtocol.split('/')[0];
    // port 제거
    const domain = domainWithPort.split(':')[0];
    return domain;
  } catch (error) {
    Logger.log(
      `❌ 도메인 추출 오류: ${error instanceof Error ? error.message : String(error)}`
    );
    return '';
  }
}

/**
 * 간단한 URL 유효성 검사 (기존 함수와의 호환성 유지)
 */
export function isValidWebsiteUrl(url: string): boolean {
  const validation = validateBasicUrlFormat(url);
  return validation.isValid;
}
