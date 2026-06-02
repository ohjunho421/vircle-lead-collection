import { PPLX_API_KEY } from '../config/constants';
import {
  verifyBusinessNumberWithMultipleSources,
  verifyBusinessNumberDirectly,
} from '../api/bizno-verification';
import { validateWebsiteUrl } from '../api/website-validator';

const CACHE_PREFIX = 'company_';
const CACHE_EXPIRATION = 21600;

export function getCachedCompanyData(
  companyName: string
): Record<string, string> | null {
  try {
    const cache = CacheService.getScriptCache();
    const key = CACHE_PREFIX + normalizeCompanyNameForCache(companyName);
    const cached = cache.get(key);
    if (cached) {
      Logger.log(`⚡ 캐시 히트: ${companyName}`);
      return JSON.parse(cached);
    }
  } catch (e) {
    Logger.log(`캐시 읽기 오류: ${(e as Error).message}`);
  }
  return null;
}

export function setCachedCompanyData(
  companyName: string,
  data: Record<string, string | null>
): void {
  try {
    const cache = CacheService.getScriptCache();
    const key = CACHE_PREFIX + normalizeCompanyNameForCache(companyName);
    const filteredData: Record<string, string> = {};
    for (const [k, v] of Object.entries(data)) {
      if (v && v !== '정보 없음' && v !== '이메일 정보 없음') {
        filteredData[k] = v;
      }
    }
    if (Object.keys(filteredData).length > 0) {
      cache.put(key, JSON.stringify(filteredData), CACHE_EXPIRATION);
      Logger.log(
        `💾 캐시 저장: ${companyName} (${Object.keys(filteredData).length}개 필드)`
      );
    }
  } catch (e) {
    Logger.log(`캐시 저장 오류: ${(e as Error).message}`);
  }
}

export function updateCachedCompanyData(
  companyName: string,
  newData: Record<string, string | null>
): void {
  const existing = getCachedCompanyData(companyName) || {};
  for (const [k, v] of Object.entries(newData)) {
    if (v && v !== '정보 없음' && v !== '이메일 정보 없음') {
      existing[k] = v;
    }
  }
  setCachedCompanyData(companyName, existing);
}

function normalizeCompanyNameForCache(name: string): string {
  return name
    .replace(/\s*\(주\)|\(유\)|주식회사|유한회사|\u321c|\u321c\s*/gi, '')
    .replace(/\s+/g, '')
    .toLowerCase();
}

/**
 * 공통 결과 정제 함수 - 모든 셀에서 불필요한 내용 제거
 */

export function cleanResult(result: string): string {
  if (!result || typeof result !== 'string') {
    return result;
  } // 1. 대괄호 주석 제거: [1], [2], [참고], [출처] 등

  result = result.replace(/\[.*?\]/g, ''); // 2. 소괄호 주석 제거: (주), (참고), (출처: xxx) 등
  result = result.replace(/\([^)]*(?:주|참고|출처|source|ref)[^)]*\)/gi, ''); // 3. 상용구 텍스트 제거
  result = result.replace(/^(출처|참고|source|reference):\s*/gi, '');
  result = result.replace(/\s*(출처|참고|source|reference):.*$/gi, ''); // 4. 연속된 공백 정리
  result = result.replace(/\s+/g, ' '); // 5. 앞뒤 공백 제거
  result = result.trim();

  return result;
}

/**
 * 🆕 문자열 유사도 계산 함수 (간단한 레벤슈타인 거리 기반)
 */
export function calculateStringSimilarity(str1: string, str2: string): number {
  if (!str1 || !str2) return 0;

  const longer = str1.length > str2.length ? str1 : str2;
  const shorter = str1.length > str2.length ? str2 : str1;

  if (longer.length === 0) return 1.0;

  const distance = levenshteinDistance(longer, shorter);
  return (longer.length - distance) / longer.length;
}

/**
 * 🔢 레벤슈타인 거리 계산
 */
export function levenshteinDistance(str1: string, str2: string): number {
  const matrix = [];

  for (let i = 0; i <= str2.length; i++) {
    matrix[i] = [i];
  }

  for (let j = 0; j <= str1.length; j++) {
    matrix[0][j] = j;
  }

  for (let i = 1; i <= str2.length; i++) {
    for (let j = 1; j <= str1.length; j++) {
      if (str2.charAt(i - 1) === str1.charAt(j - 1)) {
        matrix[i][j] = matrix[i - 1][j - 1];
      } else {
        matrix[i][j] = Math.min(
          matrix[i - 1][j - 1] + 1,
          matrix[i][j - 1] + 1,
          matrix[i - 1][j] + 1
        );
      }
    }
  }

  return matrix[str2.length][str1.length];
}

/**
 * 🚀 레이트 리밋 최적화 함수
 */
