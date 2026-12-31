import { describe, expect, it } from 'vitest';
import { DEFAULT_STATE } from '../constants/defaults';
import {
  applyWorkshopSettingsToCalculatorState,
  extractWorkshopSettingsFromCalculatorState,
} from '../services/database';
import type { CalculatorState, WorkshopSettings } from '../types/calculator';
import {
  POST_LOG_DEFAULT_FAILURE_BUFFER,
  resetJobOnlyState,
} from '../utils/jobReset';

describe('Smart Reset Job Only & Pinned Additional Costs', () => {
  it('clears job-specific fields, preserves pinned recurring costs, removes one-off items, and keeps workshop settings', () => {
    const activeJobState: CalculatorState = {
      ...DEFAULT_STATE,
      jobName: 'Ribbed Spiral Vase',
      selectedSpoolId: 'spool-14',
      currency: 'EUR',
      filamentType: 'PLA',
      spoolPrice: 9.16,
      spoolWeight: 1000,
      modelWeight: 142.5,
      failedPrintsMarkup: 5,
      laborEnabled: true,
      printHours: 4,
      printMinutes: 35,
      preparationMinutes: 10,
      postProcessingMinutes: 12,
      laborHourlyRate: 14,
      electricityEnabled: true,
      printerWatts: 126,
      electricityCostPerKwh: 0.27,
      depreciationEnabled: true,
      printerPurchasePrice: 344.7,
      investmentReturnYears: 2,
      dailyCommercialUsageHours: 6,
      repairCostPercent: 10,
      otherCosts: [
        { id: 'c-1', name: 'Nelly Classic', cost: 0.06, pinned: true },
        { id: 'c-2', name: 'Filament Drying (PLA)', cost: 0.03, pinned: true },
        { id: 'c-3', name: 'Packaging Box & Ribbon', cost: 0.65, pinned: false },
        { id: 'c-4', name: 'Thank You Card', cost: 0.15 },
      ],
      profitMarkup: 65,
      quantity: 3,
      multiColorSlots: [
        {
          slotId: 1,
          type: 'PLA',
          color: '#D3B7A7',
          usedGrams: 100,
          assignedSpoolId: 'spool-14',
        },
        {
          slotId: 2,
          type: 'PLA',
          color: '#B15533',
          usedGrams: 42.5,
          assignedSpoolId: 'spool-7',
        },
      ],
    };

    const savedSettings: WorkshopSettings = {
      id: 1,
      currency: 'EUR',
      electricity_rate: 0.27,
      labor_rate: 14,
      packaging_cost: 0.06,
      default_markup: 35,
      failure_buffer: 20,
      printer_price: 344.7,
      printer_power_w: 126,
      daily_usage_hours: 6,
      roi_years: 2,
      repair_pct: 10,
    };

    const reset = resetJobOnlyState(activeJobState, savedSettings);

    // Job-specific fields cleared/reset
    expect(reset.jobName).toBe('');
    expect(reset.modelWeight).toBe(0);
    expect(reset.printHours).toBe(0);
    expect(reset.printMinutes).toBe(0);
    expect(reset.quantity).toBe(1);
    expect(reset.failedPrintsMarkup).toBe(POST_LOG_DEFAULT_FAILURE_BUFFER);
    expect(reset.failedPrintsMarkup).toBe(20);
    expect(reset.profitMarkup).toBe(35);
    expect(reset.multiColorSlots).toBeUndefined();

    // Pinned recurring consumables preserved; one-off items removed
    expect(reset.otherCosts).toEqual([
      { id: 'c-1', name: 'Nelly Classic', cost: 0.06, pinned: true },
      { id: 'c-2', name: 'Filament Drying (PLA)', cost: 0.03, pinned: true },
    ]);

    // Workshop settings & selected spool untouched
    expect(reset.currency).toBe('EUR');
    expect(reset.laborHourlyRate).toBe(14);
    expect(reset.printerWatts).toBe(126);
    expect(reset.electricityCostPerKwh).toBe(0.27);
    expect(reset.printerPurchasePrice).toBe(344.7);
    expect(reset.investmentReturnYears).toBe(2);
    expect(reset.dailyCommercialUsageHours).toBe(6);
    expect(reset.repairCostPercent).toBe(10);
    expect(reset.selectedSpoolId).toBe('spool-14');
    expect(reset.spoolPrice).toBe(9.16);
    expect(reset.filamentType).toBe('PLA');
  });

  it('persists and restores only pinned additional costs via WorkshopSettings', () => {
    const state: CalculatorState = {
      ...DEFAULT_STATE,
      otherCosts: [
        { id: 'p-1', name: 'Nelly Classic', cost: 0.06, pinned: true },
        { id: 'p-2', name: 'Filament Drying (PLA)', cost: 0.03, pinned: true },
        { id: 'u-1', name: 'One-off Gift Box', cost: 1.2, pinned: false },
      ],
      profitMarkup: 40,
      failedPrintsMarkup: 20,
      laborHourlyRate: 14,
      printerWatts: 126,
      electricityCostPerKwh: 0.27,
    };

    const extracted = extractWorkshopSettingsFromCalculatorState(state);
    expect(extracted.pinned_other_costs_json).toBeDefined();

    const parsedPinned = JSON.parse(extracted.pinned_other_costs_json!);
    expect(parsedPinned).toEqual([
      { id: 'p-1', name: 'Nelly Classic', cost: 0.06, pinned: true },
      { id: 'p-2', name: 'Filament Drying (PLA)', cost: 0.03, pinned: true },
    ]);

    const restored = applyWorkshopSettingsToCalculatorState(
      DEFAULT_STATE,
      extracted
    );
    expect(restored.otherCosts).toEqual([
      { id: 'p-1', name: 'Nelly Classic', cost: 0.06, pinned: true },
      { id: 'p-2', name: 'Filament Drying (PLA)', cost: 0.03, pinned: true },
    ]);
    expect(restored.laborHourlyRate).toBe(14);
    expect(restored.printerWatts).toBe(126);
    expect(restored.electricityCostPerKwh).toBe(0.27);
  });

  it('remains backward-compatible when legacy settings lack pinned_other_costs_json', () => {
    const legacySettings: WorkshopSettings = {
      id: 1,
      currency: 'EUR',
      electricity_rate: 0.15,
      labor_rate: 10,
      packaging_cost: 0.5,
      default_markup: 30,
      failure_buffer: 10,
      printer_price: 286.35,
      printer_power_w: 100,
      daily_usage_hours: 6,
      roi_years: 1,
      repair_pct: 10,
    };

    const restored = applyWorkshopSettingsToCalculatorState(
      DEFAULT_STATE,
      legacySettings
    );
    expect(restored.otherCosts).toEqual([
      { id: 'item-1', name: 'Packaging & Box', cost: 0.5 },
    ]);
  });
});
