import { DEFAULT_STATE } from '../constants/defaults';
import type { CalculatorState, ExtraCostItem, WorkshopSettings } from '../types/calculator';

export const POST_LOG_DEFAULT_FAILURE_BUFFER = 20;

/**
 * Resets only job-specific fields after logging a print or sale.
 * Preserves all workshop settings (currency, labor rate, electricity,
 * machine & upkeep, selected spool) and pinned recurring Additional Costs.
 */
export function resetJobOnlyState(
  state: CalculatorState,
  savedSettings?: WorkshopSettings | null
): CalculatorState {
  const pinnedCosts: ExtraCostItem[] = Array.isArray(state.otherCosts)
    ? state.otherCosts.filter((item) => item.pinned === true).map((item) => ({ ...item }))
    : [];

  return {
    ...state,
    jobName: '',
    modelWeight: 0,
    printHours: 0,
    printMinutes: 0,
    quantity: 1,
    failedPrintsMarkup: POST_LOG_DEFAULT_FAILURE_BUFFER,
    profitMarkup: savedSettings?.default_markup ?? DEFAULT_STATE.profitMarkup,
    otherCosts: pinnedCosts,
    multiColorSlots: undefined,
  };
}