export function rateLimit(milliseconds: number): void {
  Utilities.sleep(milliseconds);
}

/**
 * 🆕 A열 기준으로 마지막 데이터가 있는 행을 찾는 함수
 */
export function findLastRowWithCompanyName(
  sheet: GoogleAppsScript.Spreadsheet.Sheet
): number {
  const companyColumn = sheet.getRange('A:A').getValues();
  let lastRow = 1; // 헤더 행

  for (let i = 1; i < companyColumn.length; i++) {
    // i=1부터 시작 (헤더 제외)
    const cellValue = companyColumn[i][0];
    if (cellValue && cellValue.toString().trim() !== '') {
      lastRow = i + 1; // 0-based에서 1-based로 변환
    } else {
      // 연속으로 10개 행이 비어있으면 데이터 끝으로 간주
      let emptyCount = 0;
      for (let j = i; j < Math.min(i + 10, companyColumn.length); j++) {
        if (
          !companyColumn[j][0] ||
          companyColumn[j][0].toString().trim() === ''
        ) {
          emptyCount++;
        }
      }
      if (emptyCount >= 10) {
        break;
      }
    }
  }

  Logger.log(`A열 마지막 데이터 행: ${lastRow}`);
  return lastRow;
}
/**
 * 🚀 간단하고 효과적인 이메일 추출 함수 - HTML 전체에서 @ 패턴 검색
 */
export function extractEmailsFromText(text: string): string[] {
  const emails = new Set<string>();

  Logger.log(`🔍 HTML 전체에서 @ 패턴으로 이메일 검색 시작`);

  // 🎯 1. HTML 텍스트에서 이메일 패턴 검색 (파일 확장자 제외)
  const emailPattern = /\b[a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,}\b/g;
  const allMatches = text.match(emailPattern) || [];

  // 파일 확장자가 포함된 것들 필터링
  const fileExtensions = [
    'png',
    'jpg',
    'jpeg',
    'gif',
    'bmp',
    'webp',
    'svg',
    'ico',
    'tiff',
    'pdf',
    'doc',
    'docx',
    'xls',
    'xlsx',
    'ppt',
    'pptx',
    'txt',
    'zip',
    'rar',
    'mp3',
    'mp4',
    'avi',
    'mov',
    'wmv',
    'flv',
    'css',
    'js',
    'html',
    'htm',
    'xml',
    'json',
    'csv',
    'sql',
    'log',
    'tmp',
    'bak',
    'exe',
    'dmg',
    'pkg',
  ];

  const foundEmails: string[] = allMatches.filter(email => {
    const parts = email.split('@');
    if (parts.length !== 2) return false;

    const [localPart, domainPart] = parts;

    // 파일 확장자로 끝나는지 확인
    const endsWithFileExtension = fileExtensions.some(ext =>
      email.toLowerCase().endsWith(`.${ext}`)
    );

    if (endsWithFileExtension) {
      Logger.log(`🚫 파일명으로 판단하여 제외: ${email}`);
      return false;
    }

    // 도메인 부분이 실제 도메인 형태인지 확인 (최소 2개 부분)
    const domainParts = domainPart.split('.');
    if (domainParts.length < 2) return false;

    // 마지막 부분이 유효한 TLD인지 확인 (2-6자리 알파벳)
    const tld = domainParts[domainParts.length - 1];
    if (!/^[a-zA-Z]{2,6}$/.test(tld)) return false;

    return true;
  });

  // 🎯 2. mailto 링크에서 이메일 추출 (href 속성에만 있는 경우 대비)
  const mailtoPattern = /href\s*=\s*["']mailto:([^"']+)["']/gi;
  let mailtoMatch;
  while ((mailtoMatch = mailtoPattern.exec(text)) !== null) {
    const mailtoEmail = mailtoMatch[1].split('?')[0]; // 쿼리 파라미터 제거
    if (mailtoEmail.includes('@')) {
      foundEmails.push(mailtoEmail);
    }
  }

  Logger.log(`📧 발견된 이메일 후보: ${foundEmails.length}개`);

  // 발견된 이메일들을 정제하고 검증
  foundEmails.forEach(rawEmail => {
    const cleanEmail = cleanEmailAddress(rawEmail);
    if (cleanEmail && isValidBusinessEmail(cleanEmail)) {
      emails.add(cleanEmail);
      Logger.log(`✅ 유효한 이메일 추가: ${cleanEmail}`);
    } else {
      Logger.log(`🚫 무효한 이메일 제외: ${rawEmail}`);
    }
  });

  Logger.log(
    `📧 최종 추출된 이메일: ${emails.size}개 - ${Array.from(emails).join(', ')}`
  );
  return Array.from(emails);
}

/**

 * 🆕 유효한 비즈니스 이메일인지 확인

 */
