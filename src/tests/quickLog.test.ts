import { describe, expect, it } from 'vitest';
import { DatabaseService } from '../services/database';
import type { FilamentSpool } from '../types/calculator';
import { buildQuickLogRecord } from '../utils/quickLog';

describe('Quick Calibration / Failed Print Logger', () => {
  const sampleSpool: FilamentSpool = {
    id: 'spool-14',
    code: 'FIL-014',
    brand: 'Bambu Lab',
    material: 'PLA Matte',
    color_name: 'Latte Brown #1 (11800 · Refill)',
    color_hex: '#D3B7A7',
    initial_weight_g: 1000,
    remaining_weight_g: 1000,
    spool_price: 9.16,
  };

  it('logs exact grams with NO failure buffer and €0.00 revenue for Calibration Test', () => {
    const { record, deductions, exactGrams } = buildQuickLogRecord({
      spool: sampleSpool,
      gramsUsed: 12.5,
      type: 'Calibration Test',
      label: 'Flow Rate Calibration',
      printHours: 0,
      printMinutes: 35,
      now: new Date('2026-12-31T12:00:00.000Z'),
    });

    expect(exactGrams).toBe(12.5);
    expect(deductions).toHaveLength(1);
    expect(deductions[0]).toMatchObject({
      spool_id: 'spool-14',
      spool_code: 'FIL-014',
      grams_used: 12.5,
    });

    expect(record.grams_used).toBe(12.5);
    expect(record.selling_price).toBe(0);
    expect(record.record_type).toBe('print_only');
    expect(record.sales_channel).toBe('Internal');
    expect(record.print_minutes).toBe(35);
    expect(record.project_name).toBe('Flow Rate Calibration');
    expect(record.notes).toBe('[Calibration Test] Flow Rate Calibration');
    // Material cost: 12.5g * (€9.16 / 1000g) = €0.1145 -> €0.11
    expect(record.production_cost).toBe(0.11);
    expect(record.net_profit).toBe(-0.11);
    expect(record.deductions).toEqual([{ spool_id: 'spool-14', grams: 12.5 }]);
  });

  it('uses the type name when label is empty and converts hours + minutes cleanly', () => {
    const { record } = buildQuickLogRecord({
      spool: sampleSpool,
      gramsUsed: 48.2,
      type: 'Failed Print',
      printHours: 1,
      printMinutes: 25,
    });

    expect(record.project_name).toBe('Failed Print');
    expect(record.notes).toBe('[Failed Print]');
    expect(record.print_minutes).toBe(85);
    expect(record.selling_price).toBe(0);
    expect(record.grams_used).toBe(48.2);
  });

  it('handles free-gift (€0.00) spools cleanly without producing -0 profit', () => {
    const freeSpool: FilamentSpool = {
      ...sampleSpool,
      id: 'spool-21',
      code: 'FIL-021',
      spool_price: 0,
    };

    const { record } = buildQuickLogRecord({
      spool: freeSpool,
      gramsUsed: 15,
      type: 'Internal / Personal',
      label: 'Cable Clip',
    });

    expect(record.production_cost).toBe(0);
    expect(Object.is(record.net_profit, -0)).toBe(false);
    expect(record.net_profit).toBe(0);
  });

  it('deducts exact grams in DatabaseService and refunds them cleanly on deletion', async () => {
    const db = DatabaseService.getInstance();
    await db.init(true);

    const spoolsBefore = await db.getSpools();
    const targetBefore = spoolsBefore.find((s) => s.id === 'spool-14')!;
    const startWeight = targetBefore.remaining_weight_g;

    const { record, deductions } = buildQuickLogRecord({
      spool: targetBefore,
      gramsUsed: 17.3,
      type: 'Calibration Test',
      label: 'Pressure Advance Test',
    });

    await db.logJob(record);
    await db.deductMultipleSpools(
      deductions.map((d) => ({ spoolId: d.spool_id, grams: d.grams_used }))
    );

    const spoolsAfterLog = await db.getSpools();
    const targetAfterLog = spoolsAfterLog.find((s) => s.id === 'spool-14')!;
    expect(targetAfterLog.remaining_weight_g).toBe(
      Math.round((startWeight - 17.3) * 10) / 10
    );

    // Deleting the quick-log entry restores the exact 17.3g back to the spool
    await db.deleteHistoryItem(record.id);
    const spoolsAfterDelete = await db.getSpools();
    const targetAfterDelete = spoolsAfterDelete.find((s) => s.id === 'spool-14')!;
    expect(targetAfterDelete.remaining_weight_g).toBe(startWeight);
  });
});
