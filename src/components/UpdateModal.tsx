import { ArrowDownToLine, RefreshCw, ShieldCheck, X } from 'lucide-react';
import type { AvailableUpdateInfo } from '../services/updaterService';

interface UpdateModalProps {
  updateInfo: AvailableUpdateInfo | null;
  onUpdateNow: () => Promise<void>;
  onDismiss: () => void;
  downloadProgress: number | null;
  isUpdating: boolean;
  errorMessage: string | null;
}

export function UpdateModal({
  updateInfo,
  onUpdateNow,
  onDismiss,
  downloadProgress,
  isUpdating,
  errorMessage,
}: UpdateModalProps) {
  if (!updateInfo) return null;

  return (
    <div className="modal-backdrop" onClick={isUpdating ? undefined : onDismiss}>
      <div
        className="modal-card update-modal-card"
        onClick={(e) => e.stopPropagation()}
        role="dialog"
        aria-modal="true"
        aria-labelledby="update-modal-title"
      >
        <div className="modal-header">
          <div className="modal-header-title-wrap">
            <span className="modal-icon-badge update-badge">
              <ArrowDownToLine size={20} />
            </span>
            <div>
              <h3 id="update-modal-title" className="modal-title">
                Update Available (v{updateInfo.version})
              </h3>
              <p className="modal-subtitle">
                Current version: v{updateInfo.currentVersion}
              </p>
            </div>
          </div>
          {!isUpdating && (
            <button
              type="button"
              className="modal-close-btn"
              onClick={onDismiss}
              aria-label="Close update dialog"
            >
              <X size={18} />
            </button>
          )}
        </div>

        <div className="modal-body">
          {updateInfo.body && (
            <div className="update-notes-box">
              <span className="update-notes-label">Release Notes</span>
              <p className="update-notes-text">{updateInfo.body}</p>
            </div>
          )}

          <div className="update-safety-note">
            <ShieldCheck size={16} />
            <span>
              Your local database (<code>printops.db</code>) and backups are
              preserved untouched during the update.
            </span>
          </div>

          {isUpdating && (
            <div className="update-progress-wrap">
              <div className="update-progress-label">
                <span>Downloading &amp; installing update...</span>
                <span className="font-mono">
                  {downloadProgress !== null ? `${downloadProgress}%` : '...'}
                </span>
              </div>
              <div className="spool-progress-track">
                <div
                  className="spool-progress-bar update-progress-fill"
                  style={{
                    width: `${downloadProgress !== null ? downloadProgress : 35}%`,
                  }}
                />
              </div>
            </div>
          )}

          {errorMessage && (
            <p className="update-error-text">{errorMessage}</p>
          )}

          <div className="modal-footer">
            <button
              type="button"
              className="btn-secondary"
              onClick={onDismiss}
              disabled={isUpdating}
            >
              Later
            </button>
            <button
              type="button"
              className="btn-primary"
              onClick={onUpdateNow}
              disabled={isUpdating}
            >
              <RefreshCw size={15} className={isUpdating ? 'spin-animate' : ''} />
              {isUpdating ? 'Updating...' : 'Update Now'}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