export function isValidBusinessEmail(email: string): boolean {
  if (!email || !email.includes('@')) return false;

  const domain = email.split('@')[1];
  const localPart = email.split('@')[0];

  // 🆕 1. 혁신의 숲 관련 도메인 필터링 (무관한 사이트)
  const innovationRelatedDomains = [
    'innoforest.com',
    'innovationforest.com',
    'innovation-forest.com',
    'inno-forest.com',
  ];

  if (innovationRelatedDomains.includes(domain.toLowerCase())) {
    Logger.log(`🚫 혁신의 숲 관련 도메인 제외: ${email}`);
    return false;
  }

  // 기존 개인 이메일 서비스 제외 (한국 주요 도메인은 허용)
  const personalDomains = [
    'yahoo.com',
    'hotmail.com',
    'outlook.com',
    'live.com',
    'msn.com',
  ];

  if (personalDomains.includes(domain.toLowerCase())) {
    Logger.log(`🚫 개인 이메일 도메인 제외: ${email}`);
    return false;
  }

  // 🆕 3. 플랫폼/포털 사이트 도메인 필터링
  const platformDomains = [
    // 채용 플랫폼
    'saramin.co.kr',
    'jobkorea.co.kr',
    'wanted.co.kr',
    'rocketpunch.com',
    'jumpit.co.kr',
    'programmers.co.kr',
    'incruit.com',

    // 투자/금융 정보 플랫폼
    'fnguide.com',
    'kisrating.com',
    'nice.co.kr',
    'koreacredit.com',
    'dart.fss.or.kr',
    'krx.co.kr',

    // B2B 플랫폼/디렉토리
    'bizinfo.go.kr',
    'data.go.kr',
    'g2b.go.kr',
    'smes.go.kr',
    'businesskorea.co.kr',
    'kotra.or.kr',

    // 미디어/뉴스 사이트
    'chosun.com',
    'donga.com',
    'joongang.co.kr',
    'hani.co.kr',
    'mk.co.kr',
    'etnews.com',
    'zdnet.co.kr',

    // 기타 무관한 플랫폼
    'innoforest.com', // 혁신의 숲 명시적 추가
    'startuptoday.kr',
    'venturesquare.net',
    'platum.kr',
  ];

  if (platformDomains.includes(domain.toLowerCase())) {
    Logger.log(`🚫 플랫폼/포털 도메인 제외: ${email}`);
    return false;
  }

  // 🆕 4. 시스템/모니터링 도메인 필터링 (Sentry, Wix 시스템 등)
  const systemDomains = [
    'wixpress.com',
    'sentry.io',
    'sentry.com',
    'sentry-next.wixpress.com',
    'vercel.app',
    'herokuapp.com',
    'netlify.app',
    'azurewebsites.net',
    'cloudflare.com',
    'amazonaws.com',
  ];

  const isSystemDomain = systemDomains.some(sysDomain =>
    domain.toLowerCase().includes(sysDomain.toLowerCase())
  );

  if (isSystemDomain) {
    Logger.log(`🚫 시스템/모니터링 도메인 제외: ${email}`);
    return false;
  }

  // 🆕 5. 실제 스팸성/테스트/시스템 이메일 키워드 필터링
  const spamKeywords = [
    'no-reply',
    'noreply',
    'test',
    'example',
    'sample',
    'demo',
    'webmaster',
    'postmaster',
    'newsletter',
    'promotion',
    'donotreply',
    'bounce',
    'mailer-daemon',
    'sentry',
    'monitoring',
    'alert',
    'notification',
    'automated',
    'system',
    'daemon',
    'robot',
    'admin@',
  ];

  const hasSpamKeyword = spamKeywords.some(keyword =>
    localPart.toLowerCase().includes(keyword)
  );

  if (hasSpamKeyword) {
    Logger.log(`🚫 스팸성/시스템 키워드 포함 이메일 제외: ${email}`);
    return false;
  }

  // 🆕 6. 도메인 유효성 추가 검증
  if (!domain.includes('.') || domain.length < 4) {
    Logger.log(`🚫 유효하지 않은 도메인 형식: ${email}`);
    return false;
  }

  Logger.log(`✅ 유효한 비즈니스 이메일: ${email}`);
  return true;
}

