import type { Update } from '@tauri-apps/plugin-updater';
import { performSilentRotatingBackup } from './backupService';

export interface AvailableUpdateInfo {
  currentVersion: string;
  version: string;
  date?: string;
  body?: string;
  update: Update;
}

function isTauriRuntime(): boolean {
  return (
    typeof window !== 'undefined' &&
    ('__TAURI_INTERNALS__' in window || '__TAURI__' in window)
  );
}

/**
 * Checks GitHub Releases (latest.json) for a newer signed Tauri release.
 * Silently returns null in web browsers, offline environments, or before
 * signing keys / releases are published.
 */
export async function checkForAppUpdate(): Promise<AvailableUpdateInfo | null> {
  if (!isTauriRuntime()) return null;

  try {
    const updaterMod = await import('@tauri-apps/plugin-updater');
    const update = await updaterMod.check();
    if (!update) return null;

    return {
      currentVersion: update.currentVersion,
      version: update.version,
      date: update.date,
      body: update.body,
      update,
    };
  } catch {
    // Offline, no published release, or signing key not configured yet — stay silent.
    return null;
  }
}

/**
 * Backs up user data before downloading & installing the update, then relaunches.
 * The NSIS/MSI updater only replaces the app binary and never touches printops.db
 * in %APPDATA% or Documents/PrintOps3D_Backups/.
 */
export async function downloadAndInstallAppUpdate(
  update: Update,
  onProgress?: (percent: number | null) => void
): Promise<void> {
  // Extra safety backup before updating
  try {
    await performSilentRotatingBackup(true);
  } catch {
    // Do not block update if backup rotation hits an issue
  }

  let totalBytes = 0;
  let downloadedBytes = 0;

  await update.downloadAndInstall((event) => {
    if (event.event === 'Started') {
      totalBytes = event.data.contentLength ?? 0;
      downloadedBytes = 0;
      onProgress?.(totalBytes > 0 ? 0 : null);
    } else if (event.event === 'Progress') {
      downloadedBytes += event.data.chunkLength;
      if (totalBytes > 0) {
        onProgress?.(Math.min(100, Math.round((downloadedBytes / totalBytes) * 100)));
      } else {
        onProgress?.(null);
      }
    } else if (event.event === 'Finished') {
      onProgress?.(100);
    }
  });

  // Relaunch cleanly (Windows NSIS installer also auto-restarts)
  try {
    const processMod = await import('@tauri-apps/plugin-process');
    await processMod.relaunch();
  } catch {
    // Ignore if platform installer already took over restart
  }
}
