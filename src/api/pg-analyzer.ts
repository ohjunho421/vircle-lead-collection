/**
 * PG(결제대행사) 탐지 모듈
 */

import { URLFetch } from './url-fetch';

const PG_PATTERNS: Record<
  string,
  {
    domains: string[];
    scripts: string[];
    keywords: string[];
    policyKeywords: string[];
    buttonPatterns: string[];
  }
> = {
  토스페이먼츠: {
    domains: ['tosspayments.com', 'toss.im'],
    scripts: ['toss-payments', 'tosspayments'],
    keywords: ['tosspayments', 'Tosspayments', 'TOSS_PAYMENTS', 'TossPayments'],
    policyKeywords: ['토스페이먼츠', '(주)비바리퍼블리카', 'Toss Payments'],
    buttonPatterns: ['toss_pay', 'tosspay_btn', 'tossPayBtn'],
  },
  나이스페이: {
    domains: ['nicepay.co.kr', 'nicepg.co.kr'],
    scripts: ['nicepay', 'nice-pay'],
    keywords: ['NICEPAY', 'nicepaySubmit', 'nicepayStart'],
    policyKeywords: ['나이스페이', '나이스페이먼츠', '나이스정보통신'],
    buttonPatterns: ['nicepay_btn', 'nicepayBtn'],
  },
  이니시스: {
    domains: ['inicis.com', 'inipay.com'],
    scripts: ['inicis', 'inipay'],
    keywords: ['INIStdPay', 'inicis', 'MakePayMessage'],
    policyKeywords: ['이니시스', 'INICIS'],
    buttonPatterns: ['inicis_btn', 'inipay_btn'],
  },
  KG이니시스: {
    domains: ['kginicis.co.kr', 'kg-inicis.com'],
    scripts: ['kginicis', 'kg-inicis'],
    keywords: ['KGINICIS', 'kg_inicis_form'],
    policyKeywords: ['KG이니시스', 'KG INICIS'],
    buttonPatterns: ['kginicis_btn'],
  },
  KCP: {
    domains: ['kcp.co.kr', 'kcp.or.kr'],
    scripts: ['kcp', 'paygw.kcp'],
    keywords: ['KCP_PAY', 'kcp_order', 'kcp.co.kr'],
    policyKeywords: ['한국사이버결제', 'KCP', 'Korea Cyber Payment'],
    buttonPatterns: ['kcp_btn', 'kcpPayBtn'],
  },
  다날: {
    domains: ['danal.co.kr', 'tpay.danal.co.kr'],
    scripts: ['danal', 'tpay.danal'],
    keywords: ['DANAL', 'danal.co.kr'],
    policyKeywords: ['다날', '주식회사 다날'],
    buttonPatterns: ['danal_btn', 'danalPayBtn'],
  },
  카카오페이: {
    domains: ['kakaopay.com'],
    scripts: ['kakaopay'],
    keywords: ['KakaoPay', 'kakao-pay', 'kakao_pay'],
    policyKeywords: ['카카오페이', '카카오페이 주식회사'],
    buttonPatterns: [
      'kakaopay_btn',
      'kakaoPayBtn',
      'kakao-pay-btn',
      'kakao_pay_button',
      'btn_kakaopay',
      'kakaopay-button',
    ],
  },
  네이버페이: {
    domains: ['pay.naver.com'],
    scripts: ['naverpay', 'naver-pay'],
    keywords: ['NaverPay', 'naver_pay', 'npay'],
    policyKeywords: ['네이버파이낸셜', '네이버페이'],
    buttonPatterns: [
      'NaverChk_Button',
      'naverPayBtn',
      'naver-pay-btn',
      'npay_btn',
      'btn_naverpay',
      'naverpay-button',
      'naver_pay_button',
      'appPaymentButtonBox',
    ],
  },
  페이팔: {
    domains: ['paypal.com'],
    scripts: ['paypal'],
    keywords: ['PayPal', 'paypal.com'],
    policyKeywords: ['PayPal', '페이팔'],
    buttonPatterns: ['paypal_btn', 'paypalBtn', 'paypal-button'],
  },
  엑심베이: {
    domains: ['eximbay.com'],
    scripts: ['eximbay'],
    keywords: ['eximbay', 'EximbayKR'],
    policyKeywords: ['엑심베이', 'Eximbay'],
    buttonPatterns: ['eximbay_btn'],
  },
  페이레터: {
    domains: ['payletter.com'],
    scripts: ['payletter'],
    keywords: ['payletter', 'PayLetter'],
    policyKeywords: ['페이레터', 'Payletter'],
    buttonPatterns: ['payletter_btn'],
  },
  케이에스넷: {
    domains: ['ksnet.co.kr', 'ksnet.to'],
    scripts: ['ksnet'],
    keywords: ['KSNET', 'ksnet.co.kr'],
    policyKeywords: ['케이에스넷', 'KSNET', '한국정보통신'],
    buttonPatterns: ['ksnet_btn'],
  },
  스마트로: {
    domains: ['smartro.co.kr'],
    scripts: ['smartro'],
    keywords: ['smartro', 'SmartRO'],
    policyKeywords: ['스마트로', 'SmartRO'],
    buttonPatterns: ['smartro_btn'],
  },
  갤럭시아: {
    domains: ['galaxia.co.kr'],
    scripts: ['galaxia'],
    keywords: ['galaxia', 'Galaxia'],
    policyKeywords: ['갤럭시아커뮤니케이션즈', '갤럭시아'],
    buttonPatterns: ['galaxia_btn'],
  },
  블루월넛: {
    domains: ['bluewalnut.co.kr'],
    scripts: ['bluewalnut'],
    keywords: ['bluewalnut', 'BlueWalnut'],
    policyKeywords: ['블루월넛', 'BlueWalnut'],
    buttonPatterns: ['bluewalnut_btn'],
  },
  세틀뱅크: {
    domains: ['settlebank.co.kr'],
    scripts: ['settlebank'],
    keywords: ['settlebank', 'SettleBank'],
    policyKeywords: ['세틀뱅크', 'SettleBank'],
    buttonPatterns: ['settlebank_btn'],
  },
  알리페이: {
    domains: ['alipay.com'],
    scripts: ['alipay'],
    keywords: ['Alipay', 'alipay'],
    policyKeywords: ['Alipay', '알리페이'],
    buttonPatterns: ['alipay_btn', 'alipayBtn'],
  },
  페이코: {
    domains: ['payco.com'],
    scripts: ['payco'],
    keywords: ['PAYCO', 'payco.com'],
    policyKeywords: ['페이코', 'PAYCO'],
    buttonPatterns: ['payco_btn', 'paycoBtn', 'btn_payco'],
  },
  토스: {
    domains: ['toss.im'],
    scripts: ['toss'],
    keywords: ['Toss', 'toss.im'],
    policyKeywords: ['토스', 'Toss'],
    buttonPatterns: ['toss_btn', 'tossBtn'],
  },
};

