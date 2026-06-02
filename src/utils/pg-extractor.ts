/**
 * 개인정보 처리방침 페이지에서 PG 정보 추출
 */

export interface PGInfo {
  pgCompanies: string[];
  rawText: string;
}

export function extractPGInfoFromHTML(html: string): PGInfo {
  try {
    const pgCompanies: string[] = [];
    let rawText = '';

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
    ];

    const knownPGCompanies = [
      'NHN KCP',
      'KCP',
      '네이버페이',
      '네이버 페이',
      'NAVER PAY',
      '카카오페이',
      '카카오 페이',
      'KAKAO PAY',
      '토스페이먼츠',
      '토스 페이먼츠',
      'TOSS PAYMENTS',
      '페이코',
      'PAYCO',
      '이니시스',
      'INICIS',
      'KG이니시스',
      '나이스페이',
      'NICEPAY',
      '페이게이트',
      'PAYGATE',
      '다날',
      'DANAL',
      '엑심베이',
      'EXIMBAY',
      '페이플',
      'PAYPLE',
      '케이에스넷',
      'KSNET',
      '세틀뱅크',
      'SETTLEBANK',
      '이지페이',
      'EASYPAY',
      '헥토파이낸셜',
      'HECTO FINANCIAL',
      '스마일페이',
      'SMILE PAY',
      '페이레터',
      'PAYLETTER',
      '알리페이',
      'ALIPAY',
      '위챗페이',
      'WECHAT PAY',
      '유니온페이',
      'UNION PAY',
    ];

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

          const cellTexts = cells.map(cell => {
            const textContent = cell
              .replace(/<[^>]+>/g, ' ')
              .replace(/&nbsp;/g, ' ')
              .replace(/\s+/g, ' ')
              .trim();
            return textContent;
          });

          const rowText = cellTexts.join(' ');

          const hasPGKeyword = pgKeywords.some(keyword =>
            rowText.toLowerCase().includes(keyword.toLowerCase())
          );

          if (hasPGKeyword) {
            rawText += rowText + '\n';

            for (const pgName of knownPGCompanies) {
              const normalizedRowText = rowText
                .replace(/\s+/g, '')
                .toLowerCase();
              const normalizedPGName = pgName.replace(/\s+/g, '').toLowerCase();

              if (normalizedRowText.includes(normalizedPGName)) {
                const cleanPGName = pgName.toUpperCase().includes('PAY')
                  ? pgName
                  : pgName;

                if (!pgCompanies.includes(cleanPGName)) {
                  pgCompanies.push(cleanPGName);
                  Logger.log(`💳 PG사 발견: ${cleanPGName}`);
                }
              }
            }
          }
        }
      }
    }

    if (pgCompanies.length === 0) {
      Logger.log(
        '⚠️ 표 형태에서 PG 정보를 찾지 못했습니다. 전체 텍스트 검색 시도...'
      );

      const plainText = html
        .replace(/<script[^>]*>[\s\S]*?<\/script>/gi, '')
        .replace(/<style[^>]*>[\s\S]*?<\/style>/gi, '')
        .replace(/<[^>]+>/g, ' ')
        .replace(/&nbsp;/g, ' ')
        .replace(/\s+/g, ' ')
        .trim();

      for (const pgName of knownPGCompanies) {
        const normalizedText = plainText.replace(/\s+/g, '').toLowerCase();
        const normalizedPGName = pgName.replace(/\s+/g, '').toLowerCase();

        if (normalizedText.includes(normalizedPGName)) {
          const cleanPGName = pgName.toUpperCase().includes('PAY')
            ? pgName
            : pgName;

          if (!pgCompanies.includes(cleanPGName)) {
            pgCompanies.push(cleanPGName);
            Logger.log(`💳 PG사 발견 (전체 검색): ${cleanPGName}`);
          }
        }
      }
    }

    if (pgCompanies.length > 0) {
      Logger.log(
        `✅ 총 ${pgCompanies.length}개 PG사 발견: ${pgCompanies.join(', ')}`
      );
    } else {
      Logger.log('❌ PG 정보를 찾을 수 없습니다');
    }

    return {
      pgCompanies,
      rawText: rawText.trim(),
    };
  } catch (error) {
    Logger.log(`❌ PG 정보 추출 오류: ${error}`);
    return {
      pgCompanies: [],
      rawText: '',
    };
  }
}

export function normalizePGName(pgName: string): string {
  const normalizationMap: Record<string, string> = {
    'NHN KCP': 'NHN KCP',
    'KCP': 'NHN KCP',
    '네이버페이': '네이버페이',
    '네이버 페이': '네이버페이',
    'NAVER PAY': '네이버페이',
    '카카오페이': '카카오페이',
    '카카오 페이': '카카오페이',
    'KAKAO PAY': '카카오페이',
    '토스페이먼츠': '토스페이먼츠',
    '토스 페이먼츠': '토스페이먼츠',
    'TOSS PAYMENTS': '토스페이먼츠',
    '페이코': '페이코',
    'PAYCO': '페이코',
    '이니시스': '이니시스',
    'INICIS': '이니시스',
    'KG이니시스': '이니시스',
    '나이스페이': '나이스페이',
    'NICEPAY': '나이스페이',
  };

  return normalizationMap[pgName] || pgName;
}
