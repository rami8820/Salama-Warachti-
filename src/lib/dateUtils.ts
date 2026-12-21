// Helper for Algeria 48-hour accident declaration countdown excluding Fridays.
// Note: Exact statutory calculation rules should always be verified with the social security fund (CNAS).

const MS_PER_MINUTE = 60_000;
const MS_PER_HOUR = 3_600_000;

/**
 * Computes a deadline 48 non-Friday hours after `occurredAt`.
 * Friday is day index 5 (0 = Sunday ... 5 = Friday ... 6 = Saturday) in local time.
 */
export function computeDeclarationDeadline(occurredAt: string | Date): Date {
  const start = occurredAt instanceof Date ? new Date(occurredAt.getTime()) : new Date(occurredAt);
  if (Number.isNaN(start.getTime())) {
    return new Date(Date.now() + 48 * MS_PER_HOUR);
  }

  let remainingMinutes = 48 * 60;
  const cursor = new Date(start.getTime());

  while (remainingMinutes > 0) {
    if (cursor.getDay() === 5) {
      // Jump to Saturday 00:00:00.000 local time
      cursor.setDate(cursor.getDate() + 1);
      cursor.setHours(0, 0, 0, 0);
      continue;
    }

    // Calculate minutes until next midnight (local time)
    const nextMidnight = new Date(cursor.getTime());
    nextMidnight.setDate(nextMidnight.getDate() + 1);
    nextMidnight.setHours(0, 0, 0, 0);
    const minutesUntilMidnight = Math.max(1, Math.ceil((nextMidnight.getTime() - cursor.getTime()) / MS_PER_MINUTE));

    if (remainingMinutes <= minutesUntilMidnight) {
      cursor.setTime(cursor.getTime() + remainingMinutes * MS_PER_MINUTE);
      remainingMinutes = 0;
    } else {
      remainingMinutes -= minutesUntilMidnight;
      cursor.setTime(nextMidnight.getTime());
    }
  }

  return cursor;
}

/**
 * Calculates remaining non-Friday milliseconds between `now` and `deadline`.
 * If `now` is past `deadline`, returns a negative value representing overdue non-Friday ms.
 */
export function getNonFridayMsBetween(from: Date, to: Date): number {
  if (from.getTime() === to.getTime()) return 0;
  const sign = to.getTime() >= from.getTime() ? 1 : -1;
  let start = new Date(Math.min(from.getTime(), to.getTime()));
  const end = new Date(Math.max(from.getTime(), to.getTime()));

  let totalMs = 0;
  const cursor = new Date(start.getTime());

  while (cursor.getTime() < end.getTime()) {
    const nextMidnight = new Date(cursor.getTime());
    nextMidnight.setDate(nextMidnight.getDate() + 1);
    nextMidnight.setHours(0, 0, 0, 0);
    const sliceEnd = nextMidnight.getTime() < end.getTime() ? nextMidnight : end;

    if (cursor.getDay() !== 5) {
      totalMs += sliceEnd.getTime() - cursor.getTime();
    }
    cursor.setTime(sliceEnd.getTime());
  }

  return sign * totalMs;
}

export interface CountdownStatus {
  deadline: Date;
  remainingMs: number;
  overdue: boolean;
  hours: number;
  minutes: number;
  isUrgent: boolean; // <= 12 hours left or overdue
}

export function getDeclarationCountdown(occurredAt: string | Date, now: Date = new Date()): CountdownStatus {
  const deadline = computeDeclarationDeadline(occurredAt);
  const remainingMs = getNonFridayMsBetween(now, deadline);
  const overdue = remainingMs < 0;
  const absMinutes = Math.floor(Math.abs(remainingMs) / MS_PER_MINUTE);
  const hours = Math.floor(absMinutes / 60);
  const minutes = absMinutes % 60;
  const isUrgent = overdue || remainingMs <= 12 * MS_PER_HOUR;

  return {
    deadline,
    remainingMs,
    overdue,
    hours,
    minutes,
    isUrgent,
  };
}

/** Returns local datetime string formatted for `<input type="datetime-local">`: `YYYY-MM-DDTHH:mm` */
export function toLocalDateTimeInput(date: Date = new Date()): string {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const d = String(date.getDate()).padStart(2, '0');
  const hh = String(date.getHours()).padStart(2, '0');
  const mm = String(date.getMinutes()).padStart(2, '0');
  return `${y}-${m}-${d}T${hh}:${mm}`;
}
