import { describe, expect, it, vi } from 'vitest';

vi.mock('../src/db.js', () => ({ prisma: {} }));

import { escapeCsvCell } from '../src/services/csv-export.js';

describe('CSV cell escaping', () => {
  it('neutralises formula-like text while preserving numeric values', () => {
    for (const value of ['=1+1', '+SUM(A1)', '-2+3', '@cmd', '\t=1+1', '  =1+1']) {
      expect(escapeCsvCell(value)).toBe(`'${value}`);
    }
    expect(escapeCsvCell(-12.5)).toBe('-12.5');
    expect(escapeCsvCell(42)).toBe('42');
    expect(escapeCsvCell(0)).toBe('0');
  });

  it('still applies RFC 4180 escaping after neutralisation', () => {
    expect(escapeCsvCell('=HYPERLINK("https://evil","click")')).toBe(
      '"\'=HYPERLINK(""https://evil"",""click"")"',
    );
    expect(escapeCsvCell('a, "quoted" note')).toBe('"a, ""quoted"" note"');
  });

  it('leaves ordinary text and empty cells unchanged', () => {
    expect(escapeCsvCell('Morning run')).toBe('Morning run');
    expect(escapeCsvCell('2026-11-30T07:00:00.000Z')).toBe('2026-11-30T07:00:00.000Z');
    expect(escapeCsvCell(null)).toBe('');
    expect(escapeCsvCell(undefined)).toBe('');
  });
});