const CHECKOUT_PAGE_PATHS = [
  '/order',
  '/checkout',
  '/cart',
  '/payment',
  '/pay',
  '/basket',
  '/shop/cart',
  '/shop/order',
  '/exec/front/order',
  '/order/order',
  '/order/basket',
];

export function analyzePGFromWebsite(
  companyName: string,
  websiteUrl: string | null
): URLFetch {
  return {
    requests: [],
    handler: () => {
      if (!websiteUrl) {
        Logger.log(`  ⚠️ PG 탐지: 웹사이트 URL이 없음`);
        return '알 수 없음';
      }

      Logger.log(`🔍 PG 탐지 시작: ${websiteUrl}`);

      try {
        const confirmedPGs = new Set<string>();
        const possiblePGs = new Set<string>();

        const htmlResponse = UrlFetchApp.fetch(websiteUrl, {
          muteHttpExceptions: true,
          followRedirects: true,
        });

        if (htmlResponse.getResponseCode() === 200) {
          const htmlContent = htmlResponse.getContentText();
          const htmlPGs = extractPGFromHTML(htmlContent);
          htmlPGs.forEach(pg => possiblePGs.add(pg));
          if (htmlPGs.size > 0) {
            Logger.log(
              `  📋 메인페이지 HTML에서 후보 발견: ${Array.from(htmlPGs).join(', ')}`
            );
          }
        }

        const checkoutPGs = analyzePGFromCheckoutPages(websiteUrl);
        checkoutPGs.forEach(pg => confirmedPGs.add(pg));
        if (checkoutPGs.size > 0) {
          Logger.log(
            `  ✅ 결제페이지에서 PG 확정: ${Array.from(checkoutPGs).join(', ')}`
          );
        }

        // 🚀 최적화: 결제페이지에서 PG를 찾았으면 개인정보처리방침 검색 스킵
        if (confirmedPGs.size === 0) {
          const policyPGs = analyzePGFromPrivacyPolicy(websiteUrl);
          policyPGs.forEach(pg => confirmedPGs.add(pg));
          if (policyPGs.size > 0) {
            Logger.log(
              `  ✅ 개인정보처리방침에서 PG 확정: ${Array.from(policyPGs).join(', ')}`
            );
          }
        } else {
          Logger.log(
            `  ⏭️ 결제페이지에서 PG 확정됨 - 개인정보처리방침 검색 스킵`
          );
        }

        if (confirmedPGs.size > 0) {
          const result = Array.from(confirmedPGs).sort().join(', ');
          Logger.log(`  💳 최종 확정 PG: ${result}`);
          return result;
        }

        if (possiblePGs.size > 0) {
          const result = Array.from(possiblePGs).sort().join(', ');
          Logger.log(`  💳 최종 후보 PG (확정 아님): ${result}`);
          return result;
        }

        Logger.log(`  ❌ PG 탐지 실패`);
        return '알 수 없음';
      } catch (error) {
        Logger.log(
          `  ❌ PG 탐지 오류: ${error instanceof Error ? error.message : String(error)}`
        );
        return '알 수 없음';
      }
    },
  };
}