export function isTargetCompanyEmail(
  email: string,
  targetCompanyName: string
): boolean {
  if (!isValidBusinessEmail(email)) {
    return false;
  }

  const domain = email.split('@')[1];
  const localPart = email.split('@')[0].toLowerCase();
  const normalizedCompanyName =
    normalizeCompanyName(targetCompanyName).toLowerCase();

  // 🆕 1. 일반적인 비즈니스 이메일 패턴 허용 (확장된 목록)
  const commonBusinessPrefixes = [
    'info',
    'contact',
    'help',
    'support',
    'admin',
    'sales',
    'marketing',
    'service',
    'cs',
    'inquiry',
    'hello',
    'mail',
    'office',
    'team',
    'business',
    'general',
    'main',
    'official',
    'corp',
    'company',
    'biz',
    'pr',
    'media',
  ];

  if (commonBusinessPrefixes.includes(localPart)) {
    Logger.log(`✅ 일반적인 비즈니스 이메일 패턴 허용: ${email}`);
    return true;
  }

  // 🆕 2. .co.kr, .kr, .com 도메인은 대부분 허용 (더 관대하게)
  if (
    domain.endsWith('.co.kr') ||
    domain.endsWith('.kr') ||
    domain.endsWith('.com')
  ) {
    Logger.log(`✅ 신뢰할 수 있는 도메인 허용: ${email}`);
    return true;
  }

  // 🆕 3. 회사명이 없거나 너무 짧은 경우 관대하게 처리
  if (!targetCompanyName || normalizedCompanyName.length <= 2) {
    Logger.log(`✅ 회사명 정보 부족으로 인한 관대한 허용: ${email}`);
    return true;
  }

  // 🔍 4. 회사명과 도메인의 연관성 검사 (기존 로직 유지하되 더 관대하게)
  const domainWithoutTld = domain.split('.')[0].toLowerCase();

  // 회사명의 주요 키워드 추출 (2글자 이상으로 완화)
  const companyKeywords = normalizedCompanyName
    .split(/\s+/)
    .filter(word => word.length >= 2);

  // 도메인이 회사명과 유사한지 검사
  const isDomainRelated = companyKeywords.some(
    keyword =>
      domainWithoutTld.includes(keyword) || keyword.includes(domainWithoutTld)
  );

  if (isDomainRelated) {
    Logger.log(`✅ 도메인-회사명 연관성 확인: ${email}`);
    return true;
  }

  // 🆕 5. 유사도 기준 완화 (0.2 → 0.15)
  if (normalizedCompanyName.length > 3) {
    const similarity = calculateStringSimilarity(
      normalizedCompanyName,
      domainWithoutTld
    );
    if (similarity >= 0.15) {
      Logger.log(
        `✅ 도메인-회사명 유사도 허용: ${email} (유사도: ${(similarity * 100).toFixed(1)}%)`
      );
      return true;
    } else {
      Logger.log(
        `⚠️ 도메인-회사명 유사도 낮음: ${email} (유사도: ${(similarity * 100).toFixed(1)}%)`
      );
    }
  }

  // 🆕 6. 짧은 회사명의 경우 더 관대하게 처리
  if (normalizedCompanyName.length <= 4) {
    Logger.log(`✅ 짧은 회사명으로 인한 관대한 허용: ${email}`);
    return true;
  }

  // 🆕 7. 최종 관대한 허용 - 유효한 비즈니스 이메일이면 허용
  Logger.log(`✅ 최종 관대한 허용 (유효한 비즈니스 이메일): ${email}`);
  return true;
}

export function validateEmail(
  email: string | null,
  companyName: string
): string | null {
  if (!email || email === '이메일 정보 없음') return null;

  const cleanEmail = cleanEmailAddress(email);
  return cleanEmail && isValidBusinessEmail(cleanEmail) ? cleanEmail : null;
}

/**
 * 🆕 이메일 주소 정제
 */

export function cleanEmailAddress(email: string): string | null {
  if (!email) return null;

  // HTML 태그 제거
  email = email.replace(/<[^>]*>/g, '');

  // 앞뒤 공백 제거
  email = email.trim();

  // 이메일 주소와 URL이 함께 있는 경우 이메일만 추출
  // 예: "contact@example.com https://example.com" -> "contact@example.com"
  // 예: "https://example.com contact@example.com" -> "contact@example.com"
  const emailRegex = /([a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,})/;
  const emailMatch = email.match(emailRegex);

  if (emailMatch) {
    const extractedEmail = emailMatch[1].toLowerCase();

    // 최종 검증: 유효한 이메일 형식인지 확인
    const validEmailRegex = /^[a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,}$/;
    return validEmailRegex.test(extractedEmail) ? extractedEmail : null;
  }

  return null;
}

/**
 * 🎯 개선된 최적 이메일 선택 함수 (회사명 연관성 고려)
 */
