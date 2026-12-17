import { describe, expect, it } from 'vitest';
import { countActivityBenefits } from '../src/routes/activity-query.js';

describe('countActivityBenefits', () => {
  it('groups non-empty codes and sorts by count then code', () => {
    const counts = countActivityBenefits([
      { aerobicTeMessage: 'RECOVERY_5', anaerobicTeMessage: 'NO_ANAEROBIC_BENEFIT_0' },
      {
        aerobicTeMessage: 'IMPROVING_AEROBIC_BASE_8',
        anaerobicTeMessage: 'NO_ANAEROBIC_BENEFIT_0',
      },
      { aerobicTeMessage: 'RECOVERY_5', anaerobicTeMessage: 'MINOR_ANAEROBIC_BENEFIT_15' },
      { aerobicTeMessage: 'IMPROVING_AEROBIC_BASE_8', anaerobicTeMessage: null },
      { aerobicTeMessage: 'RECOVERY_5', anaerobicTeMessage: 'NO_ANAEROBIC_BENEFIT_0' },
      { aerobicTeMessage: '   ', anaerobicTeMessage: '' },
      { aerobicTeMessage: null, anaerobicTeMessage: null },
    ]);

    expect(counts).toEqual({
      aerobic: [
        { code: 'RECOVERY_5', count: 3 },
        { code: 'IMPROVING_AEROBIC_BASE_8', count: 2 },
      ],
      anaerobic: [
        { code: 'NO_ANAEROBIC_BENEFIT_0', count: 3 },
        { code: 'MINOR_ANAEROBIC_BENEFIT_15', count: 1 },
      ],
    });
  });

  it('returns empty arrays when nothing reports benefits', () => {
    expect(countActivityBenefits([{ aerobicTeMessage: null, anaerobicTeMessage: null }])).toEqual({
      aerobic: [],
      anaerobic: [],
    });
  });
});