function extractPGFromHTML(htmlContent: string): Set<string> {
  const allPGs = new Set<string>();

  extractPGFromScripts(htmlContent).forEach(pg => allPGs.add(pg));
  extractPGFromJavaScript(htmlContent).forEach(pg => allPGs.add(pg));
  extractPGFromIframes(htmlContent).forEach(pg => allPGs.add(pg));
  extractPGFromMeta(htmlContent).forEach(pg => allPGs.add(pg));

  return allPGs;
}

function analyzePGFromCheckoutPages(websiteUrl: string): Set<string> {
  const allPGs = new Set<string>();

  Logger.log(
    `  🛒 결제 페이지에서 PG 검색 시작 (${CHECKOUT_PAGE_PATHS.length}개 경로 시도)`
  );

  let successCount = 0;

  for (const path of CHECKOUT_PAGE_PATHS) {
    try {
      const checkoutUrl = `${websiteUrl}${path}`;
      const response = UrlFetchApp.fetch(checkoutUrl, {
        muteHttpExceptions: true,
        followRedirects: true,
        headers: {
          'User-Agent':
            'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36',
        },
      });

      const statusCode = response.getResponseCode();

      if (statusCode === 200) {
        successCount++;
        const content = response.getContentText();

        const buttonPGs = extractPGFromPaymentButtons(content);
        if (buttonPGs.size > 0) {
          Logger.log(
            `  🔘 결제버튼 발견: ${Array.from(buttonPGs).join(', ')} (${checkoutUrl})`
          );
          buttonPGs.forEach(pg => allPGs.add(pg));
        }

        const scriptPGs = extractPGFromScripts(content);
        const jsPGs = extractPGFromJavaScript(content);
        scriptPGs.forEach(pg => allPGs.add(pg));
        jsPGs.forEach(pg => allPGs.add(pg));

        if (allPGs.size > 0) {
          Logger.log(`  ✅ 결제페이지 접근 성공: ${checkoutUrl}`);
          break;
        }
      }
    } catch {
      continue;
    }
  }

  Logger.log(
    `  📊 결제페이지 검색 완료: ${successCount}개 접근, ${allPGs.size}개 PG 발견`
  );
  return allPGs;
}