export function selectBestEmailAdvanced(
  emails: string[],
  targetCompanyName: string
) {
  if (emails.length === 1) return emails[0];

  const normalizedCompanyName =
    normalizeCompanyName(targetCompanyName).toLowerCase();

  // 우선순위 점수 계산
  const emailScores = emails.map(email => {
    let score = 0;
    const domain = email.split('@')[1];
    const localPart = email.split('@')[0];

    // 1. 우선순위 키워드 (높을수록 좋음)
    const priorityKeywords = [
      'info',
      'contact',
      'business',
      'sales',
      'inquiry',
      'hello',
      'office',
    ];

    priorityKeywords.forEach((keyword, index) => {
      if (localPart.includes(keyword)) {
        score += (priorityKeywords.length - index) * 10;
      }
    });

    // 2. 도메인과 회사명 연관성
    const domainSimilarity = calculateStringSimilarity(
      normalizedCompanyName,
      domain.split('.')[0]
    );
    score += domainSimilarity * 50;

    // 3. 한국 도메인 가산점
    if (domain.includes('.co.kr') || domain.includes('.kr')) {
      score += 20;
    }

    // 4. 짧고 간단한 local part 선호
    if (localPart.length <= 8) {
      score += 15;
    }

    return { email, score };
  });

  // 점수 순으로 정렬
  emailScores.sort((a, b) => b.score - a.score);

  Logger.log(`📊 이메일 점수:`);
  emailScores.forEach(item => {
    Logger.log(`  ${item.email}: ${item.score}점`);
  });

  return emailScores[0].email;
}

/**
 * 🆕 URL에서 회사명 추출하는 함수 (Apps Script 환경에 맞게 수정)
 * Apps Script 런타임에는 URL 클래스가 없으므로 정규식을 사용하여 파싱합니다.
 */
export function extractCompanyNameFromUrl(url: string): string {
  try {
    if (!url || typeof url !== 'string') {
      return '';
    }

    // URL에서 프로토콜(http, https)과 www.를 제거합니다.
    let domain = url.replace(/^(?:https?:\/\/)?(?:www\.)?/i, '');

    // 경로(/...)가 있다면 제거하여 호스트명만 남깁니다.
    domain = domain.split('/')[0];

    // 호스트명에서 첫 번째 '.' 이전 부분(주요 도메인)을 추출합니다.
    const mainDomain = domain.split('.')[0];

    return mainDomain;
  } catch (error) {
    Logger.log(`URL 파싱 오류: ${(error as Error).toString()}`);
    return '';
  }
}
/**
 * 회사명에서 법인 형태 등을 제거하여 정규화합니다.
 */
export function normalizeCompanyName(name: string): string {
  if (!name) return '';
  return name
    .replace(/\s*\(주\)|\(유\)|주식회사|유한회사|㈜|㈜\s*/gi, '')
    .trim();
}

export function validateServiceType(
  serviceName: string,
  companyName: string
): string | null {
  if (!serviceName || serviceName.includes('정보 없음')) {
    return null;
  }

  // 너무 일반적인 답변 필터링
  const genericTerms: string[] = [
    '온라인 서비스',
    '웹 서비스',
    '인터넷 서비스',
    '디지털 서비스',
    '플랫폼',
    '솔루션',
    '시스템',
    '기술',
    '서비스',
  ];

  if (genericTerms.some(term => serviceName === term)) {
    Logger.log(
      `너무 일반적인 서비스명 감지: "${serviceName}" → 회사명으로 대체`
    );
    return companyName;
  }

  // 회사명과 비교하여 의미있는 차이가 있는지 확인
  const normalizedCompany = normalizeCompanyName(companyName).toLowerCase();
  const normalizedService = normalizeCompanyName(serviceName).toLowerCase();

  // 완전히 동일하거나 포함관계인 경우
  if (
    normalizedCompany === normalizedService ||
    normalizedCompany.includes(normalizedService) ||
    normalizedService.includes(normalizedCompany)
  ) {
    Logger.log(`서비스명이 회사명과 유사함: "${serviceName}" → 회사명 사용`);
    return companyName;
  }

  return serviceName;
}

/**
 * 🔍 결과 검증 함수들
 */
export function validateWebsiteResults(
  results: (string | null)[],
  companyName: string
): string | null {
  const basicValidResults = results.filter(
    (result: string | null): result is string =>
      result !== null &&
      typeof result === 'string' &&
      result.startsWith('http') &&
      result.includes('.')
  );

  if (basicValidResults.length === 0) return null;

  // 🆕 각 URL에 대해 종합적인 검증 수행

  const thoroughlyValidatedResults: string[] = [];

  for (const url of basicValidResults) {
    Logger.log(`🔍 웹사이트 종합 검증: ${url}`);
    const validation = validateWebsiteUrl(url, companyName);

    if (validation.isValid) {
      thoroughlyValidatedResults.push(url);
      Logger.log(`✅ 웹사이트 검증 통과: ${url}`);
    } else {
      Logger.log(`❌ 웹사이트 검증 실패: ${validation.reason} - ${url}`);
    }
  }

  if (thoroughlyValidatedResults.length === 0) {
    Logger.log(`❌ 모든 웹사이트 URL이 검증 실패`);
    return null;
  }

  if (thoroughlyValidatedResults.length === 1) {
    return thoroughlyValidatedResults[0];
  }

  // 여러 결과가 있으면 한국 도메인 우선
  const koreanDomains = thoroughlyValidatedResults.filter(
    url => url.includes('.co.kr') || url.includes('.kr')
  );

  const finalResult =
    koreanDomains.length > 0 ? koreanDomains[0] : thoroughlyValidatedResults[0];
  Logger.log(`✅ 최종 선택된 웹사이트: ${finalResult}`);
  return finalResult;
}

