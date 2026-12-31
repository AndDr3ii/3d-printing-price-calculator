import { AlertTriangle, CheckCircle2, FlaskConical, User, X } from 'lucide-react';
import { useState } from 'react';
import { CURRENCIES } from '../constants/defaults';
import type {
  CurrencyCode,
  FilamentSpool,
  JobHistoryRecord,
  MulticolorDeductionRecord,
  QuickLogType,
} from '../types/calculator';
import { buildQuickLogRecord } from '../utils/quickLog';

interface QuickLogModalProps {
  isOpen: boolean;
  onClose: () => void;
  spools: FilamentSpool[];
  currency: CurrencyCode;
  onConfirm: (
    record: JobHistoryRecord,
    deductions: MulticolorDeductionRecord[]
  ) => Promise<void>;
}

const QUICK_LOG_TYPES: Array<{
  value: QuickLogType;
  label: string;
  icon: typeof FlaskConical;
}> = [
  { value: 'Calibration Test', label: 'Calibration Test', icon: FlaskConical },
  { value: 'Failed Print', label: 'Failed Print', icon: AlertTriangle },
  { value: 'Internal / Personal', label: 'Internal / Personal', icon: User },
];

export function QuickLogModal({
  isOpen,
  onClose,
  spools,
  currency,
  onConfirm,
}: QuickLogModalProps) {
  const currencySymbol = CURRENCIES[currency]?.symbol || '€';

  const [selectedSpoolId, setSelectedSpoolId] = useState<string>(
    spools.length > 0 ? spools[0].id : ''
  );
  const [gramsUsed, setGramsUsed] = useState<string>('');
  const [logType, setLogType] = useState<QuickLogType>('Calibration Test');
  const [label, setLabel] = useState<string>('');
  const [printHours, setPrintHours] = useState<string>('');
  const [printMinutes, setPrintMinutes] = useState<string>('');
  const [isSubmitting, setIsSubmitting] = useState(false);

  if (!isOpen) return null;

  const selectedSpool = spools.find((s) => s.id === selectedSpoolId);
  const numericGrams = parseFloat(gramsUsed) || 0;
  const exactGrams = Math.max(0, Math.round(numericGrams * 10) / 10);
  const unitCostPerGram = selectedSpool
    ? (selectedSpool.spool_price || 0) / (selectedSpool.initial_weight_g || 1000)
    : 0;
  const estimatedMaterialCost = Math.round(exactGrams * unitCostPerGram * 100) / 100;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedSpool || exactGrams <= 0) return;

    setIsSubmitting(true);
    try {
      const { record, deductions } = buildQuickLogRecord({
        spool: selectedSpool,
        gramsUsed: exactGrams,
        type: logType,
        label,
        printHours: parseFloat(printHours) || 0,
        printMinutes: parseFloat(printMinutes) || 0,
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
        aria-labelledby="quick-log-modal-title"
      >
        <div className="modal-header">
          <div className="modal-header-title-wrap">
            <span className="modal-icon-badge">
              <FlaskConical size={20} />
            </span>
            <div>
              <h3 id="quick-log-modal-title" className="modal-title">
                Quick Log (Test / Fail / Internal)
              </h3>
              <p className="modal-subtitle">
                Deduct exact filament grams at {currencySymbol}0.00 revenue — no failure buffer or markup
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
          {/* Live Summary Banner */}
          <div className="modal-summary-banner">
            <div className="modal-banner-col">
              <span className="modal-banner-label">Exact Deduction</span>
              <strong className="modal-banner-val font-mono text-warning">
                -{exactGrams} g
              </strong>
            </div>
            <div className="modal-banner-col">
              <span className="modal-banner-label">Material Cost</span>
              <strong className="modal-banner-val font-mono">
                {currencySymbol}
                {estimatedMaterialCost.toFixed(2)}
              </strong>
            </div>
            <div className="modal-banner-col">
              <span className="modal-banner-label">Revenue</span>
              <strong className="modal-banner-val font-mono text-muted">
                {currencySymbol}0.00
              </strong>
            </div>
          </div>

          {/* Type Selector (Apple Segmented Control) */}
          <div className="field-group">
            <label className="field-label">Record Type</label>
            <div className="segmented-toggle-row segmented-toggle-row-3">
              {QUICK_LOG_TYPES.map((opt) => {
                const Icon = opt.icon;
                return (
                  <button
                    key={opt.value}
                    type="button"
                    className={`segmented-btn ${logType === opt.value ? 'is-active' : ''}`}
                    onClick={() => setLogType(opt.value)}
                  >
                    <Icon size={14} /> {opt.label}
                  </button>
                );
              })}
            </div>
          </div>

          {/* Spool & Grams Used */}
          <div className="field-grid-2 quick-log-spool-row">
            <div className="field-group">
              <label htmlFor="quick-log-spool" className="field-label">
                Filament Spool
              </label>
              <select
                id="quick-log-spool"
                className="field-select quick-log-spool-select"
                value={selectedSpoolId}
                onChange={(e) => setSelectedSpoolId(e.target.value)}
                required
              >
                <option value="">— Select Spool —</option>
                {spools.map((sp) => (
                  <option key={sp.id} value={sp.id}>
                    {sp.code} · {sp.brand} {sp.material} {sp.color_name} (
                    {Math.round(sp.remaining_weight_g)}g left)
                  </option>
                ))}
              </select>
            </div>

            <div className="field-group">
              <label htmlFor="quick-log-grams" className="field-label">
                Grams Used (Exact)
              </label>
              <input
                id="quick-log-grams"
                type="number"
                step="any"
                min="0.1"
                className="field-input font-mono"
                placeholder="e.g. 12.5"
                value={gramsUsed}
                onChange={(e) => setGramsUsed(e.target.value)}
                required
              />
            </div>
          </div>

          {/* Optional Label / Notes */}
          <div className="field-group">
            <label htmlFor="quick-log-label" className="field-label">
              Label / Notes (Optional)
            </label>
            <input
              id="quick-log-label"
              type="text"
              className="field-input"
              placeholder="e.g. Flow Rate Calibration, First Layer Fail"
              value={label}
              onChange={(e) => setLabel(e.target.value)}
            />
          </div>

          {/* Optional Print Time */}
          <div className="field-grid-2">
            <div className="field-group">
              <label htmlFor="quick-log-hours" className="field-label">
                Print Hours (Optional)
              </label>
              <input
                id="quick-log-hours"
                type="number"
                step="any"
                min="0"
                className="field-input font-mono"
                placeholder="0"
                value={printHours}
                onChange={(e) => setPrintHours(e.target.value)}
              />
            </div>
            <div className="field-group">
              <label htmlFor="quick-log-minutes" className="field-label">
                Print Minutes (Optional)
              </label>
              <input
                id="quick-log-minutes"
                type="number"
                step="any"
                min="0"
                className="field-input font-mono"
                placeholder="0"
                value={printMinutes}
                onChange={(e) => setPrintMinutes(e.target.value)}
              />
            </div>
          </div>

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
              disabled={isSubmitting || !selectedSpool || exactGrams <= 0}
            >
              <CheckCircle2 size={16} />
              {isSubmitting ? 'Logging...' : 'Deduct Exact Grams'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
