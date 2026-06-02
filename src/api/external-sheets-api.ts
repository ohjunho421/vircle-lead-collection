/**
 * 외부 Google Sheets에서 사업자번호 검색 API
 */

/**
 * 외부 시트에서 회사명으로 사업자번호 검색
 */
export function getBusinessNumberFromExternalSheet(
  companyName: string
): string | null {
  try {
    Logger.log(`🔍 외부 시트에서 사업자번호 검색 시작: ${companyName}`);

    const EXTERNAL_SHEET_ID = '14o4DqzWVj7eJLsna-ysvWOMETlLpJI9sgTYH8a-xUy4';
    const SHEET_NAME = 'main'; // 시트명 확인 필요
    const RANGE = 'B:C'; // B열: 사업자번호, C열: 회사명

    // Google Sheets API로 외부 시트 데이터 조회
    const apiKey =
      PropertiesService.getScriptProperties().getProperty('GEMINI_API_KEY');
    if (!apiKey) {
      Logger.log(`❌ GEMINI_API_KEY가 설정되지 않음`);
      return null;
    }

    const url = `https://sheets.googleapis.com/v4/spreadsheets/${EXTERNAL_SHEET_ID}/values/${SHEET_NAME}!${RANGE}?key=${apiKey}`;

    const response = UrlFetchApp.fetch(url, {
      method: 'get',
      muteHttpExceptions: true,
    });

    if (response.getResponseCode() !== 200) {
      Logger.log(`❌ 외부 시트 API 호출 실패: ${response.getResponseCode()}`);
      return null;
    }

    const data = JSON.parse(response.getContentText());
    const rows = data.values || [];

    if (rows.length === 0) {
      Logger.log(`❌ 외부 시트 데이터 없음`);
      return null;
    }

    // 회사명 정규화 함수
    const normalizeCompanyName = (name: string): string => {
      return name
        .replace(/\s+/g, '')
        .replace(/[()（）]/g, '')
        .replace(
          /(주식회사|㈜|유한회사|㈲|회사|그룹|코퍼레이션|corporation|corp|inc|ltd|co|company)/gi,
          ''
        )
        .toLowerCase();
    };

    const normalizedSearchName = normalizeCompanyName(companyName);
    Logger.log(`🔍 정규화된 검색 회사명: ${normalizedSearchName}`);

    // 헤더 행 제외하고 검색
    for (let i = 1; i < rows.length; i++) {
      const row = rows[i];
      if (!row || row.length < 2) continue;

      const businessNumber = row[0]?.toString().trim(); // B열: 사업자번호
      const sheetCompanyName = row[1]?.toString().trim(); // C열: 회사명

      if (!sheetCompanyName || !businessNumber) continue;

      const normalizedSheetName = normalizeCompanyName(sheetCompanyName);

      // 회사명 매칭 (포함 관계로 검색)
      if (
        normalizedSearchName.includes(normalizedSheetName) ||
        normalizedSheetName.includes(normalizedSearchName)
      ) {
        // 사업자번호 형식 검증 (10자리 숫자)
        const cleanedBusinessNumber = businessNumber.replace(/[^0-9]/g, '');
        if (cleanedBusinessNumber.length === 10) {
          Logger.log(
            `✅ 외부 시트에서 사업자번호 발견: ${sheetCompanyName} → ${cleanedBusinessNumber}`
          );
          return cleanedBusinessNumber;
        }
      }
    }

    Logger.log(`❌ 외부 시트에서 "${companyName}" 사업자번호 미발견`);
    return null;
  } catch (error) {
    Logger.log(
      `❌ 외부 시트 검색 오류: ${error instanceof Error ? error.message : String(error)}`
    );
    return null;
  }
}

/**
 * 외부 시트에서 정확한 회사명 매칭으로 사업자번호 검색 (더 엄격한 매칭)
 */
export function getBusinessNumberFromExternalSheetExact(
  companyName: string
): string | null {
  try {
    Logger.log(
      `🎯 외부 시트에서 정확한 매칭으로 사업자번호 검색: ${companyName}`
    );

    const EXTERNAL_SHEET_ID = '14o4DqzWVj7eJLsna-ysvWOMETlLpJI9sgTYH8a-xUy4';
    const SHEET_NAME = 'main';
    const RANGE = 'B:C';

    const apiKey =
      PropertiesService.getScriptProperties().getProperty('GEMINI_API_KEY');
    if (!apiKey) {
      Logger.log(`❌ GEMINI_API_KEY가 설정되지 않음 (정확한 매칭)`);
      return null;
    }

    const url = `https://sheets.googleapis.com/v4/spreadsheets/${EXTERNAL_SHEET_ID}/values/${SHEET_NAME}!${RANGE}?key=${apiKey}`;

    const response = UrlFetchApp.fetch(url, {
      method: 'get',
      muteHttpExceptions: true,
    });

    if (response.getResponseCode() !== 200) {
      Logger.log(
        `❌ 외부 시트 정확한 매칭 API 호출 실패: ${response.getResponseCode()}`
      );
      return null;
    }

    const data = JSON.parse(response.getContentText());
    const rows = data.values || [];

    const normalizedSearchName = companyName.replace(/\s+/g, '').toLowerCase();

    // 정확한 매칭 우선 검색
    for (let i = 1; i < rows.length; i++) {
      const row = rows[i];
      if (!row || row.length < 2) continue;

      const businessNumber = row[0]?.toString().trim(); // B열: 사업자번호
      const sheetCompanyName = row[1]?.toString().trim(); // C열: 회사명

      if (!sheetCompanyName || !businessNumber) continue;

      const normalizedSheetName = sheetCompanyName
        .replace(/\s+/g, '')
        .toLowerCase();

      // 정확한 매칭
      if (normalizedSearchName === normalizedSheetName) {
        const cleanedBusinessNumber = businessNumber.replace(/[^0-9]/g, '');
        if (cleanedBusinessNumber.length === 10) {
          Logger.log(
            `✅ 외부 시트 정확한 매칭 성공: ${sheetCompanyName} → ${cleanedBusinessNumber}`
          );
          return cleanedBusinessNumber;
        }
      }
    }

    // 정확한 매칭 실패 시 일반 매칭으로 fallback
    return getBusinessNumberFromExternalSheet(companyName);
  } catch (error) {
    Logger.log(
      `❌ 외부 시트 정확한 매칭 오류: ${error instanceof Error ? error.message : String(error)}`
    );
    return getBusinessNumberFromExternalSheet(companyName);
  }
}