export function validateServiceTypeResults(
  results: (string | null)[],
  companyName: string
): string | null {
  const validResults = results.filter(
    (result: string | null): result is string =>
      result !== null &&
      result !== '정보 없음' &&
      typeof result === 'string' &&
      result.length > 0
  );

  if (validResults.length === 0) return null;

  // 더 구체적인 결과 선택 (일반적인 용어 제외)
  const genericTerms: string[] = [
    '온라인 서비스',
    '웹 서비스',
    '인터넷 서비스',
    '디지털 서비스',
    '플랫폼',
    '솔루션',
    '시스템',
    '기술',
    '서비스',
  ];
  const specificResults = validResults.filter(
    result => !genericTerms.includes(result)
  );

  return specificResults.length > 0 ? specificResults[0] : validResults[0];
}

/**
 * 🆕 사업자등록번호 유효성 검사 및 정제 함수 (관대한 검증)
 * juno_mailmerge.js의 더 유연한 검증 로직을 적용
 */
export function validateAndCleanBusinessNumber(
  result: string,
  companyName: string
): string | null {
  if (!result || result.includes('정보 없음')) {
    return null;
  }

  // 하이픈 포함된 사업자등록번호 처리 (예: 139-87-001 -> 1398700196)
  let cleanedResult = result;
  if (result.includes('-') && result.match(/^\d{3}-\d{2}-\d{5}$/)) {
    cleanedResult = result.replace(/-/g, '');
    Logger.log(
      `🔧 하이픈 제거 (${companyName}): "${result}" -> "${cleanedResult}"`
    );
  }

  // 숫자만 추출
  const numbers = cleanedResult.replace(/[^0-9]/g, '');

  // 사업자등록번호는 10자리여야 함
  if (numbers.length !== 10) {
    Logger.log(
      `사업자등록번호 형식 오류 (${companyName}): "${result}" -> ${numbers.length}자리`
    );
    return null;
  }

  // 특정 업체 사업자번호 필터링 (채용사이트, 포털 등)
  const blockedNumbers: string[] = [
    // 채용 플랫폼
    '2208800767', // 사람인
    '1138142618', // 잡코리아
    '1208894046', // 원티드랩
    '1208831246', // 로켓펀치
    '1208881581', // 점핏
    '7728801489', // 혁신의숲
    '2118881111', // 리멤버
    '7108101686', // 스티비

    // 포털/미디어
    '1208810208', // 네이버
    '1201940072', // 카카오
    '1208869312', // 구글코리아

    // 명백히 가짜 패턴
    '0000000000',
    '1111111111',
    '1234567890',
    '9876543210',
  ];

  if (blockedNumbers.includes(numbers)) {
    Logger.log(`🚫 차단된 사업자번호 (${companyName}): ${numbers}`);
    return null;
  }

  Logger.log(`✅ 사업자등록번호 검증 통과 (${companyName}): ${numbers}`);
  return numbers;
}

/**
 * 🆕 사업자등록번호 역검증 함수 - 회사명으로 검증 (비즈노 실제 검증)
 */
export function verifyBusinessNumberWithCompany(
  businessNumber: string,
  expectedCompanyName: string,
  _ceoName?: string
): boolean {
  try {
    // 1. 기본 형식 검증
    if (
      !businessNumber ||
      businessNumber.length !== 10 ||
      !/^\d{10}$/.test(businessNumber)
    ) {
      Logger.log(`❌ 사업자번호 형식 오류: ${businessNumber}`);
      return false;
    }

    // 2. 비즈노에서 실제 검증
    Logger.log(
      `🔍 비즈노 역검증 시작: ${businessNumber} (예상: ${expectedCompanyName})`
    );

    const isValid = verifyBusinessNumberDirectly(
      businessNumber,
      expectedCompanyName
    );

    if (isValid) {
      Logger.log(
        `✅ 비즈노 역검증 성공: ${businessNumber} → ${expectedCompanyName}`
      );
      return true;
    } else {
      Logger.log(
        `❌ 비즈노 역검증 실패: ${businessNumber} ≠ ${expectedCompanyName}`
      );
      return false;
    }
  } catch (error) {
    Logger.log(`❌ 비즈노 역검증 오류: ${error}`);
    return false;
  }
}

/**
 * 🆕 사업자등록번호 역검증 함수 - 대표자명으로 검증 (기존 함수 유지)
 */
