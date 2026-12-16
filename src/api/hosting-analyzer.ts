/**
 * HTML 기반 호스팅사 분석 모듈
 */

import { fetchPrivacyPolicyHtmls } from './pg-analyzer';

/**
 * HTML에서 호스팅사 정보 분석 (패턴 매칭만)
 */
export function analyzeHostingFromHTML(
  htmlContent: string,
  websiteUrl: string
): string | null {
  try {
    Logger.log(`🔍 HTML에서 호스팅사 분석 시작: ${websiteUrl}`);

    // 패턴 매칭으로 호스팅사 검색
    const patternResult = analyzeHostingWithPatterns(htmlContent);
    if (patternResult) {
      Logger.log(`✅ 패턴 매칭으로 호스팅사 발견: ${patternResult}`);
      return patternResult;
    }

    Logger.log(`❌ 지정된 키워드로 호스팅사 미발견`);
    return null;
  } catch (error) {
    Logger.log(
      `❌ HTML 호스팅사 분석 오류: ${error instanceof Error ? error.message : String(error)}`
    );
    return null;
  }
}

/**
 * 패턴 매칭을 통한 빠른 호스팅사 분석
 */
function analyzeHostingWithPatterns(htmlContent: string): string | null {
  try {
    // 1. 메타 태그에서 호스팅 정보 추출
    const metaHosting = extractHostingFromMeta(htmlContent);
    if (metaHosting) return metaHosting;

    // 2. 스크립트 태그에서 호스팅 정보 추출
    const scriptHosting = extractHostingFromScripts(htmlContent);
    if (scriptHosting) return scriptHosting;

    // 3. 링크 태그에서 호스팅 정보 추출
    const linkHosting = extractHostingFromLinks(htmlContent);
    if (linkHosting) return linkHosting;

    // 4. 주석에서 호스팅 정보 추출
    const commentHosting = extractHostingFromComments(htmlContent);
    if (commentHosting) return commentHosting;

    // 5. 일반 텍스트에서 호스팅 정보 추출
    const textHosting = extractHostingFromText(htmlContent);
    if (textHosting) return textHosting;

    return null;
  } catch (error) {
    Logger.log(
      `❌ 패턴 매칭 분석 오류: ${error instanceof Error ? error.message : String(error)}`
    );
    return null;
  }
}

/**
 * Gemini API를 사용한 HTML 호스팅사 분석
 */
