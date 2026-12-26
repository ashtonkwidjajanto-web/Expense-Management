import { describe, expect, it } from 'vitest';
import { buildReceiptJsonSchema, findAmountInconsistencies, validateExtraction } from '@shared/extraction';

const categories = ['Meals', 'Travel', 'Office Supplies', 'Other'];
const today = new Date('2026-06-15T12:00:00Z');
const good = {
  is_receipt: true, merchant: 'Corner Cafe', transaction_date: '2026-06-01', currency: 'CAD',
  subtotal: 10, tax: 1.3, tip: 2, discount: null, total: 13.3, category: 'Meals',
};
const run = (patch: Record<string, unknown> = {}) => {
  const out = validateExtraction({ ...good, ...patch }, { categories, today });
  if (!out.ok) throw new Error(out.error);
  return out.result;
};

describe('validateExtraction', () => {
  it('accepts a consistent receipt without warnings', () => {
    const { fields, warnings } = run();
    expect(warnings).toEqual([]);
    expect(fields).toMatchObject({ merchant: 'Corner Cafe', total: 13.3, discount: null });
  });

  it('keeps missing values null instead of inventing them', () => {
    const { fields } = run({ merchant: null, tax: null, currency: null, category: null });
    expect(fields).toMatchObject({ merchant: null, tax: null, currency: null, category: null });
  });

  it.each([null, 'text', [], 42])('rejects a response that is not an object: %j', (raw) => {
    expect(validateExtraction(raw, { categories }).ok).toBe(false);
  });

  it('drops invalid dates, currencies and categories', () => {
    const { fields, warnings } = run({ transaction_date: '2026-02-30', currency: 'dollars', category: 'Yachts' });
    expect(fields).toMatchObject({ transaction_date: null, currency: null, category: null });
    expect(warnings).toHaveLength(2);
  });

  it('normalises category case, currency case and negative discounts', () => {
    const { fields } = run({ category: 'meals', currency: 'cad', discount: -1, total: 12.3 });
    expect(fields).toMatchObject({ category: 'Meals', currency: 'CAD', discount: 1 });
  });

  it('drops negative and non-numeric amounts', () => {
    const { fields } = run({ tax: -5, tip: 'lots' });
    expect(fields).toMatchObject({ tax: null, tip: null });
  });

  it('strips control characters and limits merchant length', () => {
    expect(run({ merchant: 'A\u0000\nB' }).fields.merchant).toBe('A B');
    expect(run({ merchant: 'x'.repeat(500) }).fields.merchant).toHaveLength(200);
  });

  it('flags future dates, missing totals and non-receipts', () => {
    expect(run({ transaction_date: '2027-01-01' }).warnings.join()).toMatch(/future/);
    expect(run({ total: null }).warnings.join()).toMatch(/total amount could not be read/);
    expect(run({ is_receipt: false }).warnings.join()).toMatch(/does not look like a receipt/);
  });
});

describe('findAmountInconsistencies', () => {
  const base = { subtotal: 10, tax: 1, tip: 2, discount: 3, total: 10 };
  it('accepts matching amounts and one cent of rounding', () => {
    expect(findAmountInconsistencies(base)).toEqual([]);
    expect(findAmountInconsistencies({ ...base, total: 10.01 })).toEqual([]);
  });
  it('flags a mismatch', () => {
    expect(findAmountInconsistencies({ ...base, total: 12 })[0]).toMatch(/10\.00.*12\.00/);
  });
  it('is not fooled by floating-point sums', () => {
    expect(findAmountInconsistencies({ subtotal: 0.1, tax: 0.2, tip: null, discount: null, total: 0.3 })).toEqual([]);
  });
});

it('the JSON schema requires every field and forbids extras', () => {
  const schema = buildReceiptJsonSchema(categories);
  expect(schema.additionalProperties).toBe(false);
  expect([...schema.required].sort()).toEqual(Object.keys(schema.properties).sort());
});
