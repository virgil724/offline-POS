export type DateRangePreset =
  | 'today'
  | 'yesterday'
  | 'last7'
  | 'last30'
  | 'all'
  | 'custom';

export interface ResolvedDateRange {
  startDate?: string;
  endDate?: string;
  filenameSuffix: string;
}

function pad2(n: number): string {
  return String(n).padStart(2, '0');
}

/**
 * Format a Date object as local YYYY-MM-DD (for <input type="date">).
 */
export function formatLocalDateInput(date: Date): string {
  return `${date.getFullYear()}-${pad2(date.getMonth() + 1)}-${pad2(date.getDate())}`;
}

/**
 * Format a Date object as local YYYYMMDD (for CSV filenames).
 */
export function formatLocalDateCompact(date: Date): string {
  return `${date.getFullYear()}${pad2(date.getMonth() + 1)}${pad2(date.getDate())}`;
}

/**
 * Parse a local YYYY-MM-DD string into a Date at local 00:00:00.000.
 */
function parseLocalDateParts(dateStr: string): [number, number, number] | null {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(dateStr.trim());
  if (!match) return null;
  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  if (month < 1 || month > 12 || day < 1 || day > 31) return null;
  return [year, month, day];
}

export function getLocalDayStartIso(date: Date): string {
  const start = new Date(date.getFullYear(), date.getMonth(), date.getDate(), 0, 0, 0, 0);
  return start.toISOString();
}

export function getLocalDayEndIso(date: Date): string {
  const end = new Date(date.getFullYear(), date.getMonth(), date.getDate(), 23, 59, 59, 999);
  return end.toISOString();
}

export function parseLocalDayStartIso(dateStr: string): string | undefined {
  const parts = parseLocalDateParts(dateStr);
  if (!parts) return undefined;
  const [y, m, d] = parts;
  return new Date(y, m - 1, d, 0, 0, 0, 0).toISOString();
}

export function parseLocalDayEndIso(dateStr: string): string | undefined {
  const parts = parseLocalDateParts(dateStr);
  if (!parts) return undefined;
  const [y, m, d] = parts;
  return new Date(y, m - 1, d, 23, 59, 59, 999).toISOString();
}

/**
 * Resolve a preset or custom local date range into UTC ISO boundary strings
 * and a range-aware CSV filename suffix.
 */
export function getPresetDateRange(
  preset: DateRangePreset,
  customStartDate?: string,
  customEndDate?: string,
  now: Date = new Date()
): ResolvedDateRange {
  const today = new Date(now.getFullYear(), now.getMonth(), now.getDate());

  switch (preset) {
    case 'today': {
      return {
        startDate: getLocalDayStartIso(today),
        endDate: getLocalDayEndIso(today),
        filenameSuffix: formatLocalDateCompact(today),
      };
    }

    case 'yesterday': {
      const yesterday = new Date(today.getFullYear(), today.getMonth(), today.getDate() - 1);
      return {
        startDate: getLocalDayStartIso(yesterday),
        endDate: getLocalDayEndIso(yesterday),
        filenameSuffix: formatLocalDateCompact(yesterday),
      };
    }

    case 'last7': {
      const startDay = new Date(today.getFullYear(), today.getMonth(), today.getDate() - 6);
      return {
        startDate: getLocalDayStartIso(startDay),
        endDate: getLocalDayEndIso(today),
        filenameSuffix: `${formatLocalDateCompact(startDay)}-${formatLocalDateCompact(today)}`,
      };
    }

    case 'last30': {
      const startDay = new Date(today.getFullYear(), today.getMonth(), today.getDate() - 29);
      return {
        startDate: getLocalDayStartIso(startDay),
        endDate: getLocalDayEndIso(today),
        filenameSuffix: `${formatLocalDateCompact(startDay)}-${formatLocalDateCompact(today)}`,
      };
    }

    case 'all': {
      return {
        startDate: undefined,
        endDate: undefined,
        filenameSuffix: '全部',
      };
    }

    case 'custom': {
      const startIso = customStartDate ? parseLocalDayStartIso(customStartDate) : undefined;
      const endIso = customEndDate ? parseLocalDayEndIso(customEndDate) : undefined;
      const compactStart = customStartDate ? customStartDate.replace(/-/g, '') : '';
      const compactEnd = customEndDate ? customEndDate.replace(/-/g, '') : '';

      let filenameSuffix = '全部';
      if (compactStart && compactEnd) {
        filenameSuffix = compactStart === compactEnd ? compactStart : `${compactStart}-${compactEnd}`;
      } else if (compactStart) {
        filenameSuffix = `${compactStart}起`;
      } else if (compactEnd) {
        filenameSuffix = `截至${compactEnd}`;
      }

      return {
        startDate: startIso,
        endDate: endIso,
        filenameSuffix,
      };
    }
  }
}
