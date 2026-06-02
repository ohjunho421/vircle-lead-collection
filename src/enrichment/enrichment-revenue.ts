/**
 * 🔍 매출액/거래액 정제 및 유효성 검증 함수
 */
export function cleanAndValidateRevenue(
  result: string,
  companyName: string,
  source: string
): string | null {
  if (!result || result.includes('정보 없음')) {
    return null;
  }

  // 0단계: 거래액/매출액 구분 및 연도 추출
  const isTransactionVolume =
    result.includes('거래액') ||
    result.includes('GMV') ||
    result.includes('총거래');
  const yearMatch = result.match(/(\d{4})년/);
  const year = yearMatch ? yearMatch[1] : null;
  const label = isTransactionVolume ? '거래액' : '매출액';

  // 1단계: 불필요한 수식어 제거
  const cleanedResult = result.replace(
    /약\s?|추정\s?|대략\s?|예상\s?|전년\s?대비\s?|작년\s?|올해\s?/gi,
    ''
  );

  // 2단계: 천원 단위를 억원으로 변환 (예: 13,674,690천원 -> 136억원)
  const thousandWonMatch = cleanedResult.match(/([\d,]+)\s?천원/i);
  if (thousandWonMatch) {
    const thousandValue = parseInt(thousandWonMatch[1].replace(/,/g, ''));
    const billionValue = Math.round(thousandValue / 100000); // 천원 -> 억원
    if (billionValue > 0) {
      const amount = `${billionValue}억원`;
      const finalResult = year
        ? `${year}년 ${label}: ${amount}`
        : `${label}: ${amount}`;
      Logger.log(
        `🔄 ${source} 천원 단위 변환: "${result}" -> "${finalResult}"`
      );
      return finalResult;
    }
  }

  // 3단계: 매출액 패턴 추출 (콤마 포함 지원)
  const revenuePatterns: RegExp[] = [
    /([\d,]+조\s?[\d,]*억?\s?원?)/gi,
    /([\d,]+억\s?[\d,]*만?\s?원?)/gi,
    /([\d,]+만\s?원?)/gi,
    /([\d,]+\s?조\s?[\d,]*\s?억)/gi,
    /([\d,]+\s?억)/gi,
  ];

  let extractedRevenue: string | null = null;
  for (const pattern of revenuePatterns) {
    const match = cleanedResult.match(pattern);
    if (match) {
      extractedRevenue = match[0];
      break;
    }
  }

  if (!extractedRevenue) {
    Logger.log(`❌ ${source} 매출액 패턴 매칭 실패: "${result}"`);
    return null;
  }

  // 4단계: 매출액 정규화 (콤마 제거)
  extractedRevenue = extractedRevenue.replace(/,/g, '').trim();

  // 5단계: 비현실적인 매출액 필터링
  if (!isRealisticRevenue(extractedRevenue, companyName)) {
    Logger.log(`❌ ${source} 비현실적인 매출액: "${extractedRevenue}"`);
    return null;
  }

  const finalResult = year
    ? `${year}년 ${label}: ${extractedRevenue}`
    : `${label}: ${extractedRevenue}`;
  Logger.log(`✅ ${source} ${label} 검증 통과: "${finalResult}"`);
  return finalResult;
}

/**
 * 🔍 매출액이 현실적인지 검증하는 함수
 */
function isRealisticRevenue(revenue: string, companyName: string): boolean {
  // 너무 큰 매출액 필터링 (100조 이상은 의심)
  if (revenue.includes('조')) {
    const trillionMatch = revenue.match(/(\d+)조/);
    if (trillionMatch && parseInt(trillionMatch[1]) > 100) {
      return false;
    }
  }

  // 너무 작은 매출액 필터링 (1억 미만은 의심 - 대부분 스타트업이 아닌 이상)
  if (revenue.includes('만원') && !revenue.includes('억')) {
    const millionMatch = revenue.match(/(\d+)만/);
    if (millionMatch && parseInt(millionMatch[1]) < 1000) {
      return false;
    }
  }

  // 기타 검증 로직 추가 가능
  return true;
}

/**
 * 🔄 두 소스의 매출액 결과를 교차 검증하여 최적 결과 선택
 */