function extractPGFromPaymentButtons(htmlContent: string): Set<string> {
  const foundPGs = new Set<string>();

  const buttonIdClassRegex =
    /<[^>]*(?:id|class)=["']([^"']*(?:pay|결제|checkout|order)[^"']*)["'][^>]*>/gi;
  const divIdClassRegex =
    /<div[^>]*(?:id|class)=["']([^"']*)["'][^>]*>[\s\S]*?<\/div>/gi;

  for (const [pgName, patterns] of Object.entries(PG_PATTERNS)) {
    for (const btnPattern of patterns.buttonPatterns) {
      if (htmlContent.includes(btnPattern)) {
        foundPGs.add(pgName);
        Logger.log(`    💳 버튼 패턴 매칭: ${btnPattern} → ${pgName}`);
        break;
      }
    }
  }

  let match;
  while ((match = buttonIdClassRegex.exec(htmlContent)) !== null) {
    const idOrClass = match[1].toLowerCase();

    for (const [pgName, patterns] of Object.entries(PG_PATTERNS)) {
      for (const btnPattern of patterns.buttonPatterns) {
        if (idOrClass.includes(btnPattern.toLowerCase())) {
          foundPGs.add(pgName);
          break;
        }
      }

      for (const keyword of patterns.keywords) {
        if (idOrClass.includes(keyword.toLowerCase())) {
          foundPGs.add(pgName);
          break;
        }
      }
    }
  }

  while ((match = divIdClassRegex.exec(htmlContent)) !== null) {
    const divContent = match[0].toLowerCase();

    for (const [pgName, patterns] of Object.entries(PG_PATTERNS)) {
      for (const btnPattern of patterns.buttonPatterns) {
        if (divContent.includes(btnPattern.toLowerCase())) {
          foundPGs.add(pgName);
          break;
        }
      }
    }
  }

  return foundPGs;
}

function extractPGFromScripts(htmlContent: string): Set<string> {
  const foundPGs = new Set<string>();
  const lowerContent = htmlContent.toLowerCase();

  for (const [pgName, patterns] of Object.entries(PG_PATTERNS)) {
    for (const domain of patterns.domains) {
      if (lowerContent.includes(domain.toLowerCase())) {
        foundPGs.add(pgName);
        break;
      }
    }

    if (foundPGs.has(pgName)) continue;

    for (const script of patterns.scripts) {
      if (lowerContent.includes(script.toLowerCase())) {
        foundPGs.add(pgName);
        break;
      }
    }
  }

  return foundPGs;
}

function extractPGFromJavaScript(htmlContent: string): Set<string> {
  const foundPGs = new Set<string>();

  for (const [pgName, patterns] of Object.entries(PG_PATTERNS)) {
    for (const keyword of patterns.keywords) {
      if (htmlContent.includes(keyword)) {
        foundPGs.add(pgName);
        break;
      }
    }
  }

  return foundPGs;
}

function extractPGFromIframes(htmlContent: string): Set<string> {
  const foundPGs = new Set<string>();
  const iframeRegex = /<iframe[^>]*src=["']([^"']*)["']/gi;
  let match;

  while ((match = iframeRegex.exec(htmlContent)) !== null) {
    const iframeSrc = match[1].toLowerCase();

    for (const [pgName, patterns] of Object.entries(PG_PATTERNS)) {
      for (const domain of patterns.domains) {
        if (iframeSrc.includes(domain.toLowerCase())) {
          foundPGs.add(pgName);
          break;
        }
      }
    }
  }

  return foundPGs;
}

function extractPGFromMeta(htmlContent: string): Set<string> {
  const foundPGs = new Set<string>();
  const metaRegex = /<meta[^>]*>/gi;
  let match;

  while ((match = metaRegex.exec(htmlContent)) !== null) {
    const metaTag = match[0].toLowerCase();

    for (const [pgName, patterns] of Object.entries(PG_PATTERNS)) {
      for (const domain of patterns.domains) {
        if (metaTag.includes(domain.toLowerCase())) {
          foundPGs.add(pgName);
          break;
        }
      }
    }
  }

  return foundPGs;
}