export function verifyBusinessNumberWithCEO(
  businessNumber: string,
  companyName: string,
  expectedCEO: string
): boolean {
  if (!businessNumber || !expectedCEO) {
    Logger.log(
      `❌ 역검증 파라미터 부족: businessNumber=${businessNumber}, expectedCEO=${expectedCEO}`
    );
    return false;
  }

  const prompt = `사업자등록번호 "${businessNumber}"로 등록된 회사의 대표자명을 찾아주세요.

**검색 방법:**
1. bizno.net 등 신뢰할 수 있는 기업정보 사이트에서 검색
2. 사업자등록번호 "${businessNumber}"로 정확히 검색
3. 해당 사업자번호로 등록된 회사의 현재 대표자명 확인

**응답 형식:**
- 대표자명만 반환 (예: 김철수, 이영희)
- 다른 설명 없이 이름만
- 찾을 수 없으면 "정보 없음"

**중요:** 반드시 사업자등록번호 "${businessNumber}"와 정확히 일치하는 회사의 대표자명만 반환해주세요.`;

  const systemPrompt =
    '당신은 한국 기업 정보 전문가입니다. 주어진 사업자등록번호로 정확한 대표자명을 찾아주세요.';

  try {
    const response = UrlFetchApp.fetch(
      'https://api.perplexity.ai/chat/completions',
      {
        method: 'post',
        headers: {
          'Authorization': `Bearer ${PPLX_API_KEY}`,
          'Content-Type': 'application/json',
        },
        payload: JSON.stringify({
          model: 'sonar-pro',
          messages: [
            { role: 'system', content: systemPrompt },
            { role: 'user', content: prompt },
          ],
          max_tokens: 100,
          temperature: 0.1,
        }),
      }
    );

    const data = JSON.parse(response.getContentText());
    const actualCEO = data.choices?.[0]?.message?.content?.trim();

    if (!actualCEO || actualCEO.includes('정보 없음')) {
      Logger.log(
        `❌ 역검증 오류: 사업자번호 ${businessNumber}의 대표자명을 찾을 수 없음`
      );
      return false;
    }

    // 대표자명 비교 (공백 제거 후 비교)
    const normalizedActual = actualCEO.replace(/\s+/g, '').toLowerCase();
    const normalizedExpected = expectedCEO.replace(/\s+/g, '').toLowerCase();

    const isMatch =
      normalizedActual.includes(normalizedExpected) ||
      normalizedExpected.includes(normalizedActual);

    Logger.log(
      `🔍 역검증 결과: 예상="${expectedCEO}" vs 실제="${actualCEO}" → ${isMatch ? '일치' : '불일치'}`
    );

    return isMatch;
  } catch (error) {
    Logger.log(`❌ 역검증 오류: ${error}`);
    return false;
  }
}

/**
 * 🆕 향상된 서비스 유형 검증 및 선택 함수
 * 1순위: 구체적인 서비스명
 * 2순위: 회사명 (서비스명이 부정확할 때)
 */