export function validateRevenueResults(
  results: (string | null)[],
  companyName: string
): string | null {
  // null이나 빈 값 필터링
  const validResults: string[] = results.filter(
    (result: string | null): result is string =>
      result !== null &&
      result !== '정보 없음' &&
      typeof result === 'string' &&
      result.length > 0
  );

  if (validResults.length === 0) {
    Logger.log(`❌ 모든 소스에서 매출액을 찾을 수 없음: ${companyName}`);
    return null;
  }

  if (validResults.length === 1) {
    Logger.log(`✅ 단일 소스 매출액: ${validResults[0]}`);
    return validResults[0];
  }

  // 두 소스 모두 결과가 있는 경우 교차 검증
  const [result1, result2] = validResults;
  Logger.log(`🔍 매출액 교차 검증: "${result1}" vs "${result2}"`);

  // 매출액 유사성 검증
  const similarity = calculateRevenueSimilarity(result1, result2);

  if (similarity > 0.8) {
    // 80% 이상 유사하면 더 상세한 결과 선택
    const selectedResult = selectMoreDetailedRevenue(result1, result2);
    Logger.log(
      `✅ 교차 검증 성공 (유사도: ${(similarity * 100).toFixed(
        1
      )}%): ${selectedResult}`
    );
    return selectedResult;
  } else if (similarity > 0.5) {
    // 50% 이상 유사하면 더 보수적인 결과 선택
    const conservativeResult = selectConservativeRevenue(result1, result2);
    Logger.log(
      `⚠️ 교차 검증 부분 일치 (유사도: ${(similarity * 100).toFixed(
        1
      )}%): ${conservativeResult}`
    );
    return conservativeResult;
  } else {
    // 차이가 너무 크면 더 신뢰할 만한 소스 선택 (Perplexity 우선)
    Logger.log(
      `❌ 교차 검증 실패 (유사도: ${(similarity * 100).toFixed(
        1
      )}%) - Perplexity 결과 우선 선택: ${result1}`
    );
    return result1; // 첫 번째 결과는 보통 Perplexity
  }
}

/**
 * 📊 두 매출액 결과의 유사도 계산
 */
function calculateRevenueSimilarity(
  revenue1: string,
  revenue2: string
): number {
  try {
    const value1 = parseRevenueToNumber(revenue1);
    const value2 = parseRevenueToNumber(revenue2);

    if (value1 === 0 || value2 === 0) return 0;

    const larger = Math.max(value1, value2);
    const smaller = Math.min(value1, value2);

    return smaller / larger;
  } catch (error) {
    Logger.log(`매출액 유사도 계산 오류: ${(error as Error).toString()}`);
    return 0;
  }
}

/**
 * 🔢 매출액 문자열을 숫자로 변환 (비교용)
 */
export function parseRevenueToNumber(revenue: string): number {
  if (!revenue) return 0;

  // 콤마 제거
  const cleanRevenue = revenue.replace(/,/g, '');
  let value = 0;

  // 조 단위 추출
  const trillionMatch = cleanRevenue.match(/(\d+)조/);
  if (trillionMatch) {
    value += parseInt(trillionMatch[1]) * 1000000000000;
  }

  // 억 단위 추출
  const billionMatch = cleanRevenue.match(/(\d+)억/);
  if (billionMatch) {
    value += parseInt(billionMatch[1]) * 100000000;
  }

  // 만 단위 추출
  const millionMatch = cleanRevenue.match(/(\d+)만/);
  if (millionMatch) {
    value += parseInt(millionMatch[1]) * 10000;
  }

  return value;
}

/**
 * 🔍 더 상세한 매출액 결과 선택
 */
function selectMoreDetailedRevenue(revenue1: string, revenue2: string): string {
  // 더 구체적인 숫자를 가진 것 선택 (예: "1조 2000억원" vs "1조원")
  const detail1 = (revenue1.match(/\d/g) || []).length;
  const detail2 = (revenue2.match(/\d/g) || []).length;

  return detail1 >= detail2 ? revenue1 : revenue2;
}

/**
 * 🛡️ 더 보수적인 매출액 결과 선택 (작은 값)
 */
function selectConservativeRevenue(revenue1: string, revenue2: string): string {
  const value1 = parseRevenueToNumber(revenue1);
  const value2 = parseRevenueToNumber(revenue2);

  return value1 <= value2 ? revenue1 : revenue2;
}
