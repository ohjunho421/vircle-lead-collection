/**
 * 이메일 중복 제거 및 우선순위 관리 유틸리티
 */

export interface EmailSource {
  email: string;
  source: EmailSourceType;
  isValid: boolean;
}

export type EmailSourceType =
  | 'privacy_policy'
  | 'footer'
  | 'contact_section'
  | 'main_html'
  | 'ai_search';

export interface DeduplicatedEmailResult {
  primaryEmail: string | null;
  allEmails: string[];
  sources: Record<string, EmailSourceType>;
  count: number;
}

const SOURCE_PRIORITY: EmailSourceType[] = [
  'privacy_policy',
  'footer',
  'contact_section',
  'main_html',
  'ai_search',
];

export function normalizeEmail(email: string): string | null {
  if (!email || !email.includes('@')) {
    return null;
  }

  try {
    const normalized = email.trim().toLowerCase();

    const emailPattern = /^[a-z0-9._%+-]+@[a-z0-9.-]+\.[a-z]{2,}$/;
    if (!emailPattern.test(normalized)) {
      return null;
    }

    const spamPatterns = [
      'noreply',
      'no-reply',
      'donotreply',
      'do-not-reply',
      'mailer-daemon',
      'example.com',
      'test.com',
      'sample.com',
    ];

    for (const pattern of spamPatterns) {
      if (normalized.includes(pattern)) {
        return null;
      }
    }

    const systemDomainPatterns = [
      'sentry',
      'wixpress',
      'tracking',
      'analytics',
      'monitoring',
      'logger',
      'notification',
      'webhook',
      'automation',
      'no-reply',
    ];

    for (const pattern of systemDomainPatterns) {
      if (normalized.includes(pattern)) {
        Logger.log(`🚫 시스템 도메인 제외: ${normalized}`);
        return null;
      }
    }

    const thirdPartyServiceDomains = [
      '@cre.ma',
      '@channel.io',
      '@imweb.me',
      '@cafe24.com',
      '@makeshop.co.kr',
      '@sixshop.com',
      '@snapvi.co.kr',
      '@braze.com',
      '@sendbird.com',
      '@intercom.io',
      '@zendesk.com',
      '@freshdesk.com',
      '@gorgias.com',
      '@crisp.chat',
      '@drift.com',
      '@hubspot.com',
      '@mailchimp.com',
      '@sendinblue.com',
    ];

    for (const domain of thirdPartyServiceDomains) {
      if (normalized.includes(domain)) {
        Logger.log(`🚫 서드파티 서비스 도메인 제외: ${normalized}`);
        return null;
      }
    }

    const localPart = normalized.split('@')[0];

    if (localPart.length > 30) {
      Logger.log(`🚫 로컬 파트가 너무 긴 이메일 제외: ${normalized}`);
      return null;
    }

    const hashPattern = /^[a-f0-9]{20,}$/;
    if (hashPattern.test(localPart)) {
      Logger.log(`🚫 해시값 형태 이메일 제외: ${normalized}`);
      return null;
    }

    return normalized;
  } catch (error) {
    Logger.log(`⚠️ 이메일 정규화 오류: ${error}`);
    return null;
  }
}

export function deduplicateEmails(
  emailSources: EmailSource[]
): DeduplicatedEmailResult {
  try {
    const emailRegistry = new Map<
      string,
      { original: string; source: EmailSourceType }
    >();

    const sortedSources = emailSources.sort((a, b) => {
      const priorityA = SOURCE_PRIORITY.indexOf(a.source);
      const priorityB = SOURCE_PRIORITY.indexOf(b.source);
      return priorityA - priorityB;
    });

    for (const item of sortedSources) {
      if (!item.isValid) {
        continue;
      }

      const normalized = normalizeEmail(item.email);
      if (!normalized) {
        continue;
      }

      if (!emailRegistry.has(normalized)) {
        emailRegistry.set(normalized, {
          original: item.email,
          source: item.source,
        });
        Logger.log(`✅ 이메일 등록: ${normalized} (출처: ${item.source})`);
      } else {
        const existingSource = emailRegistry.get(normalized)!.source;
        Logger.log(
          `🔄 중복 이메일 제외: ${normalized} (기존: ${existingSource}, 현재: ${item.source})`
        );
      }
    }

    if (emailRegistry.size === 0) {
      Logger.log('⚠️ 유효한 이메일 주소를 찾지 못했습니다');
      return {
        primaryEmail: null,
        allEmails: [],
        sources: {},
        count: 0,
      };
    }

    const allEmails = Array.from(emailRegistry.keys());
    const sourcesMap: Record<string, EmailSourceType> = {};
    emailRegistry.forEach((value, key) => {
      sourcesMap[key] = value.source;
    });

    const primaryEmail = allEmails[0] || null;

    const sourceDistribution: Record<string, number> = {};
    Object.values(sourcesMap).forEach(source => {
      sourceDistribution[source] = (sourceDistribution[source] || 0) + 1;
    });

    Logger.log(`📧 최종 이메일 ${allEmails.length}개 (대표: ${primaryEmail})`);
    Logger.log(`📋 출처별 분포: ${JSON.stringify(sourceDistribution)}`);

    return {
      primaryEmail,
      allEmails,
      sources: sourcesMap,
      count: allEmails.length,
    };
  } catch (error) {
    Logger.log(`❌ 이메일 중복 제거 중 오류: ${error}`);
    return {
      primaryEmail: null,
      allEmails: [],
      sources: {},
      count: 0,
    };
  }
}

export function findPrivacyPolicyLinks(
  html: string,
  baseUrl: string
): string[] {
  const privacyLinks: string[] = [];

  try {
    const privacyKeywords = [
      '개인정보',
      '처리방침',
      'privacy',
      'policy',
      '개인정보보호',
      '개인정보처리',
      '프라이버시',
    ];

    const linkPattern = /<a[^>]*href=["']([^"']+)["'][^>]*>(.*?)<\/a>/gi;
    let match;

    while ((match = linkPattern.exec(html)) !== null) {
      const href = match[1];
      const text = match[2].toLowerCase();

      for (const keyword of privacyKeywords) {
        if (text.includes(keyword) || href.toLowerCase().includes(keyword)) {
          const fullUrl = resolveUrl(baseUrl, href);
          if (fullUrl && !privacyLinks.includes(fullUrl)) {
            privacyLinks.push(fullUrl);
            Logger.log(`🔒 개인정보 처리방침 링크 발견: ${fullUrl}`);
          }
          break;
        }
      }
    }

    return privacyLinks;
  } catch (error) {
    Logger.log(`❌ 개인정보 처리방침 링크 찾기 오류: ${error}`);
    return [];
  }
}

function resolveUrl(base: string, relative: string): string | null {
  try {
    if (relative.startsWith('http://') || relative.startsWith('https://')) {
      return relative;
    }

    const baseUrl = new URL(base);

    if (relative.startsWith('/')) {
      return `${baseUrl.protocol}//${baseUrl.host}${relative}`;
    }

    const basePath = baseUrl.pathname.split('/').slice(0, -1).join('/');
    return `${baseUrl.protocol}//${baseUrl.host}${basePath}/${relative}`;
  } catch (error) {
    Logger.log(`⚠️ URL 변환 오류: ${error}`);
    return null;
  }
}

class URL {
  protocol: string;
  host: string;
  pathname: string;

  constructor(url: string) {
    const match = url.match(/^(https?:)\/\/([^/]+)(\/.*)?$/);
    if (!match) {
      throw new Error('Invalid URL');
    }
    this.protocol = match[1];
    this.host = match[2];
    this.pathname = match[3] || '/';
  }
}
