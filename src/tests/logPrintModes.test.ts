import { describe, expect, it } from 'vitest';
import { DEFAULT_STATE } from '../constants/defaults';
import { DatabaseService } from '../services/database';
import { calculatePrintPrice } from '../utils/calculations';
import {
  buildLogPrintPayload,
  computeRemainingAfterDeduction,
} from '../utils/logPrint';

describe('LogPrintModal Multi-Spool Pack & Already Printed Modes', () => {
  it('logs a 3-color candleholder pack with exact 2-decimal grams and restores all 3 spools on delete', async () => {
    const db = DatabaseService.getInstance();
    await db.init(true);

    const spools = await db.getSpools();
    const terracotta = spools.find((s) => s.id === 'spool-7')!; // FIL-007
    const latteBrown = spools.find((s) => s.id === 'spool-14')!; // FIL-014
    const darkGreen = spools.find((s) => s.id === 'spool-9')!; // FIL-009

    const startTerra = terracotta.remaining_weight_g;
    const startLatte = latteBrown.remaining_weight_g;
    const startGreen = darkGreen.remaining_weight_g;

    const state = {
      ...DEFAULT_STATE,
      jobName: '3-Color Candleholder Set',
      quantity: 3,
      modelWeight: 39.81,
      printHours: 2,
      printMinutes: 15,
    };
    const result = calculatePrintPrice(state);

    const { record, deductions, totalGrams, printMinutes } = buildLogPrintPayload({
      state,
      result,
      spools,
      recordType: 'sale',
      salesChannel: 'Vinted',
      soldPrice: 24.0,
      notes: 'Pack of 3',
      alreadyPrinted: false,
      isManualMultiSpool: true,
      manualSpoolRows: [
        { rowId: 'r1', spoolId: terracotta.id, grams: '39.4' },
        { rowId: 'r2', spoolId: latteBrown.id, grams: '40.02' },
        { rowId: 'r3', spoolId: darkGreen.id, grams: '40.02' },
      ],
      isAmsMultiColor: false,
      selectedSpoolId: '',
      multiSpoolMap: {},
    });

    expect(totalGrams).toBe(119.44);
    expect(printMinutes).toBe(Math.round(result.totalPrintHours * 60 * 3));
    expect(deductions).toHaveLength(3);
    expect(record.grams_used).toBe(119.44);
    expect(record.selling_price).toBe(24);
    expect(record.deductions).toEqual([
      { spool_id: terracotta.id, grams: 39.4 },
      { spool_id: latteBrown.id, grams: 40.02 },
      { spool_id: darkGreen.id, grams: 40.02 },
    ]);
    expect(JSON.parse(record.deductions_json!)).toEqual(record.deductions);

    // Log & deduct via DatabaseService
    await db.logJob(record);
    await db.deductMultipleSpools(
      deductions.map((d) => ({ spoolId: d.spool_id, grams: d.grams_used }))
    );

    const afterDeduct = await db.getSpools();
    expect(
      afterDeduct.find((s) => s.id === terracotta.id)?.remaining_weight_g
    ).toBe(Math.round((startTerra - 39.4) * 100) / 100);
    expect(
      afterDeduct.find((s) => s.id === latteBrown.id)?.remaining_weight_g
    ).toBe(Math.round((startLatte - 40.02) * 100) / 100);
    expect(
      afterDeduct.find((s) => s.id === darkGreen.id)?.remaining_weight_g
    ).toBe(Math.round((startGreen - 40.02) * 100) / 100);

    // Deleting the multi-spool sale restores exact hundredth-gram weights to all 3 spools
    await db.deleteHistoryItem(record.id);
    const afterRestore = await db.getSpools();
    expect(
      afterRestore.find((s) => s.id === terracotta.id)?.remaining_weight_g
    ).toBe(startTerra);
    expect(
      afterRestore.find((s) => s.id === latteBrown.id)?.remaining_weight_g
    ).toBe(startLatte);
    expect(
      afterRestore.find((s) => s.id === darkGreen.id)?.remaining_weight_g
    ).toBe(startGreen);
  });

  it('logs Already Printed (From Stock) sales with 0g deducted, 0 min print time, and untouched spool stock', async () => {
    const db = DatabaseService.getInstance();
    await db.init(true);

    const spoolsBefore = await db.getSpools();
    const state = {
      ...DEFAULT_STATE,
      jobName: 'Candleholder (From Batch)',
      selectedSpoolId: 'spool-14',
      quantity: 1,
      modelWeight: 40,
      printHours: 1,
      printMinutes: 30,
    };
    const result = calculatePrintPrice(state);

    const { record, deductions, totalGrams, printMinutes } = buildLogPrintPayload({
      state,
      result,
      spools: spoolsBefore,
      recordType: 'sale',
      salesChannel: 'Wallapop',
      soldPrice: 15.0,
      notes: 'Sold from plate #2',
      alreadyPrinted: true,
      isManualMultiSpool: false,
      manualSpoolRows: [],
      isAmsMultiColor: false,
      selectedSpoolId: 'spool-14',
      multiSpoolMap: {},
    });

    expect(deductions).toEqual([]);
    expect(totalGrams).toBe(0);
    expect(printMinutes).toBe(0);
    expect(record.spool_id).toBe('');
    expect(record.grams_used).toBe(0);
    expect(record.print_minutes).toBe(0);
    expect(record.deductions).toEqual([]);
    expect(record.deductions_json).toBe('[]');
    expect(record.selling_price).toBe(15);
    expect(record.production_cost).toBe(
      Math.round(result.batchProductionCost * 100) / 100
    );
    expect(record.net_profit).toBe(
      Math.round((15 - result.batchProductionCost) * 100) / 100
    );
    expect(record.notes).toBe('[From Stock] Sold from plate #2');

    await db.logJob(record);

    // Spool stock completely untouched
    const spoolsAfterLog = await db.getSpools();
    expect(
      spoolsAfterLog.find((s) => s.id === 'spool-14')?.remaining_weight_g
    ).toBe(spoolsBefore.find((s) => s.id === 'spool-14')?.remaining_weight_g);

    // Deleting the from-stock sale also leaves spool stock completely untouched
    await db.deleteHistoryItem(record.id);
    const spoolsAfterDelete = await db.getSpools();
    expect(
      spoolsAfterDelete.find((s) => s.id === 'spool-14')?.remaining_weight_g
    ).toBe(spoolsBefore.find((s) => s.id === 'spool-14')?.remaining_weight_g);
  });

  it('computes cumulative remaining weight accurately and clamps at 0g', () => {
    const spool = {
      id: 'spool-x',
      code: 'FIL-099',
      brand: 'Bambu Lab',
      material: 'PLA Matte',
      color_name: 'Terracotta',
      color_hex: '#B15533',
      initial_weight_g: 1000,
      remaining_weight_g: 100,
      spool_price: 9.16,
    };

    expect(computeRemainingAfterDeduction(spool, 39.4)).toBe(60.6);
    expect(computeRemainingAfterDeduction(spool, 40.02)).toBe(59.98);
    expect(computeRemainingAfterDeduction(spool, 150)).toBe(0);
  });
});