/**
 * 개인정보 처리방침 페이지들을 수집해 {url, html} 배열로 반환하는 공용 헬퍼.
 * (메인 fetch → 동적 링크 + 공통 경로/서브도메인 조합, MAX_POLICY_PAGES 제한,
 *  200 응답만 수집. PG 전용 조기 종료 없이 최대 페이지 수까지 수집한다.)
 */
export function fetchPrivacyPolicyHtmls(
  websiteUrl: string
): { url: string; html: string }[] {
  const collected: { url: string; html: string }[] = [];

  const commonPolicyPaths = [
    '/privacy',
    '/privacy-policy',
    '/privacypolicy',
    '/privacy_policy',
    '/policy',
    '/policy/privacy',
    '/legal/privacy',
    '/terms',
    '/terms/private',
    '/terms/privacy',
    '/terms-of-service',
    '/tos',
    '/agreement',
    '/legal',
    '/이용약관',
    '/개인정보처리방침',
    '/개인정보',
    '/개인정보취급방침',
    '/privacy.html',
    '/privacy.php',
    '/page/privacy',
    '/pages/privacy',
    '/info/privacy',
    '/about/privacy',
    '/company/privacy',
    '/cs/privacy',
    '/customer/privacy',
    '/member/privacy',
    '/service/privacy',
    '/guide/privacy',
    '/shop/privacy',
    '/board/privacy',
  ];

  const commonSubdomains = ['mypage', 'my', 'member', 'www', 'service', 'info'];

  Logger.log(`  🔍 개인정보처리방침 페이지 검색 시작`);

  let mainHtml = '';
  try {
    const mainResponse = UrlFetchApp.fetch(websiteUrl, {
      muteHttpExceptions: true,
      followRedirects: true,
    });
    if (mainResponse.getResponseCode() === 200) {
      mainHtml = mainResponse.getContentText();
    }
  } catch {
    Logger.log(`  ⚠️ 메인 페이지 접근 실패`);
  }

  const dynamicLinks = findPrivacyLinksFromHTML(mainHtml, websiteUrl);

  const baseUrls: string[] = [websiteUrl];
  const urlMatch = websiteUrl.match(/^(https?:\/\/)([^/]+)/);
  if (urlMatch) {
    const protocol = urlMatch[1];
    const hostname = urlMatch[2];
    const hostParts = hostname.split('.');
    if (hostParts.length >= 2) {
      const baseDomain =
        hostParts.length > 2 ? hostParts.slice(-2).join('.') : hostname;
      for (const sub of commonSubdomains) {
        const subUrl = `${protocol}${sub}.${baseDomain}`;
        if (subUrl !== websiteUrl && !baseUrls.includes(subUrl)) {
          baseUrls.push(subUrl);
        }
      }
    }
  }

  const allPaths = [...new Set([...dynamicLinks, ...commonPolicyPaths])];

  // 🚀 최적화: 최대 접근 페이지 수 제한
  const MAX_POLICY_PAGES = 10;

  Logger.log(
    `  📋 검색할 경로: ${allPaths.length}개 (동적: ${dynamicLinks.length}개), 도메인: ${baseUrls.length}개, 최대: ${MAX_POLICY_PAGES}개`
  );

  let totalAttempts = 0;

  for (const path of allPaths) {
    if (totalAttempts >= MAX_POLICY_PAGES) {
      Logger.log(`  ⏭️ 최대 접근 횟수(${MAX_POLICY_PAGES}) 도달 - 검색 중단`);
      break;
    }

    if (path.startsWith('http')) {
      totalAttempts++;
      try {
        const response = UrlFetchApp.fetch(path, {
          muteHttpExceptions: true,
          followRedirects: true,
        });

        if (response.getResponseCode() === 200) {
          collected.push({ url: path, html: response.getContentText() });
        }
      } catch {
        continue;
      }
    } else {
      for (const baseUrl of baseUrls) {
        if (totalAttempts >= MAX_POLICY_PAGES) break;

        totalAttempts++;
        try {
          const policyUrl = `${baseUrl}${path}`;
          const response = UrlFetchApp.fetch(policyUrl, {
            muteHttpExceptions: true,
            followRedirects: true,
          });

          if (response.getResponseCode() === 200) {
            collected.push({
              url: policyUrl,
              html: response.getContentText(),
            });
          }
        } catch {
          continue;
        }
      }
    }
  }

  Logger.log(
    `  📊 개인정보처리방침 수집 완료: ${collected.length}개 페이지 접근 성공`
  );
  return collected;
}

