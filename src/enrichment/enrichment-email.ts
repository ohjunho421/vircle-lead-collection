import { getEmailFromPerplexity_Enhanced } from '../api/perplexity-api';
import { joinURLFetch, URLFetch } from '../api/url-fetch';
import {
  cleanEmailAddress,
  extractCompanyNameFromUrl,
  extractEmailsFromText,
  isTargetCompanyEmail,
  isValidBusinessEmail,
  selectBestEmailAdvanced,
} from '../utils/utils';
import {
  deduplicateEmails,
  EmailSource,
  findPrivacyPolicyLinks,
} from '../utils/email-deduplicator';
import { extractPGInfoFromHTML } from '../utils/pg-extractor';

/**
 * 🆕 하이브리드 이메일 검색 (속도 최적화)
 */
export function getEmailFromHybridSources(
  companyName: string,
  websiteUrl: string,
  existingInfo: Record<string, string>
): URLFetch {
  Logger.log(`📧 하이브리드 이메일 검색: ${companyName}`);

  const aiEmailFetch = getEmailFromPerplexity_Enhanced(
    companyName,
    websiteUrl,
    existingInfo
  );

  if (websiteUrl && websiteUrl.startsWith('http')) {
    const websiteFetch = extractEmailFromWebsiteAdvanced(websiteUrl);
    return joinURLFetch(websiteFetch, aiEmailFetch, (websiteEmail, aiEmail) => {
      if (websiteEmail && websiteEmail !== '이메일 정보 없음') {
        return websiteEmail;
      }

      if (aiEmail && aiEmail !== '이메일 정보 없음') {
        return aiEmail;
      }

      return '이메일 정보 없음';
    });
  } else {
    return aiEmailFetch;
  }
}