function analyzeHostingWithGemini(
  htmlContent: string,
  websiteUrl: string
): string | null {
  try {
    // HTML 축약 (토큰 제한 고려)
    const condensedHtml = condenseHTMLForAnalysis(htmlContent);

    const prompt = `다음 웹사이트의 HTML 코드를 분석하여 호스팅 서비스 제공업체를 찾아주세요.

웹사이트: ${websiteUrl}

HTML 코드:
${condensedHtml}

**중요한 규칙:**
1. 오직 제공된 HTML 코드 내에서만 판단하세요
2. 추측하거나 외부 지식을 사용하지 마세요
3. HTML에서 명확한 증거가 없으면 반드시 "알 수 없음"이라고 답하세요

**구조적 분석 방법:**
1. HTML 태그 속성에서 호스팅사 단서 찾기 (class, id, src, href 등)
2. CSS 파일 경로에서 호스팅사 도메인 확인
3. JavaScript 파일 경로에서 호스팅사 서비스 확인
4. 메타 태그에서 generator, powered-by 정보 확인
5. HTML 주석에서 호스팅사 정보 확인

**찾아야 할 패턴들:**
- 도메인: cafe24.com, shopify.com, wix.com, squarespace.com, webflow.com
- CSS 클래스: shopify-section, wp-block, wix-element, sqs-block
- JavaScript 변수: window.Shopify, window.Wix
- 메타 태그: generator="WordPress", name="shopify-checkout"
- 텍스트 패턴: "powered by", "built with", "hosted on"

**호스팅사 매핑:**
- cafe24, 카페24 → Cafe24
- shopify, myshopify → Shopify  
- wordpress.com → WordPress.com (플랫폼)
- wp-content, wp-includes, wp-admin → 자체구축 (자체 호스팅 WordPress)
- amazonaws.com, cloudfront.net, aws → 자체구축 (AWS)
- wix, wixstatic → Wix
- squarespace, sqsp → Squarespace
- webflow → Webflow
- godo, 고도몰, nhn → Godo Mall
- imweb, 아임웹 → Imweb
- gabia, 가비아, 가비아CNS → Gabia

명확한 증거가 발견되면 해당 호스팅사명만 답변하고, 발견되지 않으면 "알 수 없음"이라고만 답하세요.`;

    const response = callGeminiAPI(prompt);

    if (
      !response ||
      response.includes('정보 없음') ||
      response.includes('알 수 없음')
    ) {
      Logger.log(`❌ Gemini 호스팅사 분석 결과 없음`);
      return null;
    }

    // 응답 정제
    const cleanedResponse = response.trim().replace(/['"]/g, '');
    Logger.log(`✅ Gemini 호스팅사 분석 완료: ${cleanedResponse}`);

    return cleanedResponse;
  } catch (error) {
    Logger.log(
      `❌ Gemini 호스팅사 분석 오류: ${error instanceof Error ? error.message : String(error)}`
    );
    return null;
  }
}

/**
 * HTML을 분석용으로 축약
 */
function condenseHTMLForAnalysis(htmlContent: string): string {
  try {
    // 1. 스크립트와 스타일 태그 내용 제거 (태그는 유지)
    const condensed = htmlContent
      .replace(/<script[^>]*>[\s\S]*?<\/script>/gi, '<script></script>')
      .replace(/<style[^>]*>[\s\S]*?<\/style>/gi, '<style></style>');

    // 2. 중요한 태그들만 추출
    const importantTags = [
      /<meta[^>]*>/gi,
      /<link[^>]*>/gi,
      /<script[^>]*src[^>]*>/gi,
      /<!--[\s\S]*?-->/g,
      /<title[^>]*>[\s\S]*?<\/title>/gi,
    ];

    let extractedContent = '';
    importantTags.forEach(pattern => {
      const matches = condensed.match(pattern);
      if (matches) {
        extractedContent += matches.join('\n') + '\n';
      }
    });

    // 4. 호스팅 관련 키워드가 포함된 텍스트 추출 (확장)
    const textContent = htmlContent
      .replace(/<[^>]*>/g, ' ')
      .replace(/\s+/g, ' ');
    const hostingKeywords = [
      'powered by',
      'hosted by',
      'built with',
      'created with',
      'made with',
      'hosting',
      '호스팅',
      '제공',
      'shopify',
      'wordpress',
      'wix',
      'squarespace',
      'webflow',
    ];

    hostingKeywords.forEach(keyword => {
      const pattern = new RegExp(`.{0,100}${keyword}.{0,100}`, 'gi');
      const matches = textContent.match(pattern);
      if (matches) {
        extractedContent += '\n호스팅 관련 텍스트:\n' + matches.join('\n');
      }
    });

    // 4. 길이 제한 (15KB)
    if (extractedContent.length > 15000) {
      extractedContent = extractedContent.substring(0, 15000) + '...';
    }

    return extractedContent || condensed.substring(0, 10000);
  } catch (error) {
    Logger.log(
      `❌ HTML 축약 오류: ${error instanceof Error ? error.message : String(error)}`
    );
    return htmlContent.substring(0, 10000);
  }
}

/**
 * BuiltWith API를 사용한 호스팅사 분석
 */
function analyzeHostingWithBuiltWith(websiteUrl: string): string | null {
  try {
    const BUILTWITH_API_KEY =
      PropertiesService.getScriptProperties().getProperty('BUILTWITH_API_KEY');
    if (!BUILTWITH_API_KEY) {
      Logger.log('❌ BUILTWITH_API_KEY가 설정되지 않음');
      return null;
    }

    const domain = websiteUrl.replace(/^https?:\/\//, '').replace(/\/.*$/, '');
    Logger.log(`🔍 BuiltWith Free API로 호스팅사 분석: ${domain}`);

    // Free API 엔드포인트 사용
    const response = UrlFetchApp.fetch(
      `https://api.builtwith.com/free1/api.json?KEY=${BUILTWITH_API_KEY}&LOOKUP=${domain}`,
      {
        method: 'get',
        headers: {
          'User-Agent': 'Google Apps Script BuiltWith Integration',
        },
      }
    );

    if (response.getResponseCode() !== 200) {
      Logger.log(
        `❌ BuiltWith Free API 호출 실패: ${response.getResponseCode()}`
      );
      return null;
    }

    const data = JSON.parse(response.getContentText());

    // Free API 응답 구조: {domain, groups: [...]}
    if (!data.groups || !Array.isArray(data.groups)) {
      Logger.log('❌ BuiltWith Free API 응답에 groups 배열 없음');
      Logger.log('📊 실제 응답 구조:', JSON.stringify(data, null, 2));
      return null;
    }

    const hostingTechnologies: string[] = [];

    // groups 배열에서 호스팅 관련 그룹 찾기
    for (const group of data.groups) {
      if (!group.name) continue;

      const groupName = group.name.toLowerCase();

      // 호스팅 관련 그룹 확인
      if (
        groupName === 'hosting' ||
        groupName === 'shop' ||
        groupName === 'cdn'
      ) {
        Logger.log(`🔍 ${group.name} 그룹에서 호스팅 정보 확인 중...`);

        // 그룹명 기반 호스팅사 매핑
        if (groupName === 'shop' && group.categories) {
          for (const category of group.categories) {
            if (category.name && (category.live > 0 || category.dead > 0)) {
              const hostingProvider = mapFreeAPIToHostingProvider(
                category.name
              );
              if (hostingProvider) {
                hostingTechnologies.push(hostingProvider);
                Logger.log(
                  `✅ 카테고리에서 발견: ${category.name} -> ${hostingProvider}`
                );
              }
            }
          }
        }

        // 호스팅 그룹에서 구체적 카테고리 매핑
        if (groupName === 'hosting' && group.categories) {
          for (const category of group.categories) {
            if (category.name && (category.live > 0 || category.dead > 0)) {
              const hostingProvider = mapFreeAPIToHostingProvider(
                category.name
              );
              if (hostingProvider) {
                hostingTechnologies.push(hostingProvider);
                Logger.log(
                  `✅ 호스팅 카테고리에서 발견: ${category.name} -> ${hostingProvider}`
                );
              }
            }
          }

          // 호스팅 그룹에 카테고리가 없거나 매핑되지 않은 경우 자체구축으로 판단
          if (hostingTechnologies.length === 0 && group.live > 0) {
            hostingTechnologies.push('자체구축');
            Logger.log(
              `✅ 호스팅 그룹 감지되었으나 구체적 서비스 미발견 -> 자체구축`
            );
          }
        }
      }
    }

    const uniqueHosting = [...new Set(hostingTechnologies)];
    if (uniqueHosting.length > 0) {
      Logger.log(`✅ BuiltWith Free API로 호스팅사 발견: ${uniqueHosting[0]}`);
      return uniqueHosting[0];
    }

    Logger.log('❌ BuiltWith Free API에서 호스팅사 미발견');
    return null;
  } catch (error) {
    Logger.log(
      `❌ BuiltWith Free API 호출 오류: ${error instanceof Error ? error.message : String(error)}`
    );
    return null;
  }
}

/**
 * BuiltWith Free API 카테고리명을 호스팅사명으로 매핑
 */
function mapFreeAPIToHostingProvider(categoryName: string): string | null {
  if (!categoryName) return null;

  const name = categoryName.toLowerCase();

  // Shopify 관련 카테고리들
  if (name.includes('shopify')) return 'Shopify';
  if (name === 'hosted solution') return 'Shopify'; // shop 그룹의 hosted solution
  if (name === 'non platform') return 'Custom E-commerce';

  // 호스팅 관련 카테고리들 - 일반적인 카테고리는 자체구축으로 분류
  if (name === 'cloud hosting') return '자체구축';
  if (name === 'cloud paas') return '자체구축';
  if (name === 'us hosting') return '자체구축';
  if (name === 'indian hosting') return '자체구축';
  if (name === 'german hosting') return '자체구축';
  if (name === 'irish hosting') return '자체구축';
  if (name === 'australian hosting') return '자체구축';
  if (name === 'dedicated hosting') return '자체구축';
  if (name === 'vps hosting') return '자체구축';
  if (name === 'server location') return '자체구축';
  if (name === 'web hosting') return '자체구축';
  if (
    name.includes('hosting') &&
    !name.includes('cafe24') &&
    !name.includes('imweb') &&
    !name.includes('gabia') &&
    !name.includes('godo')
  )
    return '자체구축';

  // CDN 및 클라우드 서비스들 (Cloudflare, AWS는 자체구축으로 분류)
  if (name.includes('cloudflare')) return '자체구축';
  if (name.includes('aws')) return '자체구축';
  if (name.includes('amazon')) return '자체구축';
  if (name.includes('google cloud')) return 'Google Cloud';
  if (name.includes('azure')) return 'Microsoft Azure';
  if (name.includes('netlify')) return 'Netlify';
  if (name.includes('vercel')) return 'Vercel';
  if (name.includes('heroku')) return 'Heroku';
  if (name.includes('digitalocean')) return 'DigitalOcean';

  // 웹사이트 빌더 플랫폼들
  if (name.includes('wordpress.com')) return 'WordPress.com';
  if (name.includes('wordpress')) return '자체구축';
  if (name.includes('wix')) return 'Wix';
  if (name.includes('squarespace')) return 'Squarespace';
  if (name.includes('webflow')) return 'Webflow';
  if (name.includes('weebly')) return 'Weebly';
  if (name.includes('jimdo')) return 'Jimdo';

  // 한국 호스팅 서비스들
  if (name.includes('cafe24')) return 'Cafe24';
  if (name.includes('imweb')) return 'Imweb';
  if (name.includes('sixshop')) return 'SixShop';
  if (name.includes('gabia')) return 'Gabia';
  if (name.includes('hosting.kr')) return 'Hosting.kr';
  if (name.includes('godo')) return 'Godo Mall';
  if (name.includes('wisa')) return 'WISA';
  if (name.includes('github pages')) return 'GitHub Pages';

  // 자체구축/커스텀 호스팅 식별
  if (name === 'custom' || name === 'self hosted' || name === 'private hosting')
    return '자체구축';
  if (name === 'unknown hosting' || name === 'generic hosting')
    return '자체구축';
  if (name.includes('azure') || name.includes('microsoft'))
    return 'Microsoft Azure';

  return null;
}

/**
 * BuiltWith 기술명을 호스팅사명으로 매핑 (Domain API용)
 */
function mapBuiltWithToHostingProvider(technology: any): string | null {
  if (!technology.Name) return null;

  const techName = technology.Name.toLowerCase();
  const categories = technology.Categories || [];

  // 호스팅 관련 카테고리 확인
  const hostingCategories = [
    'hosting',
    'ecommerce',
    'cms',
    'web-hosting',
    'cloud-hosting',
  ];
  const isHostingRelated = categories.some((cat: string) =>
    hostingCategories.some(hostCat => cat.toLowerCase().includes(hostCat))
  );

  // 알려진 호스팅사 매핑
  const hostingMappings = {
    'shopify': 'Shopify',
    'wordpress.com': 'WordPress.com',
    'wordpress': '자체구축',
    'wix': 'Wix',
    'squarespace': 'Squarespace',
    'webflow': 'Webflow',
    'cafe24': 'Cafe24',
    'godo': 'Godo Mall',
    'imweb': 'Imweb',
    'gabia': 'Gabia',
    'amazon web services': '자체구축',
    'aws': '자체구축',
    'vercel': 'Vercel',
    'netlify': 'Netlify',
    'github pages': 'GitHub Pages',
    'cloudflare': '자체구축',
    'google cloud': 'Google Cloud',
    'microsoft azure': 'Azure',
  };

  // 직접 매핑 확인
  for (const [key, value] of Object.entries(hostingMappings)) {
    if (techName.includes(key)) {
      return value;
    }
  }

  // 호스팅 관련 카테고리이면서 알려진 서비스인 경우
  if (isHostingRelated && technology.Name) {
    return technology.Name;
  }

  return null;
}

/**
 * 🤖 Gemini AI로 호스팅사 분석 (최후의 수단) - fallback 적용
 */
function callGeminiAPI(prompt: string): string | null {
  try {
    const GEMINI_API_KEY =
      PropertiesService.getScriptProperties().getProperty('GEMINI_API_KEY');
    if (!GEMINI_API_KEY) {
      Logger.log('❌ GEMINI_API_KEY가 설정되지 않음');
      return null;
    }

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
              headers: { 'Content-Type': 'application/json' },
              payload: JSON.stringify({
                contents: [{ parts: [{ text: prompt }] }],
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

    if (!response || response.getResponseCode() !== 200) {
      Logger.log(`❌ 모든 Gemini 모델 실패`);
      return null;
    }

    const result = JSON.parse(response.getContentText())?.candidates?.[0]
      ?.content?.parts?.[0]?.text;
    return result || null;
  } catch (error) {
    Logger.log(
      `❌ Gemini API 호출 오류: ${error instanceof Error ? error.message : String(error)}`
    );
    return null;
  }
}

/**
 * 메타 태그에서 호스팅 정보 추출
 */
function extractHostingFromMeta(htmlContent: string): string | null {
  const metaPatterns = [
    /<meta[^>]*name=['"](generator|hosting|powered-by|platform)['"'][^>]*content=['"]([^'"]*)['"]/gi,
    /<meta[^>]*content=['"]([^'"]*)['"'][^>]*name=['"](generator|hosting|powered-by|platform)['"]/gi,
  ];

  for (const pattern of metaPatterns) {
    const matches = htmlContent.matchAll(pattern);
    for (const match of matches) {
      const content = match[2] || match[1];
      const hosting = identifyHostingProvider(content);
      if (hosting) return hosting;
    }
  }

  return null;
}

/**
 * 스크립트 태그에서 호스팅 정보 추출 (개선된 버전)
 */
function extractHostingFromScripts(htmlContent: string): string | null {
  // 1. 스크립트 src에서 호스팅 정보 찾기
  const scriptPattern = /<script[^>]*src=['"]([^'"]*)['"]/gi;
  const matches = htmlContent.matchAll(scriptPattern);

  for (const match of matches) {
    const src = match[1];
    const hosting = identifyHostingProvider(src);
    if (hosting) return hosting;
  }

  // 2. 스크립트 내용에서도 호스팅 정보 찾기
  const scriptContentPattern = /<script[^>]*>([\s\S]*?)<\/script>/gi;
  const contentMatches = htmlContent.matchAll(scriptContentPattern);

  for (const match of contentMatches) {
    const scriptContent = match[1];

    // Cafe24 특화 패턴들
    if (
      scriptContent.includes('window.CAFE24') ||
      scriptContent.includes('CAFE24API') ||
      scriptContent.includes('cafe24.com') ||
      scriptContent.includes('cafe24api.com')
    ) {
      return 'Cafe24';
    }

    const hosting = identifyHostingProvider(scriptContent);
    if (hosting) return hosting;
  }

  return null;
}

/**
 * 링크 태그에서 호스팅 정보 추출
 */
function extractHostingFromLinks(htmlContent: string): string | null {
  const linkPattern = /<link[^>]*href=['"]([^'"]*)['"]/gi;
  const matches = htmlContent.matchAll(linkPattern);

  for (const match of matches) {
    const href = match[1];
    const hosting = identifyHostingProvider(href);
    if (hosting) return hosting;
  }

  return null;
}

/**
 * HTML 주석에서 호스팅 정보 추출
 */
function extractHostingFromComments(htmlContent: string): string | null {
  const commentPattern = /<!--([\s\S]*?)-->/gi;
  const matches = htmlContent.matchAll(commentPattern);

  for (const match of matches) {
    const comment = match[1];
    const hosting = identifyHostingProvider(comment);
    if (hosting) return hosting;
  }

  return null;
}

/**
 * 일반 텍스트에서 호스팅 정보 추출
 */
function extractHostingFromText(htmlContent: string): string | null {
  // HTML 태그 제거
  const textContent = htmlContent.replace(/<[^>]*>/g, ' ').replace(/\s+/g, ' ');

  // 🆕 한국어 호스팅사 표기 패턴 강화
  const hostingKeywords = [
    // 영어 패턴
    'powered by',
    'hosted by',
    'hosting by',
    'built with',
    'created with',

    // 한국어 패턴 (구체적)
    '호스팅제공자',
    '호스팅 제공자',
    '호스팅제공',
    '호스팅 제공',
    '호스팅업체',
    '호스팅 업체',
    '호스팅서비스',
    '호스팅 서비스',
    '제작및호스팅',
    '제작 및 호스팅',
    '웹호스팅',
    '웹 호스팅',

    // 일반 패턴
    '호스팅',
    '제공',
  ];

  for (const keyword of hostingKeywords) {
    // 한글 패턴: "호스팅제공자: imweb" 같은 형태 매칭
    const pattern = new RegExp(
      `${keyword}[\\s:：]*([가-힣a-zA-Z0-9\\s]{2,30})`,
      'gi'
    );
    const matches = textContent.matchAll(pattern);

    for (const match of matches) {
      const text = match[1].trim();
      const hosting = identifyHostingProvider(text);
      if (hosting) {
        Logger.log(
          `✅ 한국어 텍스트에서 호스팅사 발견: "${keyword}: ${text}" -> ${hosting}`
        );
        return hosting;
      }
    }
  }

  return null;
}

/**
 * 텍스트에서 호스팅 제공업체 식별 (지정된 키워드만)
 */
function identifyHostingProvider(text: string): string | null {
  if (!text) return null;

  // 🆕 한국 호스팅사 특화 패턴 (우선순위 높음)
  const hostingPatterns = [
    // Cafe24 - 가장 상세한 패턴들
    {
      pattern:
        /(cafe24\.com|cafe24api\.com|echosting\.cafe24|ec-static\.cafe24|img\.cafe24)/i,
      name: 'Cafe24',
    },
    { pattern: /window\.CAFE24|CAFE24API|CAFE24\.API/i, name: 'Cafe24' },
    { pattern: /(cafe24|카페24)/i, name: 'Cafe24' },

    // 가비아 (가비아CNS 포함)
    {
      pattern: /(gabia\.com|hosting\.gabia|ns\.gabia|gabiaCNS)/i,
      name: 'Gabia',
    },
    { pattern: /(gabia|가비아CNS|가비아)/i, name: 'Gabia' },

    // 고도몰 (NHN 커머스)
    {
      pattern: /(godomall|godo5\.com|godoweb|nhn.*commerce|nhncommerce)/i,
      name: 'Godo Mall',
    },
    { pattern: /(godo|고도몰)/i, name: 'Godo Mall' },

    // 아임웹
    { pattern: /(imweb\.me|imwebcdn|imweb-)/i, name: 'Imweb' },
    { pattern: /(imweb|아임웹)/i, name: 'Imweb' },

    // Wix (글로벌 플랫폼)
    {
      pattern:
        /(wixstatic\.com|wixsite\.com|static\.wix\.com|wixdns\.net|parastorage\.com)/i,
      name: 'Wix',
    },
    { pattern: /(wix-code|wix-image|wix-text|wix-element|_wix)/i, name: 'Wix' },

    // 기타 한국 호스팅
    { pattern: /(sixshop|식스샵)/i, name: 'SixShop' },
    { pattern: /(wisa)/i, name: 'WISA' },
    { pattern: /(hosting\.kr|호스팅케이알)/i, name: 'Hosting.kr' },

    // 한국 IDC/호스팅 사전 보강
    { pattern: /(makeshop|메이크샵)/i, name: 'Makeshop' },
    { pattern: /(whois|후이즈)/i, name: '후이즈' },
    { pattern: /(smileserv|스마일서브)/i, name: '스마일서브' },
    { pattern: /(inet\b|아이네트호스팅|아이네트)/i, name: '아이네트호스팅' },
    { pattern: /(닷네임코리아|dotname)/i, name: '닷네임코리아' },
    { pattern: /(코리아서버호스팅)/i, name: '코리아서버호스팅' },
    { pattern: /(가비아CNS|가비아cns)/i, name: 'Gabia' },
    {
      pattern: /(ncloud|naver\s*cloud|네이버\s*클라우드)/i,
      name: '네이버 클라우드',
    },
    { pattern: /(kt\s*cloud|kt클라우드|케이티클라우드)/i, name: 'KT클라우드' },
    { pattern: /(kakao\s*cloud|카카오클라우드)/i, name: '카카오클라우드' },
    { pattern: /(아마존웹서비스|amazon\s*web\s*services)/i, name: '자체구축' },

    // 글로벌 호스팅 업체들
    {
      pattern: /(shopify|myshopify\.com|shopify-section|window\.Shopify)/i,
      name: 'Shopify',
    },
    {
      pattern: /(wp-content|wp-includes|wp-admin|wp-json)/i,
      name: '자체구축',
    },
    {
      pattern: /(squarespace|sqsp\.net|squarespace-cdn)/i,
      name: 'Squarespace',
    },
    { pattern: /(webflow|webflow\.com|webflow\.io)/i, name: 'Webflow' },

    // 클라우드 호스팅 (AWS는 자체구축으로 분류)
    { pattern: /(amazonaws\.com|cloudfront\.net|aws-)/i, name: '자체구축' },
    { pattern: /(vercel\.app|vercel\.com|_vercel)/i, name: 'Vercel' },
    { pattern: /(netlify\.app|netlify\.com|_netlify)/i, name: 'Netlify' },
    { pattern: /(github\.io|pages\.github)/i, name: 'GitHub Pages' },

    // CSS 클래스명 기반 패턴들
    { pattern: /(shopify-section|shopify-theme)/i, name: 'Shopify' },
    { pattern: /(wp-block|wp-element|elementor)/i, name: '자체구축' },
    { pattern: /(sqs-block|squarespace-)/i, name: 'Squarespace' },

    // 일반적인 패턴들 (동적 추출)
    { pattern: /powered by\s+([a-zA-Z0-9\s가-힣]+)/i, name: null },
    { pattern: /built with\s+([a-zA-Z0-9\s가-힣]+)/i, name: null },
    { pattern: /hosted (?:on|by)\s+([a-zA-Z0-9\s가-힣]+)/i, name: null },
  ];

  for (const { pattern, name } of hostingPatterns) {
    const match = text.match(pattern);
    if (match) {
      // 동적 추출 패턴인 경우 (name이 null)
      if (name === null && match[1]) {
        return match[1].trim();
      }
      // 고정 이름 패턴인 경우
      if (name) {
        return name;
      }
    }
  }

  return null;
}

/**
 * 호스팅 관련 위탁/수탁 항목임을 가리키는 키워드
 */
const PRIVACY_HOSTING_KEYWORDS = [
  '호스팅',
  '호스팅사',
  '웹호스팅',
  '서버',
  '서버운영',
  '서버 운영',
  '서버관리',
  'IDC',
  '인프라',
  '클라우드',
  '전산',
  '시스템 운영',
  'hosting',
  'server',
];

/**
 * 처리방침의 위탁/수탁 행·문장에서 수탁사명을 한국 IDC/호스팅 사전으로 직접 매핑
 */
function mapKoreanHostingFromText(text: string): string | null {
  if (!text) return null;

  const koreanHostingMappings: { pattern: RegExp; name: string }[] = [
    { pattern: /(cafe24|카페24)/i, name: 'Cafe24' },
    { pattern: /(가비아\s*cns|가비아|gabia)/i, name: 'Gabia' },
    { pattern: /(makeshop|메이크샵)/i, name: 'Makeshop' },
    {
      pattern: /(nhn\s*커머스|nhn\s*commerce|고도몰|godo)/i,
      name: 'Godo Mall',
    },
    { pattern: /(아임웹|imweb)/i, name: 'Imweb' },
    { pattern: /(식스샵|sixshop)/i, name: 'SixShop' },
    { pattern: /(후이즈|whois)/i, name: '후이즈' },
    { pattern: /(스마일서브|smileserv)/i, name: '스마일서브' },
    { pattern: /(아이네트호스팅|아이네트|inet)/i, name: '아이네트호스팅' },
    { pattern: /(닷네임코리아|dotname)/i, name: '닷네임코리아' },
    { pattern: /(코리아서버호스팅)/i, name: '코리아서버호스팅' },
    { pattern: /(호스팅케이알|hosting\.kr)/i, name: 'Hosting.kr' },
    {
      pattern: /(kt\s*클라우드|kt\s*cloud|케이티클라우드)/i,
      name: 'KT클라우드',
    },
    {
      pattern: /(네이버\s*클라우드|naver\s*cloud|ncloud)/i,
      name: '네이버 클라우드',
    },
    { pattern: /(카카오클라우드|kakao\s*cloud)/i, name: '카카오클라우드' },
    {
      pattern: /(아마존웹서비스|amazon\s*web\s*services|aws)/i,
      name: '자체구축',
    },
  ];

  for (const { pattern, name } of koreanHostingMappings) {
    if (pattern.test(text)) {
      return name;
    }
  }

  return null;
}

/**
 * 위탁/수탁 표 또는 평문에서 호스팅 관련 행·문장을 찾아 수탁사명을 추출
 */
function findHostingInPolicyHTML(html: string): string | null {
  const hasHostingKeyword = (text: string): boolean =>
    PRIVACY_HOSTING_KEYWORDS.some(keyword =>
      text.toLowerCase().includes(keyword.toLowerCase())
    );

  const resolve = (text: string): string | null =>
    identifyHostingProvider(text) || mapKoreanHostingFromText(text);

  // 1. 위탁/수탁 표 순회 (<table> → <tr> → <td/th> 텍스트화)
  const tablePattern = /<table[^>]*>([\s\S]*?)<\/table>/gi;
  const tableMatches = html.match(tablePattern);

  if (tableMatches) {
    for (const table of tableMatches) {
      const rowPattern = /<tr[^>]*>([\s\S]*?)<\/tr>/gi;
      const rows = table.match(rowPattern);
      if (!rows) continue;

      for (const row of rows) {
        const cellPattern = /<t[dh][^>]*>([\s\S]*?)<\/t[dh]>/gi;
        const cells = row.match(cellPattern);
        if (!cells) continue;

        const rowText = cells
          .map(cell =>
            cell
              .replace(/<[^>]+>/g, ' ')
              .replace(/&nbsp;/g, ' ')
              .replace(/\s+/g, ' ')
              .trim()
          )
          .join(' ');

        if (hasHostingKeyword(rowText)) {
          const hosting = resolve(rowText);
          if (hosting) {
            Logger.log(`  🖥️ 처리방침 표에서 호스팅사 발견: ${hosting}`);
            return hosting;
          }
        }
      }
    }
  }

  // 2. 평문 폴백 (호스팅 키워드가 포함된 문장에서만 수탁사명 추출)
  const plainText = html
    .replace(/<script[^>]*>[\s\S]*?<\/script>/gi, '')
    .replace(/<style[^>]*>[\s\S]*?<\/style>/gi, '')
    .replace(/<[^>]+>/g, ' ')
    .replace(/&nbsp;/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();

  const sentences = plainText.split(/[.\n。·•|]/);
  for (const sentence of sentences) {
    if (hasHostingKeyword(sentence)) {
      const hosting = resolve(sentence);
      if (hosting) {
        Logger.log(`  🖥️ 처리방침 평문에서 호스팅사 발견: ${hosting}`);
        return hosting;
      }
    }
  }

  return null;
}

/**
 * 개인정보 처리방침 페이지의 위탁/수탁 항목에서 호스팅사 추출
 */
export function extractHostingFromPrivacyPolicy(
  websiteUrl: string
): string | null {
  try {
    Logger.log(`🔍 처리방침 기반 호스팅사 분석 시작: ${websiteUrl}`);

    const pages = fetchPrivacyPolicyHtmls(websiteUrl);
    for (const { url, html } of pages) {
      const hosting = findHostingInPolicyHTML(html);
      if (hosting) {
        Logger.log(`✅ 처리방침에서 호스팅사 발견: ${hosting} (${url})`);
        return hosting;
      }
    }

    Logger.log(`❌ 처리방침에서 호스팅사 미발견`);
    return null;
  } catch (error) {
    Logger.log(
      `❌ 처리방침 호스팅사 분석 오류: ${error instanceof Error ? error.message : String(error)}`
    );
    return null;
  }
}

/**
 * DNS 네임서버 조회를 통한 호스팅사 식별
 */
function analyzeHostingFromDNS(websiteUrl: string): string | null {
  try {
    const domain = websiteUrl
      .replace(/^https?:\/\//, '')
      .replace(/^www\./, '')
      .replace(/\/.*$/, '')
      .toLowerCase();

    Logger.log(`🔍 DNS 조회 시작: ${domain}`);

    const nsResult = analyzeFromNSRecord(domain);
    if (nsResult) return nsResult;

    const cnameResult = analyzeFromCNAMERecord(domain);
    if (cnameResult) return cnameResult;

    const aResult = analyzeFromARecord(domain);
    if (aResult) return aResult;

    Logger.log(`❌ DNS 레코드 분석 실패`);
    return null;
  } catch (error) {
    Logger.log(
      `❌ DNS 조회 오류: ${error instanceof Error ? error.message : String(error)}`
    );
    return null;
  }
}

function analyzeFromNSRecord(domain: string): string | null {
  try {
    const response = UrlFetchApp.fetch(
      `https://dns.google/resolve?name=${domain}&type=NS`,
      { method: 'get', muteHttpExceptions: true }
    );

    if (response.getResponseCode() !== 200) return null;

    const data = JSON.parse(response.getContentText());
    if (!data.Answer || data.Answer.length === 0) return null;

    const nameservers = data.Answer.map((record: { data: string }) =>
      record.data.toLowerCase()
    );
    Logger.log(`📋 NS 레코드: ${nameservers.join(', ')}`);

    const nameserverMappings = [
      {
        pattern: /ns\d*\.cafe24\.com|dns\.cafe24|cafe24\.co\.kr/,
        name: 'Cafe24',
      },
      { pattern: /cafe24/, name: 'Cafe24' },
      {
        pattern: /ns\d*\.gabia\.|gabia\.com|gabia\.co\.kr|gabiacns/,
        name: 'Gabia',
      },
      { pattern: /nhncommerce|godomall|godo\.co\.kr/, name: 'Godo Mall' },
      { pattern: /imweb/, name: 'Imweb' },
      { pattern: /hosting\.kr/, name: 'Hosting.kr' },
      { pattern: /sixshop/, name: 'SixShop' },
      { pattern: /wisa/, name: 'WISA' },
      { pattern: /makeshop/, name: 'Makeshop' },
      { pattern: /wixdns\.net|wix\.com/, name: 'Wix' },
      { pattern: /shopify\.com/, name: 'Shopify' },
      { pattern: /squarespace/, name: 'Squarespace' },
      { pattern: /webflow/, name: 'Webflow' },
      { pattern: /wordpress\.com/, name: 'WordPress.com' },
      { pattern: /vercel/, name: 'Vercel' },
      { pattern: /netlify/, name: 'Netlify' },
    ];

    for (const ns of nameservers) {
      for (const { pattern, name } of nameserverMappings) {
        if (pattern.test(ns)) {
          Logger.log(`✅ NS 레코드로 호스팅사 발견: ${name} (${ns})`);
          return name;
        }
      }
    }

    return null;
  } catch {
    return null;
  }
}

function analyzeFromCNAMERecord(domain: string): string | null {
  try {
    const wwwDomain = domain.startsWith('www.') ? domain : `www.${domain}`;
    const response = UrlFetchApp.fetch(
      `https://dns.google/resolve?name=${wwwDomain}&type=CNAME`,
      { method: 'get', muteHttpExceptions: true }
    );

    if (response.getResponseCode() !== 200) return null;

    const data = JSON.parse(response.getContentText());
    if (!data.Answer || data.Answer.length === 0) return null;

    const cnames = data.Answer.map((record: { data: string }) =>
      record.data.toLowerCase()
    );
    Logger.log(`📋 CNAME 레코드: ${cnames.join(', ')}`);

    const cnameMappings = [
      { pattern: /echosting\.cafe24|cafe24\.com|cafe24api/, name: 'Cafe24' },
      { pattern: /gabia\.io|gabia\.com|gabiacns/, name: 'Gabia' },
      { pattern: /godo\.co\.kr|godomall/, name: 'Godo Mall' },
      { pattern: /imweb\.me/, name: 'Imweb' },
      { pattern: /sixshop/, name: 'SixShop' },
      { pattern: /myshopify\.com|shopify/, name: 'Shopify' },
      { pattern: /wixsite\.com|wix\.com/, name: 'Wix' },
      { pattern: /squarespace/, name: 'Squarespace' },
      { pattern: /webflow\.io/, name: 'Webflow' },
      { pattern: /wordpress\.com/, name: 'WordPress.com' },
      { pattern: /vercel\.app|vercel-dns/, name: 'Vercel' },
      { pattern: /netlify\.app/, name: 'Netlify' },
      { pattern: /github\.io/, name: 'GitHub Pages' },
    ];

    for (const cname of cnames) {
      for (const { pattern, name } of cnameMappings) {
        if (pattern.test(cname)) {
          Logger.log(`✅ CNAME 레코드로 호스팅사 발견: ${name} (${cname})`);
          return name;
        }
      }
    }

    return null;
  } catch {
    return null;
  }
}

function analyzeFromARecord(domain: string): string | null {
  try {
    const response = UrlFetchApp.fetch(
      `https://dns.google/resolve?name=${domain}&type=A`,
      { method: 'get', muteHttpExceptions: true }
    );

    if (response.getResponseCode() !== 200) return null;

    const data = JSON.parse(response.getContentText());
    if (!data.Answer || data.Answer.length === 0) return null;

    const ips = data.Answer.filter(
      (record: { type: number }) => record.type === 1
    ).map((record: { data: string }) => record.data);
    Logger.log(`📋 A 레코드 IP: ${ips.join(', ')}`);

    const cafe24Ranges = [
      '27.0.236.',
      '27.0.237.',
      '115.68.',
      '121.254.',
      '183.111.',
      '222.122.',
      '211.218.',
      '1.234.',
    ];
    const gabiaRanges = ['121.78.', '211.234.', '211.233.'];
    const godoRanges = ['211.115.', '211.47.'];

    for (const ip of ips) {
      for (const range of cafe24Ranges) {
        if (ip.startsWith(range)) {
          Logger.log(`✅ A 레코드 IP로 호스팅사 발견: Cafe24 (${ip})`);
          return 'Cafe24';
        }
      }
      for (const range of gabiaRanges) {
        if (ip.startsWith(range)) {
          Logger.log(`✅ A 레코드 IP로 호스팅사 발견: Gabia (${ip})`);
          return 'Gabia';
        }
      }
      for (const range of godoRanges) {
        if (ip.startsWith(range)) {
          Logger.log(`✅ A 레코드 IP로 호스팅사 발견: Godo Mall (${ip})`);
          return 'Godo Mall';
        }
      }
    }

    return null;
  } catch {
    return null;
  }
}

/**
 * 웹사이트 HTML 가져오기
 */
export function fetchWebsiteHTML(websiteUrl: string): string | null {
  try {
    Logger.log(`🌐 웹사이트 HTML 가져오기: ${websiteUrl}`);

    // URL 정규화
    let url = websiteUrl;
    if (!url.startsWith('http://') && !url.startsWith('https://')) {
      url = 'https://' + url;
    }

    // 다양한 User-Agent로 재시도 로직 (더 많은 옵션 추가)
    const userAgents = [
      // 최신 Chrome (Windows)
      'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36',
      // Safari (macOS)
      'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Safari/537.36',
      // Firefox (Windows)
      'Mozilla/5.0 (Windows NT 10.0; Win64; x64; rv:120.0) Gecko/20100101 Firefox/120.0',
      // Edge (Windows)
      'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36 Edg/120.0.0.0',
      // Chrome (Android)
      'Mozilla/5.0 (Linux; Android 10; SM-G973F) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Mobile Safari/537.36',
      // Safari (iPhone)
      'Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.0 Mobile/15E148 Safari/604.1',
      // 일반적인 브라우저 (구형)
      'Mozilla/5.0 (Windows NT 6.1; WOW64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/91.0.4472.124 Safari/537.36',
      // 검색엔진 봇 (일부 사이트에서 허용)
      'Mozilla/5.0 (compatible; Googlebot/2.1; +http://www.google.com/bot.html)',
    ];

    for (const userAgent of userAgents) {
      try {
        const response = UrlFetchApp.fetch(url, {
          method: 'get',
          followRedirects: true,
          muteHttpExceptions: true,
          headers: {
            'User-Agent': userAgent,
            'Accept':
              'text/html,application/xhtml+xml,application/xml;q=0.9,image/webp,*/*;q=0.8',
            'Accept-Language': 'ko-KR,ko;q=0.9,en;q=0.8',
            'Accept-Encoding': 'gzip, deflate',
            'Connection': 'keep-alive',
            'Upgrade-Insecure-Requests': '1',
          },
        });

        const responseCode = response.getResponseCode();
        if (responseCode === 200) {
          const htmlContent = response.getContentText();

          // HTTP 헤더에서 서버 정보 추출 및 로깅
          const headers = response.getAllHeaders() as Record<string, string>;
          const serverHeader = headers['Server'] || headers['server'];
          const xPoweredBy = headers['X-Powered-By'] || headers['x-powered-by'];

          if (serverHeader) {
            Logger.log(`🖥️ Server 헤더: ${serverHeader}`);
          }
          if (xPoweredBy) {
            Logger.log(`⚡ X-Powered-By 헤더: ${xPoweredBy}`);
          }

          Logger.log(
            `✅ HTML 가져오기 성공 (${htmlContent.length} 문자, User-Agent: ${userAgent.substring(0, 50)}...)`
          );
          return htmlContent;
        } else if (responseCode === 403 || responseCode === 406) {
          Logger.log(
            `⚠️ User-Agent 차단됨 (${responseCode}), 다른 User-Agent로 재시도`
          );
          continue;
        } else {
          Logger.log(`❌ HTTP ${responseCode}: ${url}`);
          return null;
        }
      } catch (agentError) {
        Logger.log(
          `⚠️ User-Agent 실패: ${agentError instanceof Error ? agentError.message : String(agentError)}`
        );
        continue;
      }
    }

    Logger.log(`❌ 모든 User-Agent로 접근 실패: ${url}`);
    return null;
  } catch (error) {
    Logger.log(
      `❌ HTML 가져오기 오류: ${error instanceof Error ? error.message : String(error)}`
    );
    return null;
  }
}

/**
 * HTTP 헤더에서 명확한 플랫폼 정보만 분석 (자체구축 판단은 제외)
 */
function analyzeHostingFromHeaders(
  serverHeader: string | null,
  xPoweredBy: string | null
): string | null {
  const headers = [serverHeader, xPoweredBy].filter(Boolean).join(' ');

  if (!headers) return null;

  // 명확한 플랫폼만 감지 (Apache/nginx/Cloudflare 등은 제외 - 이들은 다른 방법으로 판단)
  const headerPatterns = [
    { pattern: /(Shopify)/i, name: 'Shopify' },
    { pattern: /(Vercel)/i, name: 'Vercel' },
    { pattern: /(Netlify)/i, name: 'Netlify' },
    { pattern: /(WordPress\.com)/i, name: 'WordPress.com' },
    { pattern: /(WP Engine)/i, name: 'WP Engine' },
    { pattern: /(Wix)/i, name: 'Wix' },
    { pattern: /(Squarespace)/i, name: 'Squarespace' },
    { pattern: /(cafe24|Cafe24)/i, name: 'Cafe24' },
    { pattern: /(gabia|Gabia)/i, name: 'Gabia' },
  ];

  for (const { pattern, name } of headerPatterns) {
    if (pattern.test(headers)) {
      Logger.log(`🖥️ HTTP 헤더로 플랫폼 감지: ${name} (${headers})`);
      return name;
    }
  }

  return null;
}

/**
 * HTTP 헤더에서 자체구축 여부 판단 (다른 방법 실패 후 최종 판단용)
 */
function isLikelySelfHostedFromHeaders(
  serverHeader: string | null,
  xPoweredBy: string | null
): boolean {
  const headers = [serverHeader, xPoweredBy].filter(Boolean).join(' ');
  if (!headers) return false;

  const selfHostedPatterns = [
    /(Apache|nginx|IIS)/i,
    /(cPanel|WHM|Plesk|DirectAdmin)/i,
    /(cloudflare)/i,
    /(Amazon Linux|aws|ec2)/i,
  ];

  return selfHostedPatterns.some(pattern => pattern.test(headers));
}

/**
 * 향상된 웹사이트 HTML 및 헤더 가져오기
 */
export function fetchWebsiteHTMLWithHeaders(websiteUrl: string): {
  htmlContent: string | null;
  hostingFromHeaders: string | null;
  serverHeader: string | null;
  xPoweredBy: string | null;
} {
  try {
    Logger.log(`🌐 웹사이트 HTML 및 헤더 가져오기: ${websiteUrl}`);

    // URL 정규화
    let url = websiteUrl;
    if (!url.startsWith('http://') && !url.startsWith('https://')) {
      url = 'https://' + url;
    }

    // 다양한 User-Agent로 재시도 로직
    const userAgents = [
      // 최신 Chrome
      'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36',
      // Safari
      'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Safari/537.36',
      // 기본 브라우저
      'Mozilla/5.0 (compatible; GoogleBot/2.1; +http://www.google.com/bot.html)',
    ];

    for (const userAgent of userAgents) {
      try {
        const response = UrlFetchApp.fetch(url, {
          method: 'get',
          followRedirects: true,
          muteHttpExceptions: true,
          headers: {
            'User-Agent': userAgent,
            'Accept':
              'text/html,application/xhtml+xml,application/xml;q=0.9,image/webp,*/*;q=0.8',
            'Accept-Language': 'ko-KR,ko;q=0.9,en;q=0.8',
            'Accept-Encoding': 'gzip, deflate',
            'Connection': 'keep-alive',
            'Upgrade-Insecure-Requests': '1',
          },
        });

        const responseCode = response.getResponseCode();
        if (responseCode === 200) {
          const htmlContent = response.getContentText();

          // HTTP 헤더에서 서버 정보 추출
          const headers = response.getAllHeaders() as Record<string, string>;
          const serverHeader = headers['Server'] || headers['server'];
          const xPoweredBy = headers['X-Powered-By'] || headers['x-powered-by'];

          if (serverHeader) {
            Logger.log(`🖥️ Server 헤더: ${serverHeader}`);
          }
          if (xPoweredBy) {
            Logger.log(`⚡ X-Powered-By 헤더: ${xPoweredBy}`);
          }

          // 헤더 기반 호스팅 분석
          const hostingFromHeaders = analyzeHostingFromHeaders(
            serverHeader,
            xPoweredBy
          );

          Logger.log(
            `✅ HTML 가져오기 성공 (${htmlContent.length} 문자, User-Agent: ${userAgent.substring(0, 50)}...)`
          );

          return {
            htmlContent,
            hostingFromHeaders,
            serverHeader: serverHeader || null,
            xPoweredBy: xPoweredBy || null,
          };
        } else if (responseCode === 403 || responseCode === 406) {
          Logger.log(
            `⚠️ User-Agent 차단됨 (${responseCode}), 다른 User-Agent로 재시도`
          );
          continue;
        } else {
          Logger.log(`❌ HTTP ${responseCode}: ${url}`);
          return {
            htmlContent: null,
            hostingFromHeaders: null,
            serverHeader: null,
            xPoweredBy: null,
          };
        }
      } catch (agentError) {
        Logger.log(
          `⚠️ User-Agent 실패: ${agentError instanceof Error ? agentError.message : String(agentError)}`
        );
        continue;
      }
    }

    Logger.log(`❌ 모든 User-Agent로 접근 실패: ${url}`);
    return {
      htmlContent: null,
      hostingFromHeaders: null,
      serverHeader: null,
      xPoweredBy: null,
    };
  } catch (error) {
    Logger.log(
      `❌ HTML 가져오기 오류: ${error instanceof Error ? error.message : String(error)}`
    );
    return {
      htmlContent: null,
      hostingFromHeaders: null,
      serverHeader: null,
      xPoweredBy: null,
    };
  }
}

/**
 * 🆕 하이브리드 호스팅사 분석 통합 함수
 * DNS + HTTP 헤더 + HTML 패턴 + BuiltWith API + Gemini AI
 */
export function getHostingProviderFromHTML(websiteUrl: string): string | null {
  try {
    Logger.log(`🔍 하이브리드 호스팅사 분석 시작: ${websiteUrl}`);

    // 0단계: 🆕 도메인 기반 쇼핑몰 플랫폼 우선 체크 (최우선)
    const platformDomains: { [key: string]: string } = {
      'smartstore.naver.com': '네이버 스마트스토어',
      'coupang.com': '쿠팡',
      '11st.co.kr': '11번가',
      'gmarket.co.kr': 'G마켓',
      'auction.co.kr': '옥션',
      'ssg.com': 'SSG',
      'cafe24.com': 'Cafe24',
      'makeshop.co.kr': '메이크샵',
      'godo.co.kr': '고도몰',
      'sixshop.com': '식스샵',
      'imweb.me': '아임웹',
      'wix.com': 'Wix',
      'weebly.com': 'Weebly',
      'wordpress.com': 'WordPress.com',
      'blogspot.com': 'Blogger',
      'github.io': 'GitHub Pages',
    };

    const urlLower = websiteUrl.toLowerCase();
    for (const [domain, platformName] of Object.entries(platformDomains)) {
      if (urlLower.includes(domain)) {
        Logger.log(`✅ [0단계] 쇼핑몰 플랫폼 도메인 감지: ${platformName}`);
        return platformName;
      }
    }

    // 1단계: HTML 및 HTTP 헤더 가져오기
    const { htmlContent, hostingFromHeaders, serverHeader, xPoweredBy } =
      fetchWebsiteHTMLWithHeaders(websiteUrl);

    if (!htmlContent) {
      Logger.log(`❌ HTML 가져오기 실패`);
      return null;
    }

    // 2단계: HTTP 헤더에서 명확한 플랫폼 감지 (Shopify, Vercel 등)
    if (hostingFromHeaders) {
      Logger.log(`✅ [1단계] HTTP 헤더로 플랫폼 발견: ${hostingFromHeaders}`);
      return hostingFromHeaders;
    }

    // 3단계: DNS 네임서버 조회 (한국 호스팅사에 매우 정확)
    Logger.log(`🔍 [2단계] DNS 네임서버 조회 시도`);
    const dnsHosting = analyzeHostingFromDNS(websiteUrl);
    if (dnsHosting) {
      Logger.log(`✅ [2단계] DNS로 호스팅사 발견: ${dnsHosting}`);
      return dnsHosting;
    }

    // 4단계: 개인정보 처리방침의 위탁/수탁 항목에서 호스팅사 추출 (정확도 높음)
    Logger.log(`🔍 [3단계] 개인정보 처리방침 기반 호스팅사 분석 시도`);
    const policyHosting = extractHostingFromPrivacyPolicy(websiteUrl);
    if (policyHosting) {
      Logger.log(`✅ [3단계] 처리방침으로 호스팅사 발견: ${policyHosting}`);
      return policyHosting;
    }

    // 5단계: HTML 패턴 매칭 (강화된 패턴)
    Logger.log(`🔍 [4단계] HTML 패턴 매칭 시도`);
    const hostingProvider = analyzeHostingFromHTML(htmlContent, websiteUrl);
    if (hostingProvider) {
      Logger.log(
        `✅ [4단계] HTML 패턴 매칭으로 호스팅사 발견: ${hostingProvider}`
      );
      return hostingProvider;
    }

    // 6단계: BuiltWith API 폴백
    Logger.log(`🔍 [5단계] BuiltWith API 호스팅사 분석 시도`);
    const builtWithHosting = analyzeHostingWithBuiltWith(websiteUrl);
    if (builtWithHosting) {
      Logger.log(
        `✅ [5단계] BuiltWith API로 호스팅사 발견: ${builtWithHosting}`
      );
      return builtWithHosting;
    }

    // 7단계: Gemini AI 최후 분석
    Logger.log(`🔍 [6단계] Gemini AI 호스팅사 분석 시도`);
    const geminiHosting = analyzeHostingWithGemini(htmlContent, websiteUrl);
    if (geminiHosting) {
      Logger.log(`✅ [6단계] Gemini AI로 호스팅사 발견: ${geminiHosting}`);
      return geminiHosting;
    }

    // 8단계: 모든 방법 실패 시 HTTP 헤더 기반 자체구축 판단
    if (isLikelySelfHostedFromHeaders(serverHeader, xPoweredBy)) {
      Logger.log(
        `✅ [7단계] HTTP 헤더 기반 자체구축 판단 (Apache/nginx/Cloudflare 등)`
      );
      return '자체구축';
    }

    Logger.log(`❌ 모든 방법으로 호스팅사 미발견`);
    return null;
  } catch (error) {
    Logger.log(
      `❌ 하이브리드 호스팅사 분석 오류: ${error instanceof Error ? error.message : String(error)}`
    );
    return null;
  }
}
