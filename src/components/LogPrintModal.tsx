import {
  CheckCircle2,
  DollarSign,
  Layers,
  PackageCheck,
  PackageMinus,
  Plus,
  Trash2,
  X,
} from 'lucide-react';
import { useMemo, useState } from 'react';
import { CURRENCIES } from '../constants/defaults';
import type {
  CalculationResult,
  CalculatorState,
  FilamentSpool,
  JobHistoryRecord,
  MulticolorDeductionRecord,
  RecordType,
  SalesChannel,
} from '../types/calculator';
import {
  buildLogPrintPayload,
  computeRemainingAfterDeduction,
  roundGrams,
  type ManualSpoolDeductionRow,
} from '../utils/logPrint';

interface LogPrintModalProps {
  isOpen: boolean;
  onClose: () => void;
  state: CalculatorState;
  result: CalculationResult;
  spools: FilamentSpool[];
  onConfirm: (
    record: JobHistoryRecord,
    deductions: MulticolorDeductionRecord[]
  ) => Promise<void>;
}

export function LogPrintModal({
  isOpen,
  onClose,
  state,
  result,
  spools,
  onConfirm,
}: LogPrintModalProps) {
  const qty = Math.max(1, Math.floor(state.quantity) || 1);
  const currencySymbol = CURRENCIES[state.currency]?.symbol || '€';

  // Total filament grams consumed = modelWeight * quantity * (1 + failedPrintsMarkup / 100)
  const failureMultiplier = 1 + (state.failedPrintsMarkup || 0) / 100;
  const defaultTotalGrams = roundGrams(
    state.modelWeight * qty * failureMultiplier
  );

  const isAmsMultiColor = Boolean(
    state.multiColorSlots && state.multiColorSlots.length > 1
  );

  const [recordType, setRecordType] = useState<RecordType>('sale');
  const [salesChannel, setSalesChannel] = useState<SalesChannel>('Vinted');
  const [soldPrice, setSoldPrice] = useState<string>(
    result.batchSellingPrice.toFixed(2)
  );
  const [alreadyPrinted, setAlreadyPrinted] = useState<boolean>(false);

  // Single spool state
  const [selectedSpoolId, setSelectedSpoolId] = useState<string>(
    state.selectedSpoolId || (spools.length > 0 ? spools[0].id : '')
  );

  // Manual multi-spool / pack deduction rows
  const [isManualMultiSpool, setIsManualMultiSpool] = useState<boolean>(false);
  const [manualSpoolRows, setManualSpoolRows] = useState<
    ManualSpoolDeductionRow[]
  >([]);

  // Multi-color per-slot spool mapping: slotId -> spoolId
  const [multiSpoolMap, setMultiSpoolMap] = useState<Record<number, string>>(
    () => {
      const initMap: Record<number, string> = {};
      if (state.multiColorSlots) {
        for (const slot of state.multiColorSlots) {
          initMap[slot.slotId] =
            slot.assignedSpoolId || (spools.length > 0 ? spools[0].id : '');
        }
      }
      return initMap;
    }
  );

  const [notes, setNotes] = useState<string>('');
  const [isSubmitting, setIsSubmitting] = useState(false);

  // Live totals across active spool mode
  const plannedGramsBySpool = useMemo(() => {
    const totals = new Map<string, number>();
    if (alreadyPrinted) return totals;

    if (isManualMultiSpool) {
      for (const row of manualSpoolRows) {
        if (!row.spoolId) continue;
        const g = Math.max(0, roundGrams(parseFloat(row.grams) || 0));
        totals.set(row.spoolId, roundGrams((totals.get(row.spoolId) || 0) + g));
      }
    } else if (isAmsMultiColor && state.multiColorSlots) {
      for (const slot of state.multiColorSlots) {
        const sId = multiSpoolMap[slot.slotId] || slot.assignedSpoolId || '';
        if (!sId) continue;
        const g = roundGrams(slot.usedGrams * qty * failureMultiplier);
        totals.set(sId, roundGrams((totals.get(sId) || 0) + g));
      }
    } else if (selectedSpoolId) {
      totals.set(selectedSpoolId, defaultTotalGrams);
    }
    return totals;
  }, [
    alreadyPrinted,
    defaultTotalGrams,
    failureMultiplier,
    isAmsMultiColor,
    isManualMultiSpool,
    manualSpoolRows,
    multiSpoolMap,
    qty,
    selectedSpoolId,
    state.multiColorSlots,
  ]);

  if (!isOpen) return null;

  const selectedSpool = spools.find((s) => s.id === selectedSpoolId);
  const numericSoldPrice = parseFloat(soldPrice) || 0;
  const calculatedProfit =
    recordType === 'sale'
      ? numericSoldPrice - result.batchProductionCost
      : -result.batchProductionCost;

  const displayedTotalGrams = alreadyPrinted
    ? 0
    : isManualMultiSpool
      ? roundGrams(
          manualSpoolRows.reduce(
            (sum, r) => sum + Math.max(0, parseFloat(r.grams) || 0),
            0
          )
        )
      : defaultTotalGrams;

  const pickNextUnusedSpoolId = (usedIds: string[]): string => {
    const unused = spools.find((s) => !usedIds.includes(s.id));
    return unused?.id || spools[0]?.id || '';
  };

  const handleEnableMultiSpool = () => {
    if (!isManualMultiSpool) {
      const firstId = selectedSpoolId || spools[0]?.id || '';
      const secondId = pickNextUnusedSpoolId([firstId]);
      setManualSpoolRows([
        {
          rowId: `row-${Date.now()}-1`,
          spoolId: firstId,
          grams: defaultTotalGrams > 0 ? String(defaultTotalGrams) : '',
        },
        {
          rowId: `row-${Date.now()}-2`,
          spoolId: secondId,
          grams: '',
        },
      ]);
      setIsManualMultiSpool(true);
    } else {
      const used = manualSpoolRows.map((r) => r.spoolId);
      setManualSpoolRows((prev) => [
        ...prev,
        {
          rowId: `row-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
          spoolId: pickNextUnusedSpoolId(used),
          grams: '',
        },
      ]);
    }
  };

  const handleUpdateManualRow = (
    rowId: string,
    patch: Partial<Pick<ManualSpoolDeductionRow, 'spoolId' | 'grams'>>
  ) => {
    setManualSpoolRows((prev) =>
      prev.map((row) => (row.rowId === rowId ? { ...row, ...patch } : row))
    );
  };

  const handleRemoveManualRow = (rowId: string) => {
    setManualSpoolRows((prev) => {
      const next = prev.filter((row) => row.rowId !== rowId);
      if (next.length <= 1) {
        if (next[0]?.spoolId) setSelectedSpoolId(next[0].spoolId);
        setIsManualMultiSpool(false);
        return [];
      }
      return next;
    });
  };

  const hasValidManualDeduction =
    !isManualMultiSpool ||
    manualSpoolRows.some(
      (r) => r.spoolId && roundGrams(parseFloat(r.grams) || 0) > 0
    );

  const canSubmit =
    !isSubmitting &&
    (alreadyPrinted ||
      (isManualMultiSpool
        ? hasValidManualDeduction
        : isAmsMultiColor
          ? true
          : Boolean(selectedSpoolId)));

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!canSubmit) return;

    setIsSubmitting(true);
    try {
      const { record, deductions } = buildLogPrintPayload({
        state,
        result,
        spools,
        recordType,
        salesChannel,
        soldPrice: numericSoldPrice,
        notes,
        alreadyPrinted,
        isManualMultiSpool,
        manualSpoolRows,
        isAmsMultiColor,
        selectedSpoolId,
        multiSpoolMap,
      });

      await onConfirm(record, deductions);
      onClose();
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <div className="modal-backdrop" onClick={onClose}>
      <div
        className="modal-card"
        onClick={(e) => e.stopPropagation()}
        role="dialog"
        aria-modal="true"
      >
        <div className="modal-header">
          <div className="modal-header-title-wrap">
            <span className="modal-icon-badge">
              <PackageMinus size={20} />
            </span>
            <div>
              <h3 className="modal-title">Log Print &amp; Deduct Stock</h3>
              <p className="modal-subtitle">
                Record this job into SQLite history and update your spool inventory
              </p>
            </div>
          </div>
          <button
            type="button"
            className="modal-close-btn"
            onClick={onClose}
            aria-label="Close modal"
          >
            <X size={18} />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="modal-body">
          {/* Summary Banner */}
          <div className="modal-summary-banner">
            <div className="modal-banner-col">
              <span className="modal-banner-label">Job Name</span>
              <strong className="modal-banner-val modal-banner-truncate">
                {state.jobName || '3D Print Job'}
              </strong>
            </div>
            <div className="modal-banner-col">
              <span className="modal-banner-label">Quantity</span>
              <strong className="modal-banner-val">{qty}x units</strong>
            </div>
            <div className="modal-banner-col">
              <span className="modal-banner-label">Grams to Deduct</span>
              <strong
                className={`modal-banner-val font-mono ${
                  alreadyPrinted ? 'text-muted' : 'text-accent'
                }`}
              >
                {alreadyPrinted ? '0 g (From Stock)' : `${displayedTotalGrams} g`}
              </strong>
            </div>
          </div>

          {/* Already Printed / From Stock Checkbox */}
          <label className="already-printed-toggle">
            <input
              type="checkbox"
              checked={alreadyPrinted}
              onChange={(e) => setAlreadyPrinted(e.target.checked)}
            />
            <div className="already-printed-copy">
              <span className="already-printed-title">
                <PackageCheck size={15} />
                Already Printed (Do not deduct spool stock or add printer hours)
              </span>
              <span className="already-printed-sub">
                Records revenue, cost &amp; profit for ROI tracking with 0g deducted and 0 min print time.
              </span>
            </div>
          </label>

          {/* Filament Deduction Selectors */}
          {!alreadyPrinted && (
            <>
              {isManualMultiSpool ? (
                <div className="field-group">
                  <div className="field-label-row multi-spool-header-row">
                    <div className="multi-spool-title-group">
                      <label className="field-label">
                        Multi-Spool / Pack Deductions
                      </label>
                      <span className="multicolor-count-tag">
                        <Layers size={13} /> {manualSpoolRows.length} Spools
                      </span>
                    </div>
                    <button
                      type="button"
                      className="btn-link-subtle"
                      onClick={() => {
                        if (manualSpoolRows[0]?.spoolId) {
                          setSelectedSpoolId(manualSpoolRows[0].spoolId);
                        }
                        setIsManualMultiSpool(false);
                      }}
                    >
                      Use single spool
                    </button>
                  </div>

                  <div className="modal-multicolor-list">
                    {manualSpoolRows.map((row) => {
                      const assignedSpool = spools.find(
                        (s) => s.id === row.spoolId
                      );
                      const cumulativeForSpool =
                        plannedGramsBySpool.get(row.spoolId) || 0;

                      return (
                        <div key={row.rowId} className="manual-spool-row-card">
                          <div className="manual-spool-row-grid">
                            <select
                              className="field-select quick-log-spool-select"
                              aria-label="Spool to deduct"
                              value={row.spoolId}
                              onChange={(e) =>
                                handleUpdateManualRow(row.rowId, {
                                  spoolId: e.target.value,
                                })
                              }
                              required
                            >
                              <option value="">Select workshop spool...</option>
                              {spools.map((sp) => (
                                <option key={sp.id} value={sp.id}>
                                  {sp.code} · {sp.brand} {sp.material}{' '}
                                  {sp.color_name} (
                                  {roundGrams(sp.remaining_weight_g)}g left)
                                </option>
                              ))}
                            </select>

                            <div className="input-shell">
                              <input
                                type="number"
                                step="any"
                                min="0"
                                className="field-input font-mono has-suffix"
                                aria-label="Grams to deduct"
                                placeholder="0.0"
                                value={row.grams}
                                onChange={(e) =>
                                  handleUpdateManualRow(row.rowId, {
                                    grams: e.target.value,
                                  })
                                }
                              />
                              <span className="input-affix input-suffix">g</span>
                            </div>

                            <button
                              type="button"
                              className="btn-icon-subtle btn-delete"
                              title="Remove spool row"
                              aria-label="Remove spool row"
                              onClick={() => handleRemoveManualRow(row.rowId)}
                            >
                              <Trash2 size={15} />
                            </button>
                          </div>

                          {assignedSpool && (
                            <div className="modal-slot-remainder">
                              Left after:{' '}
                              <strong>
                                {computeRemainingAfterDeduction(
                                  assignedSpool,
                                  cumulativeForSpool
                                )}{' '}
                                g
                              </strong>
                            </div>
                          )}
                        </div>
                      );
                    })}
                  </div>

                  <button
                    type="button"
                    className="btn-add-spool-row"
                    onClick={handleEnableMultiSpool}
                  >
                    <Plus size={14} /> Add Another Spool (Multi-Color / Pack)
                  </button>
                </div>
              ) : isAmsMultiColor && state.multiColorSlots ? (
                <div className="field-group">
                  <div className="field-label-row">
                    <label className="field-label">
                      Bambu AMS Lite Multi-Color Slot Deductions
                    </label>
                    <span className="multicolor-count-tag">
                      <Layers size={13} /> {state.multiColorSlots.length} Slots
                    </span>
                  </div>
                  <div className="modal-multicolor-list">
                    {state.multiColorSlots.map((slot) => {
                      const slotGrams = roundGrams(
                        slot.usedGrams * qty * failureMultiplier
                      );
                      const currentSpoolId =
                        multiSpoolMap[slot.slotId] ||
                        slot.assignedSpoolId ||
                        '';
                      const assignedSpool = spools.find(
                        (s) => s.id === currentSpoolId
                      );

                      return (
                        <div key={slot.slotId} className="modal-multicolor-item">
                          <div className="modal-slot-info">
                            <span
                              className="spool-swatch"
                              style={{ backgroundColor: slot.color }}
                            />
                            <div className="modal-slot-text">
                              <span className="modal-slot-title">
                                Slot {slot.slotId} &middot; {slot.type}
                              </span>
                              <span className="modal-slot-grams font-mono">
                                {slotGrams} g to deduct
                              </span>
                            </div>
                          </div>
                          <select
                            className="field-select font-mono modal-slot-select"
                            value={currentSpoolId}
                            onChange={(e) =>
                              setMultiSpoolMap((prev) => ({
                                ...prev,
                                [slot.slotId]: e.target.value,
                              }))
                            }
                            required
                          >
                            <option value="">Select workshop spool...</option>
                            {spools.map((sp) => (
                              <option key={sp.id} value={sp.id}>
                                {sp.code} · {sp.brand} {sp.material}{' '}
                                {sp.color_name} (
                                {roundGrams(sp.remaining_weight_g)}g left)
                              </option>
                            ))}
                          </select>
                          {assignedSpool && (
                            <div className="modal-slot-remainder">
                              Left after:{' '}
                              {computeRemainingAfterDeduction(
                                assignedSpool,
                                plannedGramsBySpool.get(currentSpoolId) ||
                                  slotGrams
                              )}
                              g
                            </div>
                          )}
                        </div>
                      );
                    })}
                  </div>
                </div>
              ) : (
                <div className="field-group">
                  <label htmlFor="modal-spool-select" className="field-label">
                    Filament Spool to Deduct
                  </label>
                  <select
                    id="modal-spool-select"
                    className="field-select"
                    value={selectedSpoolId}
                    onChange={(e) => setSelectedSpoolId(e.target.value)}
                    required
                  >
                    {spools.map((sp) => (
                      <option key={sp.id} value={sp.id}>
                        {sp.code} · {sp.brand} {sp.material} {sp.color_name} (
                        {roundGrams(sp.remaining_weight_g)}g remaining)
                      </option>
                    ))}
                  </select>
                  {selectedSpool && (
                    <span className="field-hint">
                      Remaining after deduction:{' '}
                      <strong>
                        {computeRemainingAfterDeduction(
                          selectedSpool,
                          defaultTotalGrams
                        )}{' '}
                        g
                      </strong>
                    </span>
                  )}
                  <button
                    type="button"
                    className="btn-add-spool-row"
                    onClick={handleEnableMultiSpool}
                    disabled={spools.length < 2}
                  >
                    <Plus size={14} /> Add Another Spool (Multi-Color / Pack)
                  </button>
                </div>
              )}
            </>
          )}

          {/* Record Type Toggle */}
          <div className="field-group">
            <label className="field-label">Record Type</label>
            <div className="segmented-toggle-row">
              <button
                type="button"
                className={`segmented-btn ${
                  recordType === 'sale' ? 'is-active' : ''
                }`}
                onClick={() => setRecordType('sale')}
              >
                <DollarSign size={14} /> Confirmed Sale
              </button>
              <button
                type="button"
                className={`segmented-btn ${
                  recordType === 'print_only' ? 'is-active' : ''
                }`}
                onClick={() => setRecordType('print_only')}
              >
                <PackageMinus size={14} /> Internal / Prototype Print
              </button>
            </div>
          </div>

          {/* Confirmed Sale Details */}
          {recordType === 'sale' && (
            <div className="field-grid-2">
              <div className="field-group">
                <label htmlFor="modal-channel-select" className="field-label">
                  Sales Channel
                </label>
                <select
                  id="modal-channel-select"
                  className="field-select"
                  value={salesChannel}
                  onChange={(e) =>
                    setSalesChannel(e.target.value as SalesChannel)
                  }
                >
                  <option value="Vinted">Vinted</option>
                  <option value="Wallapop">Wallapop</option>
                  <option value="Etsy">Etsy</option>
                  <option value="Direct">Direct / Local Customer</option>
                  <option value="Other">Other Marketplace</option>
                </select>
              </div>

              <div className="field-group">
                <label htmlFor="modal-price-input" className="field-label">
                  Final Sold Price ({currencySymbol})
                </label>
                <div className="input-shell">
                  <span className="input-affix input-prefix">
                    {currencySymbol}
                  </span>
                  <input
                    id="modal-price-input"
                    type="number"
                    step="any"
                    min="0"
                    className="field-input has-prefix"
                    value={soldPrice}
                    onChange={(e) => setSoldPrice(e.target.value)}
                    required
                  />
                </div>
              </div>
            </div>
          )}

          {/* Calculated Profit Indicator */}
          <div className="modal-profit-card">
            <span>
              {recordType === 'sale'
                ? 'Estimated Net Profit:'
                : 'Operational Cost Incurred:'}
            </span>
            <strong
              className={
                calculatedProfit >= 0
                  ? 'text-profit font-mono'
                  : 'text-danger font-mono'
              }
            >
              {currencySymbol}
              {calculatedProfit.toFixed(2)}
            </strong>
          </div>

          {/* Notes */}
          <div className="field-group">
            <label htmlFor="modal-notes" className="field-label">
              Notes / Client Reference (Optional)
            </label>
            <input
              id="modal-notes"
              type="text"
              className="field-input"
              placeholder="e.g. Order #4829, shipped with bubble wrap"
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              maxLength={150}
            />
          </div>

          {/* Action Footer */}
          <div className="modal-footer">
            <button
              type="button"
              className="btn-secondary"
              onClick={onClose}
              disabled={isSubmitting}
            >
              Cancel
            </button>
            <button
              type="submit"
              className="btn-primary"
              disabled={!canSubmit}
            >
              <CheckCircle2 size={16} />
              {isSubmitting
                ? 'Recording...'
                : alreadyPrinted
                  ? 'Confirm Sale (From Stock)'
                  : 'Confirm & Deduct'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
