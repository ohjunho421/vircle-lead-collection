import { enrichLead } from './enrichment/lead-enrichment';
import {
  LEAD_DONE_COLUMN,
  LEAD_NOTION_PAGE_ID_COLUMN,
  ensureLeadSheet,
  getLeadHeaderIndexMap,
  markLeadDone,
  readPendingLeadRows,
  writeLeadRecord,
} from './sheets/lead-sheet';
import {
  createLeadPage,
  isNotionConfigured,
  queryLeadsByBrand,
} from './api/notion-api';
import {
  LEAD_FIELDS,
  LeadRecord,
  createEmptyLeadRecord,
} from './config/lead-db-schema';

/** 시트 1행을 LeadRecord 로 복원 (Notion 동기화용) */
function reconstructLeadRecord(
  sheet: GoogleAppsScript.Spreadsheet.Sheet,
  row: number,
  headerMap: Record<string, number>
): LeadRecord {
  const values = sheet
    .getRange(row, 1, 1, sheet.getLastColumn())
    .getValues()[0];
  const record = createEmptyLeadRecord();
  const target = record as unknown as Record<
    string,
    string | number | string[]
  >;

  for (const field of LEAD_FIELDS) {
    const col = headerMap[field.header];
    if (!col) continue;
    const raw = values[col - 1];
    const str = raw === null || raw === undefined ? '' : String(raw).trim();

    if (field.type === 'multi_select') {
      target[field.key] = str
        ? str
            .split(',')
            .map(s => s.trim())
            .filter(Boolean)
        : [];
    } else if (field.key === 'fitScore') {
      target[field.key] = Number(raw) || 0;
    } else if (field.type === 'date') {
      // 시트는 'yyyy-MM-dd' 입력을 Date 로 강제변환하므로 ISO 문자열로 되돌린다
      target[field.key] =
        raw instanceof Date
          ? Utilities.formatDate(raw, 'Asia/Seoul', 'yyyy-MM-dd')
          : str;
    } else {
      target[field.key] = str;
    }
  }
  return record;
}

/** 🚀 리드수집 시트의 신규 브랜드를 일괄 enrich → 시트 적재 → (설정 시) Notion 기록 */
export function ui_collectLeads() {
  const ui = SpreadsheetApp.getUi();
  const sheet = ensureLeadSheet();
  const pending = readPendingLeadRows(sheet);

  if (pending.length === 0) {
    ui.alert(
      '리드수집 시트에 처리할 신규 브랜드가 없습니다.\n\n' +
        '브랜드명(필요시 홈페이지)을 입력한 뒤 다시 실행하세요.'
    );
    return;
  }

  const notionOn = isNotionConfigured();
  const confirm = ui.alert(
    '리드 수집 시작',
    `${pending.length}개 브랜드를 Perplexity/Gemini로 수집합니다.\n` +
      `Notion 연동: ${notionOn ? 'ON (DB에도 기록)' : 'OFF (시트에만 기록)'}\n\n` +
      `계속하시겠습니까? (API 비용이 발생할 수 있습니다)`,
    ui.ButtonSet.OK_CANCEL
  );
  if (confirm !== ui.Button.OK) {
    return;
  }

  let success = 0;
  let notionPushed = 0;
  let failed = 0;

  for (const { row, brandName, homepage } of pending) {
    try {
      Logger.log(`🎯 리드 수집: ${brandName} (행 ${row})`);
      const record = enrichLead(brandName, homepage || undefined);
      writeLeadRecord(sheet, row, record);

      let pageId: string | undefined;
      if (notionOn) {
        if (queryLeadsByBrand(brandName).length > 0) {
          Logger.log(`  ⏭️ Notion 중복 - push 건너뜀`);
        } else {
          const res = createLeadPage(record);
          if (res.ok) {
            pageId = res.pageId;
            notionPushed++;
          } else {
            Logger.log(`  ⚠️ Notion 기록 실패: ${res.error}`);
          }
        }
      }

      markLeadDone(sheet, row, pageId);
      SpreadsheetApp.flush();
      success++;
    } catch (error) {
      failed++;
      Logger.log(`❌ ${brandName} 처리 실패: ${(error as Error).toString()}`);
    }
  }

  ui.alert(
    `🎉 리드 수집 완료\n\n` +
      `처리: ${success}개\n` +
      `Notion 기록: ${notionPushed}개\n` +
      `실패: ${failed}개\n\n` +
      `자세한 내용은 로그를 확인하세요.`
  );
}

