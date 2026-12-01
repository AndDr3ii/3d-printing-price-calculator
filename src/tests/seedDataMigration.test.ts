import { describe, expect, it } from 'vitest';
import {
  ALL_SEED_EXPENSES,
  ALL_SEED_SPOOLS,
  BATCH_2026_12_EXPENSES_SEED,
  BATCH_2026_12_SPOOLS_SEED,
  DatabaseService,
  INITIAL_EXPENSES_SEED,
  INITIAL_SPOOLS_SEED,
  mergeMissingExpenses,
  mergeMissingSpools,
} from '../services/database';
import type { ExpenseItem, FilamentSpool } from '../types/calculator';

describe('December 2026 Expenses & Spools Idempotent Seeding', () => {
  it('sums original 6 CapEx expenses to €564.69, 3 new OpEx expenses to €267.67, and combined 9 expenses to €832.36', () => {
    expect(INITIAL_EXPENSES_SEED).toHaveLength(6);
    expect(BATCH_2026_12_EXPENSES_SEED).toHaveLength(3);
    expect(ALL_SEED_EXPENSES).toHaveLength(9);

    const existingTotal = INITIAL_EXPENSES_SEED.reduce(
      (sum, e) => sum + e.amount_eur,
      0
    );
    const newTotal = BATCH_2026_12_EXPENSES_SEED.reduce(
      (sum, e) => sum + e.amount_eur,
      0
    );
    const combinedTotal = ALL_SEED_EXPENSES.reduce(
      (sum, e) => sum + e.amount_eur,
      0
    );

    expect(Number(existingTotal.toFixed(2))).toBe(564.69);
    expect(Number(newTotal.toFixed(2))).toBe(267.67);
    expect(Number(combinedTotal.toFixed(2))).toBe(832.36);

    // Verify all 3 new expenses are classified as OpEx under Materials
    for (const exp of BATCH_2026_12_EXPENSES_SEED) {
      expect(exp.expense_type).toBe('OpEx');
      expect(exp.category).toBe('Materials');
    }

    // Spot-check exact fields of the 3 new expenses
    expect(BATCH_2026_12_EXPENSES_SEED[0]).toMatchObject({
      date: '2026-11-25',
      supplier: 'Amazon EU',
      concept: '100x OSHINE LED Tealight Candles (CR2032 Warm Yellow)',
      category: 'Materials',
      expense_type: 'OpEx',
      amount_eur: 32.33,
    });
    expect(BATCH_2026_12_EXPENSES_SEED[1]).toMatchObject({
      date: '2026-12-01',
      supplier: 'IKEA',
      concept:
        '20x IKEA STRÅLA Cords + 20x SOLHETTA E14 Bulbs + 1x VATTENTRÅG Box',
      category: 'Materials',
      expense_type: 'OpEx',
      amount_eur: 108.39,
    });
    expect(BATCH_2026_12_EXPENSES_SEED[2]).toMatchObject({
      date: '2026-12-01',
      supplier: 'Bambu Lab EU',
      concept: '15x Bambu Lab PLA/PETG Matte 1kg Spools (14 + 1 Free Gift)',
      category: 'Materials',
      expense_type: 'OpEx',
      amount_eur: 126.95,
    });
  });

  it('defines all 15 newly purchased Bambu Lab spools with accurate quantities, weights, and prices', () => {
    expect(INITIAL_SPOOLS_SEED).toHaveLength(6);
    expect(BATCH_2026_12_SPOOLS_SEED).toHaveLength(15);
    expect(ALL_SEED_SPOOLS).toHaveLength(21);

    for (const sp of BATCH_2026_12_SPOOLS_SEED) {
      expect(sp.brand).toBe('Bambu Lab');
      expect(sp.initial_weight_g).toBe(1000);
      expect(sp.remaining_weight_g).toBe(1000);
    }

    const byFilter = (material: string, colorPart: string, price: number) =>
      BATCH_2026_12_SPOOLS_SEED.filter(
        (s) =>
          s.material === material &&
          s.color_name.includes(colorPart) &&
          s.spool_price === price
      );

    expect(byFilter('PLA Matte', 'Terracotta', 9.16)).toHaveLength(2);
    expect(byFilter('PLA Matte', 'Dark Green', 9.16)).toHaveLength(1);
    expect(byFilter('PLA Matte', 'Ash Gray', 10.78)).toHaveLength(2);
    expect(byFilter('PLA Matte', 'Dark Brown', 9.16)).toHaveLength(2);
    expect(byFilter('PLA Matte', 'Latte Brown', 9.16)).toHaveLength(4);
    expect(byFilter('PLA Matte', 'Dark Red', 9.16)).toHaveLength(2);
    expect(byFilter('PETG Matte', 'White', 8.62)).toHaveLength(1);
    expect(byFilter('PETG Matte', 'Gray', 0.0)).toHaveLength(1);

    // Ensure all 21 spool IDs and FIL codes are unique
    const ids = new Set(ALL_SEED_SPOOLS.map((s) => s.id));
    const codes = new Set(ALL_SEED_SPOOLS.map((s) => s.code));
    expect(ids.size).toBe(21);
    expect(codes.size).toBe(21);
  });

  it('merges new expenses idempotently without duplicating existing or manually logged records', () => {
    // 1. Existing 6 expenses -> adds 3 new expenses (total 9, €832.36)
    const firstPass = mergeMissingExpenses(
      INITIAL_EXPENSES_SEED,
      BATCH_2026_12_EXPENSES_SEED
    );
    expect(firstPass.added).toHaveLength(3);
    expect(firstPass.merged).toHaveLength(9);

    const total = firstPass.merged.reduce((sum, e) => sum + e.amount_eur, 0);
    expect(Number(total.toFixed(2))).toBe(832.36);

    // 2. Subsequent reload -> adds 0 expenses, still 9 total
    const secondPass = mergeMissingExpenses(
      firstPass.merged,
      BATCH_2026_12_EXPENSES_SEED
    );
    expect(secondPass.added).toHaveLength(0);
    expect(secondPass.merged).toHaveLength(9);

    // 3. Manually logged expense with different ID but same date/concept/amount -> skipped
    const manuallyLogged: ExpenseItem[] = [
      ...INITIAL_EXPENSES_SEED,
      {
        id: 'exp-manual-999',
        date: '2026-11-25',
        supplier: 'Amazon EU',
        concept: '100x OSHINE LED Tealight Candles (CR2032 Warm Yellow)',
        category: 'Materials',
        expense_type: 'OpEx',
        amount_eur: 32.33,
      },
    ];
    const thirdPass = mergeMissingExpenses(
      manuallyLogged,
      BATCH_2026_12_EXPENSES_SEED
    );
    expect(thirdPass.added).toHaveLength(2);
    expect(thirdPass.merged).toHaveLength(9);
  });

  it('merges new spools idempotently, preserves existing weights, and avoids FIL code collisions', () => {
    // Simulate existing 6 spools where FIL-001 was partially used (740g remaining)
    // and user already manually added a custom spool with code FIL-007
    const existingSpools: FilamentSpool[] = [
      ...INITIAL_SPOOLS_SEED.map((s) =>
        s.id === 'spool-1' ? { ...s, remaining_weight_g: 740 } : s
      ),
      {
        id: 'spool-custom-1',
        code: 'FIL-007',
        brand: 'Sunlu',
        material: 'PLA+',
        color_name: 'Mint Green',
        color_hex: '#34D399',
        initial_weight_g: 1000,
        remaining_weight_g: 600,
        spool_price: 12.5,
      },
    ];

    const firstPass = mergeMissingSpools(
      existingSpools,
      BATCH_2026_12_SPOOLS_SEED
    );
    expect(firstPass.added).toHaveLength(15);
    expect(firstPass.merged).toHaveLength(22);

    // Existing spools preserved untouched
    expect(
      firstPass.merged.find((s) => s.id === 'spool-1')?.remaining_weight_g
    ).toBe(740);
    expect(
      firstPass.merged.find((s) => s.id === 'spool-custom-1')?.code
    ).toBe('FIL-007');

    // No duplicate FIL codes across all 22 spools
    const uniqueCodes = new Set(firstPass.merged.map((s) => s.code));
    expect(uniqueCodes.size).toBe(22);

    // Subsequent reload adds 0 spools
    const secondPass = mergeMissingSpools(
      firstPass.merged,
      BATCH_2026_12_SPOOLS_SEED
    );
    expect(secondPass.added).toHaveLength(0);
    expect(secondPass.merged).toHaveLength(22);
  });

  it('DatabaseService initializes and reloads idempotently with €832.36 total expenses and 21 spools', async () => {
    const db = DatabaseService.getInstance();
    await db.init(true);

    const expenses1 = await db.getExpenses();
    const spools1 = await db.getSpools();

    expect(expenses1).toHaveLength(9);
    const total1 = expenses1.reduce((sum, e) => sum + e.amount_eur, 0);
    expect(Number(total1.toFixed(2))).toBe(832.36);
    expect(spools1).toHaveLength(21);

    // Simulate reload
    await db.init(true);

    const expenses2 = await db.getExpenses();
    const spools2 = await db.getSpools();

    expect(expenses2).toHaveLength(9);
    const total2 = expenses2.reduce((sum, e) => sum + e.amount_eur, 0);
    expect(Number(total2.toFixed(2))).toBe(832.36);
    expect(spools2).toHaveLength(21);
  });
});