export function validateAndSelectServiceType(
  serviceName: string,
  companyName: string
): string {
  if (!serviceName || serviceName.includes('정보 없음')) {
    Logger.log(`❌ 서비스 유형 없음: ${companyName} → 회사명 사용`);
    return companyName;
  }

  Logger.log(
    `🔍 서비스 유형 검증: "${serviceName}" vs 회사명 "${companyName}"`
  );

  // 1단계: 너무 일반적인 답변인지 확인
  const genericTerms: string[] = [
    '온라인 서비스',
    '웹 서비스',
    '인터넷 서비스',
    '디지털 서비스',
    '플랫폼',
    '솔루션',
    '시스템',
    '기술',
    '서비스',
    '앱',
    '애플리케이션',
    '소프트웨어',
    '프로그램',
    '툴',
    '도구',
    '매체',
    '미디어',
  ];

  const isGeneric = genericTerms.some(
    term =>
      serviceName.toLowerCase().includes(term.toLowerCase()) ||
      serviceName === term
  );

  if (isGeneric) {
    Logger.log(`❌ 너무 일반적인 서비스명: "${serviceName}" → 회사명 사용`);
    return companyName;
  }

  // 2단계: 회사명과 서비스명 유사도 검사
  const normalizedCompany = normalizeCompanyName(companyName).toLowerCase();
  const normalizedService = normalizeCompanyName(serviceName).toLowerCase();

  // 완전 동일한 경우
  if (normalizedCompany === normalizedService) {
    Logger.log(`✅ 회사명과 서비스명이 동일: "${serviceName}" → 서비스명 사용`);
    return serviceName; // 동일하면 서비스명 그대로 사용
  }

  // 포함 관계 확인
  if (
    normalizedCompany.includes(normalizedService) ||
    normalizedService.includes(normalizedCompany)
  ) {
    // 길이 차이가 많이 나면 더 긴 것(구체적인 것) 사용
    const lengthDiff = Math.abs(
      normalizedCompany.length - normalizedService.length
    );
    if (lengthDiff > 3) {
      const longerName =
        normalizedCompany.length > normalizedService.length
          ? companyName
          : serviceName;
      Logger.log(`✅ 포함관계이지만 길이 차이 큼: "${longerName}" 사용`);
      return longerName;
    } else {
      Logger.log(`✅ 회사명과 서비스명 유사: "${serviceName}" → 서비스명 사용`);
      return serviceName;
    }
  }

  // 3단계: 서비스명이 회사명보다 구체적인지 확인
  const serviceSpecificKeywords: string[] = [
    // 결제/금융
    '페이',
    '결제',
    '송금',
    '지갑',
    '카드',
    '뱅킹',
    '핀테크',
    // 커머스/쇼핑
    '쇼핑',
    '마켓',
    '몰',
    '스토어',
    '배송',
    '배달',
    '택배',
    // 플랫폼/서비스
    '플랫폼',
    '매칭',
    '예약',
    '숙박',
    '여행',
    '음식',
    '게임',
    // 기술/도구
    '클라우드',
    '소프트웨어',
    'API',
    'SDK',
    '분석',
    '광고',
    // 미디어/콘텐츠
    '미디어',
    '영상',
    '음악',
    '웹툰',
    '동영상',
    '스트리밍',
  ];

  const hasSpecificKeyword = serviceSpecificKeywords.some(keyword =>
    serviceName.toLowerCase().includes(keyword)
  );

  if (hasSpecificKeyword) {
    Logger.log(`✅ 구체적인 서비스명: "${serviceName}" → 서비스명 사용`);
    return serviceName;
  }

  // 4단계: 브랜드명 패턴 확인 (회사명의 일부 + 서비스명)
  if (
    serviceName.length > companyName.length &&
    serviceName.includes(companyName)
  ) {
    Logger.log(`✅ 브랜드 확장명: "${serviceName}" → 서비스명 사용`);
    return serviceName;
  }

  // 5단계: 최종 결정 - 서비스명이 3글자 이상이고 의미있어 보이면 사용
  if (
    serviceName.length >= 3 &&
    !serviceName.includes('주식회사') &&
    !serviceName.includes('(주)')
  ) {
    Logger.log(`✅ 유효한 서비스명: "${serviceName}" → 서비스명 사용`);
    return serviceName;
  }

  // 기본값: 회사명 사용
  Logger.log(`❌ 서비스명이 부정확: "${serviceName}" → 회사명 사용`);
  return companyName;
}

export function cleanCEOName(name: string): string | null {
  if (!name || typeof name !== 'string') {
    return null;
  }

  let cleaned = name;

  cleaned = cleaned.replace(/\*\*/g, '');
  cleaned = cleaned.replace(/\*/g, '');
  cleaned = cleaned.replace(/^[-–—]+|[-–—]+$/g, '');
  cleaned = cleaned.replace(/\[.*?\]/g, '');
  cleaned = cleaned.replace(/\(.*?\)/g, '');
  cleaned = cleaned.replace(/대표이사\s?|CEO\s?|사장\s?|회장\s?|대표\s?/gi, '');
  cleaned = cleaned.replace(/[#@$%^&+=~`<>{}|\\]/g, '');
  cleaned = cleaned.replace(
    /이미지|사진|photo|image|img|icon|logo|아이콘|로고/gi,
    ''
  );
  cleaned = cleaned.replace(/\s+/g, ' ');
  cleaned = cleaned.trim();

  const invalidPatterns = [
    '정보 없음',
    '없음',
    '미확인',
    '확인불가',
    '불명',
    'N/A',
    'null',
    'undefined',
    '인사말',
    '인사',
    '소개',
    '이야기',
    '메시지',
  ];
  if (
    !cleaned ||
    cleaned.length < 2 ||
    invalidPatterns.some(p => cleaned.toLowerCase().includes(p.toLowerCase()))
  ) {
    return null;
  }

  // 이름이 아닌 일반 단어 블랙리스트
  const notNameWords = [
    '회사',
    '주식',
    '법인',
    '이미지',
    '사진',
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
  ];

  const koreanNamePattern = /^[가-힣]{2,4}$/;
  if (!koreanNamePattern.test(cleaned)) {
    const extractedName = cleaned.match(/[가-힣]{2,4}/g);
    if (extractedName && extractedName.length > 0) {
      const validName = extractedName.find(
        n => n.length >= 2 && n.length <= 4 && !notNameWords.includes(n)
      );
      if (validName) {
        return validName;
      }
    }
    return null;
  }

  // 최종 블랙리스트 체크
  if (notNameWords.includes(cleaned)) {
    return null;
  }

  return cleaned;
}
