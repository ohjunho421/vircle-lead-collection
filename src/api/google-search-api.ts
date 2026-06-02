/**
 * Google Search MCP를 통한 홈페이지 검색 API
 */

import { URLFetch } from './url-fetch';

/**
 * Google Search MCP를 통해 회사 홈페이지 검색 (URLFetch 방식)
 */
export function getWebsiteFromGoogleSearch(
  companyName: string,
  existingInfo: Record<string, string> = {}
): URLFetch {
  Logger.log(`🔍 Google Search MCP로 홈페이지 검색: ${companyName}`);

  return {
    requests: [], // Google Search MCP는 외부 API 호출이므로 빈 배열
    handler: () => {
      try {
        // 🎯 단계별 검색 쿼리 구성
        const searchQueries = buildSearchQueries(companyName, existingInfo);

        // 각 쿼리로 검색 시도
        for (const query of searchQueries) {
          Logger.log(`🔍 Google 검색 쿼리: ${query}`);

          const searchResults = performGoogleSearch(query);

          if (searchResults && searchResults.length > 0) {
            const websiteUrl = extractBestWebsiteUrl(
              searchResults,
              companyName
            );

            if (websiteUrl) {
              Logger.log(`✅ Google Search로 홈페이지 발견: ${websiteUrl}`);
              return websiteUrl;
            }
          }
        }

        Logger.log(`❌ Google Search에서 적절한 홈페이지 찾지 못함`);
        return null;
      } catch (error) {
        Logger.log(`❌ Google Search MCP 오류: ${error}`);
        return null;
      }
    },
  };
}

/**
 * 🎯 단계별 검색 쿼리 구성 (사업자번호 검색 최우선)
 */
function buildSearchQueries(
  companyName: string,
  existingInfo: Record<string, string>
): string[] {
  const queries = [];

  // 🚀 1차: 회사명 + 사업자번호 (가장 정확하고 효과적)
  if (existingInfo.businessNumber) {
    queries.push(`${companyName} 사업자번호`);
    queries.push(`${companyName} 사업자등록번호`);
    queries.push(`${companyName} ${existingInfo.businessNumber}`);
    queries.push(`사업자등록번호 ${existingInfo.businessNumber} 홈페이지`);
  }

  // 2차: 기본 공식 홈페이지 검색
  queries.push(`"${companyName}" 공식 홈페이지`);

  // 3차: 대표자명 + 회사명 (동명 회사 구분)
  if (existingInfo.ceoName) {
    queries.push(`"${companyName}" "${existingInfo.ceoName}" 공식사이트`);
  }

  // 4차: 서비스명 활용
  if (existingInfo.serviceType) {
    queries.push(`"${companyName}" "${existingInfo.serviceType}" 공식사이트`);
  }

  // 5차: 도메인 제한 검색
  queries.push(`"${companyName}" site:*.co.kr OR site:*.com`);

  return queries;
}

/**
 * Google Search 실행 (MCP 연동)
 */
function performGoogleSearch(query: string): any[] {
  try {
    // TODO: 실제 Google Search MCP 연동 구현
    // 현재는 더미 데이터 반환
    Logger.log(`🔍 Google Search 실행: ${query}`);

    // 실제 구현에서는 MCP를 통해 Google Search API 호출
    // const mcp = getMCPConnection();
    // const results = mcp.googleSearch(query);
    // return results;

    return []; // 임시로 빈 배열 반환
  } catch (error) {
    Logger.log(`❌ Google Search 실행 오류: ${error}`);
    return [];
  }
}

/**
 * 검색 결과에서 가장 적절한 웹사이트 URL 추출
 */
function extractBestWebsiteUrl(
  searchResults: any[],
  companyName: string
): string | null {
  try {
    for (const result of searchResults) {
      const url = result.url || result.link;
      const title = result.title || '';
      const snippet = result.snippet || result.description || '';

      if (!url) continue;

      // 회사명이 제목이나 설명에 포함되어 있는지 확인
      const containsCompanyName =
        title.includes(companyName) || snippet.includes(companyName);

      // 공식 사이트로 보이는 키워드 확인
      const isOfficialSite =
        title.includes('공식') ||
        title.includes('홈페이지') ||
        snippet.includes('공식') ||
        snippet.includes('홈페이지');

      // 적절한 도메인인지 확인 (블로그, 뉴스 사이트 제외)
      const isValidDomain =
        !url.includes('blog') &&
        !url.includes('news') &&
        !url.includes('naver.com') &&
        !url.includes('daum.net');

      if (containsCompanyName && isOfficialSite && isValidDomain) {
        Logger.log(`✅ 적절한 홈페이지 URL 발견: ${url} (제목: ${title})`);
        return url;
      }
    }

    // 적절한 결과를 찾지 못한 경우 첫 번째 유효한 URL 반환
    for (const result of searchResults) {
      const url = result.url || result.link;
      if (url && !url.includes('blog') && !url.includes('news')) {
        Logger.log(`⚠️ 차선책으로 첫 번째 유효한 URL 반환: ${url}`);
        return url;
      }
    }

    return null;
  } catch (error) {
    Logger.log(`❌ 웹사이트 URL 추출 오류: ${error}`);
    return null;
  }
}
