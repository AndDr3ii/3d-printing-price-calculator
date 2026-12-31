import type {
  CalculationResult,
  CalculatorState,
  FilamentSpool,
  JobHistoryRecord,
  MulticolorDeductionRecord,
  RecordType,
  SalesChannel,
} from '../types/calculator';

export interface ManualSpoolDeductionRow {
  rowId: string;
  spoolId: string;
  grams: string;
}

export interface BuildLogPrintParams {
  state: CalculatorState;
  result: CalculationResult;
  spools: FilamentSpool[];
  recordType: RecordType;
  salesChannel: SalesChannel;
  soldPrice: number;
  notes: string;
  alreadyPrinted: boolean;
  isManualMultiSpool: boolean;
  manualSpoolRows: ManualSpoolDeductionRow[];
  isAmsMultiColor: boolean;
  selectedSpoolId: string;
  multiSpoolMap: Record<number, string>;
  now?: Date;
}

export interface BuildLogPrintOutput {
  record: JobHistoryRecord;
  deductions: MulticolorDeductionRecord[];
  totalGrams: number;
  printMinutes: number;
}

export function roundGrams(value: number): number {
  if (!Number.isFinite(value)) return 0;
  return Math.round(value * 100) / 100;
}

/**
 * Computes the remaining weight of a spool after subtracting total planned
 * grams across all rows referencing that spool.
 */
export function computeRemainingAfterDeduction(
  spool: FilamentSpool,
  gramsForSpool: number
): number {
  return Math.max(0, roundGrams((spool.remaining_weight_g ?? 0) - gramsForSpool));
}

/**
 * Builds the canonical JobHistoryRecord and spool deductions array for
 * single-spool, manual multi-spool/pack, Bambu AMS Lite multi-color,
 * and "Already Printed (From Stock)" modes.
 */
export function buildLogPrintPayload({
  state,
  result,
  spools,
  recordType,
  salesChannel,
  soldPrice,
  notes,
  alreadyPrinted,
  isManualMultiSpool,
  manualSpoolRows,
  isAmsMultiColor,
  selectedSpoolId,
  multiSpoolMap,
  now = new Date(),
}: BuildLogPrintParams): BuildLogPrintOutput {
  const qty = Math.max(1, Math.floor(state.quantity) || 1);
  const failureMultiplier = 1 + (state.failedPrintsMarkup || 0) / 100;
  const defaultTotalGrams = roundGrams(state.modelWeight * qty * failureMultiplier);
  const calculatedPrintMinutes = Math.round(result.totalPrintHours * 60 * qty);

  const numericSoldPrice = Number.isFinite(soldPrice) ? soldPrice : 0;
  const calculatedProfit =
    recordType === 'sale'
      ? numericSoldPrice - result.batchProductionCost
      : -result.batchProductionCost;

  let deductions: MulticolorDeductionRecord[] = [];
  let totalGrams = 0;
  let printMinutes = calculatedPrintMinutes;

  const trimmedNotes = notes.trim();
  let finalNotes = trimmedNotes;

  if (alreadyPrinted) {
    deductions = [];
    totalGrams = 0;
    printMinutes = 0;
    if (!trimmedNotes.toLowerCase().includes('from stock')) {
      finalNotes = trimmedNotes ? `[From Stock] ${trimmedNotes}` : '[From Stock]';
    }
  } else if (isManualMultiSpool) {
    deductions = manualSpoolRows
      .map((row) => {
        const grams = Math.max(0, roundGrams(parseFloat(row.grams) || 0));
        if (!row.spoolId || grams <= 0) return null;
        const matchedSpool = spools.find((s) => s.id === row.spoolId);
        return {
          spool_id: row.spoolId,
          spool_code: matchedSpool?.code,
          color_name: matchedSpool?.color_name,
          color_hex: matchedSpool?.color_hex,
          grams_used: grams,
        } as MulticolorDeductionRecord;
      })
      .filter((item): item is MulticolorDeductionRecord => item !== null);
    totalGrams = roundGrams(deductions.reduce((sum, d) => sum + d.grams_used, 0));
  } else if (isAmsMultiColor && state.multiColorSlots) {
    deductions = state.multiColorSlots
      .map((slot) => {
        const spoolId = multiSpoolMap[slot.slotId] || slot.assignedSpoolId || '';
        const matchedSpool = spools.find((s) => s.id === spoolId);
        const grams = roundGrams(slot.usedGrams * qty * failureMultiplier);
        if (!spoolId || grams <= 0) return null;
        return {
          spool_id: spoolId,
          spool_code: matchedSpool?.code,
          color_name: matchedSpool?.color_name || slot.color,
          color_hex: matchedSpool?.color_hex || slot.color,
          grams_used: grams,
        } as MulticolorDeductionRecord;
      })
      .filter((item): item is MulticolorDeductionRecord => item !== null);
    totalGrams = roundGrams(deductions.reduce((sum, d) => sum + d.grams_used, 0));
  } else if (selectedSpoolId) {
    const selectedSpool = spools.find((s) => s.id === selectedSpoolId);
    totalGrams = defaultTotalGrams;
    deductions = [
      {
        spool_id: selectedSpoolId,
        spool_code: selectedSpool?.code,
        color_name: selectedSpool?.color_name,
        color_hex: selectedSpool?.color_hex,
        grams_used: totalGrams,
      },
    ];
  }

  const primarySpool =
    deductions.length > 0
      ? spools.find((s) => s.id === deductions[0].spool_id)
      : undefined;

  const canonicalDeductions = deductions.map((d) => ({
    spool_id: d.spool_id,
    grams: d.grams_used,
  }));

  const record: JobHistoryRecord = {
    id: `job-${now.getTime()}-${Math.random().toString(36).substring(2, 6)}`,
    date: now.toISOString(),
    project_name: state.jobName || 'Custom 3D Print Job',
    spool_id: alreadyPrinted ? '' : deductions[0]?.spool_id || selectedSpoolId,
    spool_code: alreadyPrinted ? undefined : primarySpool?.code,
    spool_color_name: alreadyPrinted ? undefined : primarySpool?.color_name,
    spool_color_hex: alreadyPrinted ? undefined : primarySpool?.color_hex,
    grams_used: totalGrams,
    print_minutes: printMinutes,
    quantity: qty,
    production_cost: Math.round(result.batchProductionCost * 100) / 100,
    selling_price:
      recordType === 'sale' ? Math.round(numericSoldPrice * 100) / 100 : 0,
    net_profit: Math.round(calculatedProfit * 100) / 100,
    record_type: recordType,
    sales_channel: recordType === 'sale' ? salesChannel : 'Internal',
    notes: finalNotes,
    multicolor_deductions: deductions.length > 1 ? deductions : undefined,
    deductions: canonicalDeductions,
    deductions_json: JSON.stringify(canonicalDeductions),
  };

  return { record, deductions, totalGrams, printMinutes };
}