function analyzePGFromPrivacyPolicy(websiteUrl: string): Set<string> {
  const allPGs = new Set<string>();

  const pages = fetchPrivacyPolicyHtmls(websiteUrl);

  for (const { url, html } of pages) {
    const pgsFound = findPGInText(html);
    if (pgsFound.size > 0) {
      Logger.log(`  ✅ PG 발견: ${Array.from(pgsFound).join(', ')} (${url})`);
      pgsFound.forEach(pg => allPGs.add(pg));
      break;
    }
  }

  Logger.log(
    `  📊 개인정보처리방침 분석 완료: ${pages.length}개 접근, ${allPGs.size}개 PG 발견`
  );
  return allPGs;
}

function findPrivacyLinksFromHTML(html: string, baseUrl: string): string[] {
  const links: string[] = [];

  const privacyPatterns = [
    '개인정보처리방침',
    '개인정보취급방침',
    '개인정보보호정책',
    'privacypolicy',
    'privacy',
  ];

  const anchorPattern =
    /<a\s+[^>]*href=["']([^"']+)["'][^>]*>([\s\S]*?)<\/a>/gi;

  let match;
  while ((match = anchorPattern.exec(html)) !== null) {
    const href = match[1];
    const linkText = match[2].replace(/<[^>]+>/g, '').trim();
    const normalizedText = linkText.replace(/\s+/g, '').toLowerCase();

    const isPrivacyLink = privacyPatterns.some(pattern =>
      normalizedText.includes(pattern)
    );

    if (isPrivacyLink) {
      let link = href;

      if (link.startsWith('javascript:') || link.startsWith('#')) continue;
      if (link.startsWith('mailto:') || link.startsWith('tel:')) continue;

      if (link.startsWith('//')) {
        link = 'https:' + link;
      } else if (link.startsWith('/')) {
        links.push(link);
        Logger.log(
          `  🔗 개인정보처리방침 링크 발견: ${link} (텍스트: "${linkText}")`
        );
        continue;
      } else if (!link.startsWith('http')) {
        link = '/' + link;
      }

      links.push(link);
      const baseHostMatch = baseUrl.match(/^https?:\/\/([^/]+)/);
      const baseHost = baseHostMatch ? baseHostMatch[1] : '';
      const isExternal = baseHost && !link.includes(baseHost);
      Logger.log(
        `  🔗 개인정보처리방침 링크 발견: ${link} (텍스트: "${linkText}")${isExternal ? ' [외부]' : ''}`
      );
    }
  }

  return [...new Set(links)].slice(0, 10);
}

