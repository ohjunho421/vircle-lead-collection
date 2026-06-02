/**
 * Notion REST 클라이언트 (UrlFetchApp 기반)
 *
 * 리드 수집 DB(lead-db-schema.ts SSOT)를 Notion 페이지로 생성/조회한다.
 * Fit Tier / Fit Score(formula)는 Notion 자동계산이므로 쓰지 않는다.
 */

import {
  LEAD_FIELDS,
  LeadRecord,
  NOTION_READONLY_FIELDS,
} from '../config/lead-db-schema';

const NOTION_API_BASE = 'https://api.notion.com/v1';
const NOTION_VERSION = '2022-06-28';

/** Script Property 에서 Notion 토큰 읽기 */
export function getNotionToken(): string | null {
  return PropertiesService.getScriptProperties().getProperty('NOTION_TOKEN');
}

/** Script Property 에서 리드 DB ID 읽기 */
export function getNotionLeadDbId(): string | null {
  return PropertiesService.getScriptProperties().getProperty(
    'NOTION_LEAD_DB_ID'
  );
}

/** 토큰 + DB ID 가 모두 설정되어 있는지 */
export function isNotionConfigured(): boolean {
  return !!getNotionToken() && !!getNotionLeadDbId();
}

interface NotionResponse {
  ok: boolean;
  status: number;
  body: Record<string, unknown> | null;
}

/** 공통 요청 헬퍼. 2xx 가 아니면 ok=false 로 반환(throw 하지 않음). */
function notionRequest(
  path: string,
  method: GoogleAppsScript.URL_Fetch.HttpMethod,
  payload?: Record<string, unknown>
): NotionResponse {
  const token = getNotionToken();
  if (!token) {
    Logger.log('❌ Notion 요청 실패: NOTION_TOKEN 미설정');
    return { ok: false, status: 0, body: null };
  }

  const options: GoogleAppsScript.URL_Fetch.URLFetchRequestOptions = {
    method,
    headers: {
      'Authorization': `Bearer ${token}`,
      'Notion-Version': NOTION_VERSION,
    },
    contentType: 'application/json',
    muteHttpExceptions: true,
  };
  if (payload) {
    options.payload = JSON.stringify(payload);
  }

  try {
    const response = UrlFetchApp.fetch(`${NOTION_API_BASE}${path}`, options);
    const status = response.getResponseCode();
    const text = response.getContentText();
    const body = text ? (JSON.parse(text) as Record<string, unknown>) : null;

    if (status < 200 || status >= 300) {
      Logger.log(`❌ Notion API 오류 ${method} ${path}: ${status} ${text}`);
      return { ok: false, status, body };
    }
    return { ok: true, status, body };
  } catch (error) {
    Logger.log(
      `❌ Notion 요청 예외 ${method} ${path}: ${
        error instanceof Error ? error.message : String(error)
      }`
    );
    return { ok: false, status: 0, body: null };
  }
}

/** LeadRecord 를 Notion property payload 로 변환(빈 값/formula 는 생략) */
export function buildNotionProperties(
  record: LeadRecord
): Record<string, unknown> {
  const properties: Record<string, unknown> = {};

  for (const field of LEAD_FIELDS) {
    if (
      field.type === 'formula' ||
      NOTION_READONLY_FIELDS.indexOf(field.key) !== -1
    ) {
      continue;
    }

    const value = record[field.key];

    switch (field.type) {
      case 'title': {
        const content = (value as string) || '';
        properties[field.header] = { title: [{ text: { content } }] };
        break;
      }
      case 'rich_text': {
        const content = (value as string) || '';
        if (content) {
          properties[field.header] = { rich_text: [{ text: { content } }] };
        }
        break;
      }
      case 'url': {
        const v = value as string;
        if (v) {
          properties[field.header] = { url: v };
        }
        break;
      }
      case 'email': {
        const v = value as string;
        if (v) {
          properties[field.header] = { email: v };
        }
        break;
      }
      case 'phone_number': {
        const v = value as string;
        if (v) {
          properties[field.header] = { phone_number: v };
        }
        break;
      }
      case 'number': {
        properties[field.header] = { number: value as number };
        break;
      }
      case 'date': {
        const v = value as string;
        if (v) {
          properties[field.header] = { date: { start: v } };
        }
        break;
      }
      case 'select': {
        const v = value as string;
        if (v) {
          properties[field.header] = { select: { name: v } };
        }
        break;
      }
      case 'status': {
        const v = value as string;
        if (v) {
          properties[field.header] = { status: { name: v } };
        }
        break;
      }
      case 'multi_select': {
        const arr = (value as string[]) || [];
        if (arr.length > 0) {
          properties[field.header] = {
            multi_select: arr.map(name => ({ name })),
          };
        }
        break;
      }
      default:
        break;
    }
  }

  return properties;
}

/** 리드 페이지 생성. 미설정 시 graceful 실패. */
export function createLeadPage(record: LeadRecord): {
  ok: boolean;
  pageId?: string;
  error?: string;
} {
  if (!isNotionConfigured()) {
    Logger.log('⚠️ createLeadPage 스킵: Notion 미설정');
    return { ok: false, error: 'Notion 미설정' };
  }

  const dbId = getNotionLeadDbId() as string;
  const payload = {
    parent: { database_id: dbId },
    properties: buildNotionProperties(record),
  };

  const res = notionRequest('/pages', 'post', payload);
  if (!res.ok || !res.body) {
    const error = res.body
      ? String((res.body as { message?: string }).message ?? '알 수 없는 오류')
      : `HTTP ${res.status}`;
    return { ok: false, error };
  }

  const pageId = String((res.body as { id?: string }).id ?? '');
  Logger.log(`✅ Notion 리드 페이지 생성: ${record.brandName} → ${pageId}`);
  return { ok: true, pageId };
}

/** 브랜드명 title 이 일치하는 페이지 id 목록(중복 체크용). 실패 시 []. */
export function queryLeadsByBrand(brandName: string): string[] {
  if (!isNotionConfigured()) {
    return [];
  }

  const dbId = getNotionLeadDbId() as string;
  const payload = {
    filter: { property: '브랜드명', title: { equals: brandName } },
  };

  const res = notionRequest(`/databases/${dbId}/query`, 'post', payload);
  if (!res.ok || !res.body) {
    return [];
  }

  const results = (res.body as { results?: { id?: string }[] }).results ?? [];
  return results.map(page => String(page.id ?? '')).filter(id => id !== '');
}