/** 🔄 시트에 적재된 리드 중 Notion 미기록 건을 Notion DB로 동기화 */
export function ui_syncLeadsToNotion() {
  const ui = SpreadsheetApp.getUi();

  if (!isNotionConfigured()) {
    ui.alert(
      'Notion이 설정되지 않았습니다.\n\n' +
        '스크립트 속성에 NOTION_TOKEN, NOTION_LEAD_DB_ID를 입력하세요.'
    );
    return;
  }

  const sheet = ensureLeadSheet();
  const headerMap = getLeadHeaderIndexMap(sheet);
  const brandCol = headerMap['브랜드명'];
  const pageIdCol = headerMap[LEAD_NOTION_PAGE_ID_COLUMN];
  const lastRow = sheet.getLastRow();

  if (lastRow < 2 || !brandCol) {
    ui.alert('동기화할 데이터가 없습니다.');
    return;
  }

  let pushed = 0;
  let skipped = 0;
  let failed = 0;

  for (let row = 2; row <= lastRow; row++) {
    const brand = String(sheet.getRange(row, brandCol).getValue() || '').trim();
    if (!brand) {
      continue;
    }

    const existingPageId = pageIdCol
      ? String(sheet.getRange(row, pageIdCol).getValue() || '').trim()
      : '';
    if (existingPageId) {
      skipped++;
      continue;
    }

    try {
      if (queryLeadsByBrand(brand).length > 0) {
        skipped++;
        continue;
      }
      const record = reconstructLeadRecord(sheet, row, headerMap);
      const res = createLeadPage(record);
      if (res.ok) {
        markLeadDone(sheet, row, res.pageId);
        SpreadsheetApp.flush();
        pushed++;
      } else {
        failed++;
        Logger.log(`⚠️ ${brand} Notion 실패: ${res.error}`);
      }
    } catch (error) {
      failed++;
      Logger.log(`❌ ${brand} 동기화 오류: ${(error as Error).toString()}`);
    }
  }

  ui.alert(
    `Notion 동기화 완료\n\n` +
      `신규 기록: ${pushed}개\n` +
      `건너뜀(이미 존재): ${skipped}개\n` +
      `실패: ${failed}개`
  );
}

/** 📊 리드수집 진행상황 */
export function ui_checkLeadProgress() {
  const ui = SpreadsheetApp.getUi();
  const sheet = ensureLeadSheet();
  const headerMap = getLeadHeaderIndexMap(sheet);
  const brandCol = headerMap['브랜드명'];
  const doneCol = headerMap[LEAD_DONE_COLUMN];
  const lastRow = sheet.getLastRow();

  let total = 0;
  let done = 0;

  if (lastRow >= 2 && brandCol) {
    const brands = sheet.getRange(2, brandCol, lastRow - 1, 1).getValues();
    const dones = doneCol
      ? sheet.getRange(2, doneCol, lastRow - 1, 1).getValues()
      : [];
    for (let i = 0; i < brands.length; i++) {
      if (String(brands[i][0] || '').trim()) {
        total++;
        if (doneCol && String(dones[i][0] || '').trim() === 'DONE') {
          done++;
        }
      }
    }
  }

  ui.alert(
    `🎯 리드 수집 진행상황\n\n` +
      `전체 브랜드: ${total}개\n` +
      `완료: ${done}개\n` +
      `남음: ${total - done}개`
  );
}
