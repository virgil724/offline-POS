export interface ScanFeedback {
  type: 'success' | 'error';
  message: string;
}

export const DEFAULT_SCAN_COOLDOWN_MS = 2000;

/**
 * Per-barcode cooldown for continuous scanning. The camera reports the same
 * barcode many times per second while it stays in frame, so the window slides
 * on every detection: a barcode only counts again after it has been out of
 * view for `cooldownMs`. Different barcodes are accepted back-to-back.
 */
export function canAcceptBarcodeScan(
  lastSeenMap: Map<string, number>,
  barcode: string,
  now: number,
  cooldownMs: number = DEFAULT_SCAN_COOLDOWN_MS
): boolean {
  const lastSeen = lastSeenMap.get(barcode);
  lastSeenMap.set(barcode, now);
  return lastSeen === undefined || now - lastSeen >= cooldownMs;
}
