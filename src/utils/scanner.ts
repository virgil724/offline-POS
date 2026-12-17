export interface ScanFeedback {
  type: 'success' | 'error';
  message: string;
}

export const DEFAULT_SCAN_COOLDOWN_MS = 2000;

/**
 * Enforces a per-barcode cooldown window so the same barcode does not
 * double-add during continuous scanning while allowing rapid scans of
 * different items.
 */
export function canAcceptBarcodeScan(
  lastScannedMap: Map<string, number>,
  barcode: string,
  now: number,
  cooldownMs: number = DEFAULT_SCAN_COOLDOWN_MS
): boolean {
  const lastTime = lastScannedMap.get(barcode);
  if (lastTime !== undefined && now - lastTime < cooldownMs) {
    return false;
  }
  lastScannedMap.set(barcode, now);
  return true;
}
