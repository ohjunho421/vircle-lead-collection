import { computeFitScore, computeFitTier } from '../lead-scoring/fit-score';
import { createEmptyLeadRecord } from '../config/lead-db-schema';

function makeInputs(over: Partial<ReturnType<typeof createEmptyLeadRecord>>) {
  return { ...createEmptyLeadRecord('테스트'), ...over };
}

describe('computeFitScore', () => {
  it('가든즈 케이스: 플랫폼70~90%+ERP즉시+편성예정+팀장승인 = 81', () => {
    const r = makeInputs({
      category: '패션·의류',
      platformSalesRatio: '플랫폼 70~90%',
      erpIntegrationDifficulty: '즉시 가능 (1~2주)',
      budgetReadiness: '편성 예정',
      internalApproval: '팀장·대표 승인 필요',
    });
    expect(computeFitScore(r)).toBe(28 + 35 + 10 + 8);
    expect(computeFitTier(r)).toBe('A — 즉시');
  });

  it('최대 점수 = 100 (90%+ / 즉시 / 예산편성됨 / 혼자결정)', () => {
    const r = makeInputs({
      category: '패션·의류',
      platformSalesRatio: '플랫폼 90%+',
      erpIntegrationDifficulty: '즉시 가능 (1~2주)',
      budgetReadiness: '예산 편성됨',
      internalApproval: '혼자 결정',
    });
    expect(computeFitScore(r)).toBe(100);
    expect(computeFitTier(r)).toBe('A — 즉시');
  });

  it('제외 카테고리(뷰티 ❌)는 점수 0, Tier D — 리사이클', () => {
    const r = makeInputs({
      category: '뷰티 ❌',
      platformSalesRatio: '플랫폼 90%+',
      erpIntegrationDifficulty: '즉시 가능 (1~2주)',
      budgetReadiness: '예산 편성됨',
      internalApproval: '혼자 결정',
    });
    expect(computeFitScore(r)).toBe(0);
    expect(computeFitTier(r)).toBe('D — 리사이클');
  });

  it('빈/미지정 값은 0점, Tier D', () => {
    const r = makeInputs({ category: '패션·의류' });
    expect(computeFitScore(r)).toBe(0);
    expect(computeFitTier(r)).toBe('D — 리사이클');
  });

  it('Tier 경계: B(>=45), C(>=20)', () => {
    const b = makeInputs({
      category: '패션·의류',
      platformSalesRatio: '플랫폼 90%+', // 35
      erpIntegrationDifficulty: '보통 (1개월)', // 22
    });
    expect(computeFitScore(b)).toBe(57);
    expect(computeFitTier(b)).toBe('B — 육성');

    const c = makeInputs({
      category: '패션·의류',
      platformSalesRatio: '플랫폼 50~70%', // 18
      internalApproval: '이사회·예산위', // 3
    });
    expect(computeFitScore(c)).toBe(21);
    expect(computeFitTier(c)).toBe('C — 장기');
  });
});