function extractEmailFromWebsiteAdvanced(websiteUrl: string): URLFetch {
  return {
    requests: [
      {
        url: websiteUrl,
        method: 'get',
        muteHttpExceptions: true,
        followRedirects: true,
        headers: {
          'User-Agent':
            'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36',
        },
      },
    ],
    handler: responses => {
      const response = responses[0];
      if (response.getResponseCode() !== 200) {
        Logger.log(`❌ 웹사이트 접근 실패: ${response.getResponseCode()}`);
        return null;
      }

      const html = response.getContentText();
      Logger.log(`📄 HTML 내용 가져오기 성공 (${html.length}자)`);

      const targetCompanyName = extractCompanyNameFromUrl(websiteUrl);
      const emailSources: EmailSource[] = [];
      let allPGCompanies: string[] = [];

      Logger.log(`🔍 다중 소스에서 이메일 + PG 정보 수집 시작: ${websiteUrl}`);

      // 1. 개인정보 처리방침 페이지 검색 (최우선)
      Logger.log(`🔒 개인정보 처리방침 페이지 검색 시작`);
      const privacyLinks = findPrivacyPolicyLinks(html, websiteUrl);
      if (privacyLinks.length > 0) {
        Logger.log(`🔒 개인정보 처리방침 페이지 ${privacyLinks.length}개 발견`);

        for (const privacyUrl of privacyLinks.slice(0, 2)) {
          try {
            const privacyResponse = UrlFetchApp.fetch(privacyUrl, {
              muteHttpExceptions: true,
              followRedirects: true,
              headers: {
                'User-Agent':
                  'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36',
              },
            });

            if (privacyResponse.getResponseCode() === 200) {
              const privacyHtml = privacyResponse.getContentText();

              // PG 정보 추출
              const pgInfo = extractPGInfoFromHTML(privacyHtml);
              if (pgInfo.pgCompanies.length > 0) {
                allPGCompanies = [...allPGCompanies, ...pgInfo.pgCompanies];
                Logger.log(`PG사 발견: ${pgInfo.pgCompanies.join(', ')}`);
              }

              // 이메일 추출
              const privacyEmails = extractEmailsFromText(privacyHtml);

              privacyEmails.forEach(email => {
                const isValid =
                  isValidBusinessEmail(email) &&
                  isTargetCompanyEmail(email, targetCompanyName);

                emailSources.push({
                  email,
                  source: 'privacy_policy',
                  isValid,
                });

                if (isValid) {
                  Logger.log(`유효한 이메일 발견: ${email}`);
                } else {
                  Logger.log(`부적절한 이메일 제외: ${email}`);
                }
              });
            }
          } catch (error) {
            Logger.log(`개인정보 처리방침 크롤링 오류: ${error}`);
          }
        }
      }

      // 2. 푸터 영역에서 이메일 검색
      Logger.log(`푸터 영역에서 이메일 검색 시작`);
      const footerPatterns = [
        /<footer[\s\S]*?<\/footer>/gi,
        /<div[^>]*class="[^"]*footer[^"]*"[\s\S]*?<\/div>/gi,
        /<div[^>]*id="[^"]*footer[^"]*"[\s\S]*?<\/div>/gi,
      ];

      for (const pattern of footerPatterns) {
        const footerMatches = html.match(pattern);
        if (footerMatches) {
          Logger.log(`푸터 영역 발견: ${footerMatches.length}개`);
          footerMatches.forEach((footer: string) => {
            const emails = extractEmailsFromText(footer);
            emails.forEach(email => {
              const isValid =
                isValidBusinessEmail(email) &&
                isTargetCompanyEmail(email, targetCompanyName);

              emailSources.push({
                email,
                source: 'footer',
                isValid,
              });

              if (isValid) {
                Logger.log(`유효한 이메일 발견: ${email}`);
              }
            });
          });
        }
      }

      // 3. 연락처/문의 섹션에서 검색
      Logger.log(`연락처 섹션에서 이메일 검색 시작`);
      const contactPatterns = [
        /<[^>]*(?:contact|연락|문의|info|inquiry)[^>]*>[\s\S]*?<\/[^>]+>/gi,
        /<div[^>]*class="[^"]*(?:contact|연락|문의)[^"]*"[\s\S]*?<\/div>/gi,
      ];

      for (const pattern of contactPatterns) {
        const contactMatches = html.match(pattern);
        if (contactMatches) {
          Logger.log(`연락처 섹션 발견: ${contactMatches.length}개`);
          contactMatches.forEach((section: string) => {
            const emails = extractEmailsFromText(section);
            emails.forEach(email => {
              const isValid =
                isValidBusinessEmail(email) &&
                isTargetCompanyEmail(email, targetCompanyName);

              emailSources.push({
                email,
                source: 'contact_section',
                isValid,
              });

              if (isValid) {
                Logger.log(`유효한 이메일 발견: ${email}`);
              }
            });
          });
        }
      }

      // 4. 전체 HTML에서 이메일 검색 (마지막)
      Logger.log(`전체 HTML에서 이메일 검색 시작`);
      const allEmails = extractEmailsFromText(html);
      allEmails.forEach(email => {
        const isValid =
          isValidBusinessEmail(email) &&
          isTargetCompanyEmail(email, targetCompanyName);

        emailSources.push({
          email,
          source: 'main_html',
          isValid,
        });

        if (isValid) {
          Logger.log(`유효한 이메일 발견: ${email}`);
        }
      });

      // 5. 중복 제거 및 우선순위 적용
      const deduplicatedResult = deduplicateEmails(emailSources);

      // PG 정보 중복 제거
      const uniquePGCompanies = [...new Set(allPGCompanies)];
      const pgResult = uniquePGCompanies.join(', ');

      if (deduplicatedResult.primaryEmail) {
        Logger.log(
          `최종 대표 이메일: ${deduplicatedResult.primaryEmail} (총 ${deduplicatedResult.count}개 발견)`
        );

        if (pgResult) {
          Logger.log(`PG 정보: ${pgResult}`);
          // PG 정보를 전역 변수에 저장 (메인 프로세스에서 사용)
          (globalThis as any).lastFoundPGInfo = pgResult;
        }

        return deduplicatedResult.primaryEmail;
      }

      Logger.log(`유효한 이메일을 찾을 수 없음`);

      if (pgResult) {
        Logger.log(`PG 정보: ${pgResult}`);
        (globalThis as any).lastFoundPGInfo = pgResult;
      }

      return null;
    },
  };
}
