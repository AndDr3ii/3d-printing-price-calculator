import type {
  FilamentSpool,
  JobHistoryRecord,
  MulticolorDeductionRecord,
  QuickLogType,
} from '../types/calculator';

export interface QuickLogParams {
  spool: FilamentSpool;
  gramsUsed: number;
  type: QuickLogType;
  label?: string;
  printHours?: number;
  printMinutes?: number;
  now?: Date;
}

export interface QuickLogBuildResult {
  record: JobHistoryRecord;
  deductions: MulticolorDeductionRecord[];
  exactGrams: number;
}

/**
 * Builds a calibration / failed print / internal usage history record
 * with exact gram deduction (NO failure markup buffer) and €0.00 revenue.
 */
export function buildQuickLogRecord({
  spool,
  gramsUsed,
  type,
  label = '',
  printHours = 0,
  printMinutes = 0,
  now = new Date(),
}: QuickLogParams): QuickLogBuildResult {
  const exactGrams = Math.max(0, Math.round(gramsUsed * 10) / 10);
  const initialWeight = spool.initial_weight_g > 0 ? spool.initial_weight_g : 1000;
  const costPerGram = (spool.spool_price || 0) / initialWeight;
  const productionCost = Math.round(exactGrams * costPerGram * 100) / 100;
  const netProfit = productionCost === 0 ? 0 : Math.round(-productionCost * 100) / 100;

  const safeHours = Number.isFinite(printHours) && printHours > 0 ? printHours : 0;
  const safeMinutes = Number.isFinite(printMinutes) && printMinutes > 0 ? printMinutes : 0;
  const totalPrintMinutes = Math.round(safeHours * 60 + safeMinutes);

  const trimmedLabel = label.trim();
  const projectName = trimmedLabel || type;
  const notes = `[${type}]${trimmedLabel ? ` ${trimmedLabel}` : ''}`;

  const canonicalDeductions = [{ spool_id: spool.id, grams: exactGrams }];
  const deductions: MulticolorDeductionRecord[] = [
    {
      spool_id: spool.id,
      spool_code: spool.code,
      color_name: spool.color_name,
      color_hex: spool.color_hex,
      grams_used: exactGrams,
    },
  ];

  const record: JobHistoryRecord = {
    id: `job-${now.getTime()}-${Math.random().toString(36).substring(2, 6)}`,
    date: now.toISOString(),
    project_name: projectName,
    spool_id: spool.id,
    spool_code: spool.code,
    spool_color_name: spool.color_name,
    spool_color_hex: spool.color_hex,
    grams_used: exactGrams,
    print_minutes: totalPrintMinutes,
    quantity: 1,
    production_cost: productionCost,
    selling_price: 0,
    net_profit: netProfit,
    record_type: 'print_only',
    sales_channel: 'Internal',
    notes,
    deductions: canonicalDeductions,
    deductions_json: JSON.stringify(canonicalDeductions),
  };

  return { record, deductions, exactGrams };
}
