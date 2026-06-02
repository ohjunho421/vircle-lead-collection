/**
 * Fit Score / Fit Tier 계산 (Notion formula 재현)
 *
 * Notion 에서는 formula 속성이 자동 계산하지만, 시트 차선책/미리보기를 위해 동일 규칙을 코드로 재현한다.
 * 규칙 출처: vircle 리드 수집 DB 의 Fit Score / Fit Tier formula.
 */

import {
  APPROVAL_SCORE,
  BUDGET_SCORE,
  ERP_DIFFICULTY_SCORE,
  EXCLUDED_CATEGORIES,
  LeadRecord,
  PLATFORM_RATIO_SCORE,
  TIER_THRESHOLDS,
} from '../config/lead-db-schema';

type ScoreInputs = Pick<
  LeadRecord,
  | 'category'
  | 'platformSalesRatio'
  | 'erpIntegrationDifficulty'
  | 'budgetReadiness'
  | 'internalApproval'
>;

/** 카테고리가 제외 대상(뷰티 ❌ / F&B ❌)인지 */
export function isExcludedCategory(category: string): boolean {
  return EXCLUDED_CATEGORIES.indexOf(category) !== -1;
}

/** Fit Score 계산 (0~100). 제외 카테고리는 0. */
export function computeFitScore(record: ScoreInputs): number {
  if (isExcludedCategory(record.category)) {
    return 0;
  }

  const platform = PLATFORM_RATIO_SCORE[record.platformSalesRatio] ?? 0;
  const erp = ERP_DIFFICULTY_SCORE[record.erpIntegrationDifficulty] ?? 0;
  const budget = BUDGET_SCORE[record.budgetReadiness] ?? 0;
  const approval = APPROVAL_SCORE[record.internalApproval] ?? 0;

  return platform + erp + budget + approval;
}

/** Fit Tier 계산. 제외 카테고리는 'D — 리사이클'. */
export function computeFitTier(record: ScoreInputs): string {
  if (isExcludedCategory(record.category)) {
    return 'D — 리사이클';
  }

  const score = computeFitScore(record);
  for (const { min, tier } of TIER_THRESHOLDS) {
    if (score >= min) {
      return tier;
    }
  }
  return 'D — 리사이클';
}
