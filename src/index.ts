import './entrypoints';

// Google Apps Script에서 자동으로 호출되는 함수
declare global {
  function onOpen(): void;
}

function onOpen() {
  SpreadsheetApp.getUi()
    .createMenu('🎯 vircle 리드 수집 자동화')
    .addItem('🚀 리드 일괄 수집 (시트 + Notion)', 'ui_collectLeads')
    .addItem('🔄 시트 → Notion 동기화', 'ui_syncLeadsToNotion')
    .addItem('📊 리드 수집 진행상황', 'ui_checkLeadProgress')
    .addToUi();
}

// 전역 함수로 노출
(globalThis as any).onOpen = onOpen;
