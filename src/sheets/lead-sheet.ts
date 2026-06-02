/**
 * '리드수집' 전용 시트 모듈
 *
 * lead-db-schema.ts(SSOT) 헤더 순서 + 내부 관리 컬럼으로 시트를 구성한다.
 * Fit Score / Fit Tier 는 시트에 코드 계산값을 기록(Notion formula 미사용 경로).
 */

import { LEAD_FIELDS, LeadRecord } from '../config/lead-db-schema';
import { computeFitScore, computeFitTier } from '../lead-scoring/fit-score';

/** '리드수집' 시트명 (constants.ts 에 정의되면 그곳에서 import) */
export const LEAD_SHEET_NAME = '리드수집';

/** 내부 관리 컬럼(스키마 헤더 뒤에 추가) */
export const LEAD_DONE_COLUMN = '🤖_lead_완료여부';
export const LEAD_NOTION_PAGE_ID_COLUMN = 'notionPageId';

/** 시트 헤더 = 스키마 헤더 + 내부 관리 컬럼 */
export const LEAD_SHEET_HEADERS: string[] = [
  ...LEAD_FIELDS.map(f => f.header),
  LEAD_DONE_COLUMN,
  LEAD_NOTION_PAGE_ID_COLUMN,
];

/** 시트를 가져오거나 생성하고, 헤더 행을 보정한다. */
export function ensureLeadSheet(): GoogleAppsScript.Spreadsheet.Sheet {
  const spreadsheet = SpreadsheetApp.getActiveSpreadsheet();
  let sheet = spreadsheet.getSheetByName(LEAD_SHEET_NAME);
  if (!sheet) {
    sheet = spreadsheet.insertSheet(LEAD_SHEET_NAME);
    Logger.log(`✅ '${LEAD_SHEET_NAME}' 시트 생성`);
  }

  const lastColumn = sheet.getLastColumn();
  const currentHeaders =
    lastColumn > 0
      ? (sheet.getRange(1, 1, 1, lastColumn).getValues()[0] as string[])
      : [];

  const matches =
    currentHeaders.length >= LEAD_SHEET_HEADERS.length &&
    LEAD_SHEET_HEADERS.every((h, i) => currentHeaders[i] === h);

  if (!matches) {
    sheet
      .getRange(1, 1, 1, LEAD_SHEET_HEADERS.length)
      .setValues([LEAD_SHEET_HEADERS]);
    Logger.log(`✅ '${LEAD_SHEET_NAME}' 헤더 보정 완료`);
  }

  return sheet;
}

/** 헤더명 → 1기반 컬럼 인덱스 맵 */
export function getLeadHeaderIndexMap(
  sheet: GoogleAppsScript.Spreadsheet.Sheet
): Record<string, number> {
  const lastColumn = sheet.getLastColumn();
  const headers = sheet
    .getRange(1, 1, 1, lastColumn)
    .getValues()[0] as string[];

  const map: Record<string, number> = {};
  headers.forEach((header, i) => {
    if (header) {
      map[String(header)] = i + 1;
    }
  });
  return map;
}

/** 미완료(브랜드명 존재 & 완료여부!=DONE) 행 목록 */
export function readPendingLeadRows(
  sheet: GoogleAppsScript.Spreadsheet.Sheet
): { row: number; brandName: string; homepage: string }[] {
  const lastRow = sheet.getLastRow();
  if (lastRow < 2) {
    return [];
  }

  const map = getLeadHeaderIndexMap(sheet);
  const brandCol = map['브랜드명'];
  const homepageCol = map['홈페이지'];
  const doneCol = map[LEAD_DONE_COLUMN];

  const lastColumn = sheet.getLastColumn();
  const values = sheet.getRange(2, 1, lastRow - 1, lastColumn).getValues();

  const pending: { row: number; brandName: string; homepage: string }[] = [];
  values.forEach((rowValues, i) => {
    const brandName = String(rowValues[brandCol - 1] ?? '').trim();
    if (!brandName) {
      return;
    }
    const done = doneCol ? String(rowValues[doneCol - 1] ?? '').trim() : '';
    if (done === 'DONE') {
      return;
    }
    const homepage = homepageCol
      ? String(rowValues[homepageCol - 1] ?? '').trim()
      : '';
    pending.push({ row: i + 2, brandName, homepage });
  });

  return pending;
}

/** record 의 각 필드를 헤더 매핑에 맞춰 해당 행에 기록한다. */
export function writeLeadRecord(
  sheet: GoogleAppsScript.Spreadsheet.Sheet,
  row: number,
  record: LeadRecord
): void {
  const map = getLeadHeaderIndexMap(sheet);

  for (const field of LEAD_FIELDS) {
    const col = map[field.header];
    if (!col) {
      continue;
    }

    let cellValue: string | number = '';

    if (field.key === 'fitScore') {
      cellValue = computeFitScore(record);
    } else if (field.key === 'fitTier') {
      cellValue = computeFitTier(record);
    } else if (field.type === 'multi_select') {
      const arr = (record[field.key] as string[]) || [];
      cellValue = arr.join(', ');
    } else {
      const value = record[field.key];
      cellValue = typeof value === 'number' ? value : String(value ?? '');
    }

    sheet.getRange(row, col).setValue(cellValue);
  }
}

/** 완료 표시(+선택적 Notion 페이지 id 기록) */
export function markLeadDone(
  sheet: GoogleAppsScript.Spreadsheet.Sheet,
  row: number,
  pageId?: string
): void {
  const map = getLeadHeaderIndexMap(sheet);

  const doneCol = map[LEAD_DONE_COLUMN];
  if (doneCol) {
    sheet.getRange(row, doneCol).setValue('DONE');
  }

  if (pageId) {
    const pageCol = map[LEAD_NOTION_PAGE_ID_COLUMN];
    if (pageCol) {
      sheet.getRange(row, pageCol).setValue(pageId);
    }
  }
}

/** 마지막 데이터행 다음에 record 를 새 행으로 추가하고 행번호 반환 */
export function appendLeadRecord(
  sheet: GoogleAppsScript.Spreadsheet.Sheet,
  record: LeadRecord
): number {
  const newRow = Math.max(sheet.getLastRow(), 1) + 1;
  writeLeadRecord(sheet, newRow, record);
  return newRow;
}