function findPGInText(html: string): Set<string> {
  const foundPGs = new Set<string>();

  const pgKeywords = [
    '결제',
    '정산',
    'PG',
    'payment',
    'gateway',
    '전자결제',
    '온라인결제',
    '신용카드',
    '간편결제',
    '위탁업체',
    '위탁업무',
  ];

  const knownPGCompanies = [
    '토스페이먼츠',
    '토스 페이먼츠',
    'TOSS PAYMENTS',
    'NHN KCP',
    'KCP',
    '네이버페이',
    '네이버 페이',
    'NAVER PAY',
    '카카오페이',
    '카카오 페이',
    'KAKAO PAY',
    '이니시스',
    'INICIS',
    'KG이니시스',
    'KG 이니시스',
    '나이스페이',
    '나이스페이먼츠',
    'NICEPAY',
    '다날',
    'DANAL',
    '페이코',
    'PAYCO',
    '엑심베이',
    'EXIMBAY',
    '페이레터',
    'PAYLETTER',
    '케이에스넷',
    'KSNET',
    '세틀뱅크',
    'SETTLEBANK',
    '스마트로',
    'SMARTRO',
    '갤럭시아',
    'GALAXIA',
    '헥토파이낸셜',
    'HECTO',
    '페이플',
    'PAYPLE',
  ];

  const pgNameMapping: Record<string, string> = {
    '토스페이먼츠': '토스페이먼츠',
    '토스 페이먼츠': '토스페이먼츠',
    'TOSS PAYMENTS': '토스페이먼츠',
    'NHN KCP': 'KCP',
    'KCP': 'KCP',
    '네이버페이': '네이버페이',
    '네이버 페이': '네이버페이',
    'NAVER PAY': '네이버페이',
    '카카오페이': '카카오페이',
    '카카오 페이': '카카오페이',
    'KAKAO PAY': '카카오페이',
    '이니시스': '이니시스',
    'INICIS': '이니시스',
    'KG이니시스': '이니시스',
    'KG 이니시스': '이니시스',
    '나이스페이': '나이스페이',
    '나이스페이먼츠': '나이스페이',
    'NICEPAY': '나이스페이',
    '다날': '다날',
    'DANAL': '다날',
    '페이코': '페이코',
    'PAYCO': '페이코',
    '엑심베이': '엑심베이',
    'EXIMBAY': '엑심베이',
    '페이레터': '페이레터',
    'PAYLETTER': '페이레터',
    '케이에스넷': '케이에스넷',
    'KSNET': '케이에스넷',
    '세틀뱅크': '세틀뱅크',
    'SETTLEBANK': '세틀뱅크',
    '스마트로': '스마트로',
    'SMARTRO': '스마트로',
    '갤럭시아': '갤럭시아',
    'GALAXIA': '갤럭시아',
    '헥토파이낸셜': '헥토파이낸셜',
    'HECTO': '헥토파이낸셜',
    '페이플': '페이플',
    'PAYPLE': '페이플',
  };

  const tablePattern = /<table[^>]*>([\s\S]*?)<\/table>/gi;
  const tableMatches = html.match(tablePattern);

  if (tableMatches) {
    for (const table of tableMatches) {
      const tableText = table
        .replace(/<[^>]+>/g, ' ')
        .replace(/&nbsp;/g, ' ')
        .replace(/\s+/g, ' ')
        .trim();

      const hasPGKeyword = pgKeywords.some(keyword =>
        tableText.toLowerCase().includes(keyword.toLowerCase())
      );

      if (hasPGKeyword) {
        const normalizedTableText = tableText.replace(/\s+/g, '').toLowerCase();

        for (const pgName of knownPGCompanies) {
          const normalizedPGName = pgName.replace(/\s+/g, '').toLowerCase();

          if (normalizedTableText.includes(normalizedPGName)) {
            const mappedName = pgNameMapping[pgName] || pgName;
            foundPGs.add(mappedName);
            Logger.log(
              `  💳 테이블에서 PG 발견: ${mappedName} (원본: ${pgName})`
            );
          }
        }
      }
    }
  }

  if (foundPGs.size === 0) {
    const plainText = html
      .replace(/<script[^>]*>[\s\S]*?<\/script>/gi, '')
      .replace(/<style[^>]*>[\s\S]*?<\/style>/gi, '')
      .replace(/<[^>]+>/g, ' ')
      .replace(/&nbsp;/g, ' ')
      .replace(/\s+/g, ' ')
      .trim();

    const normalizedText = plainText.replace(/\s+/g, '').toLowerCase();

    const hasPGContext = pgKeywords.some(keyword =>
      normalizedText.includes(keyword.toLowerCase().replace(/\s+/g, ''))
    );

    if (hasPGContext) {
      for (const pgName of knownPGCompanies) {
        const normalizedPGName = pgName.replace(/\s+/g, '').toLowerCase();

        if (normalizedText.includes(normalizedPGName)) {
          const mappedName = pgNameMapping[pgName] || pgName;
          foundPGs.add(mappedName);
          Logger.log(`  💳 전체 텍스트에서 PG 발견: ${mappedName}`);
        }
      }
    } else {
      Logger.log(`  ⚠️ 결제 관련 키워드가 없어서 PG 검색 스킵`);
    }
  }

  return foundPGs;
}
