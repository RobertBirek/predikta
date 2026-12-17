function getZonedParts(date: Date, timeZone: string) {
  const formatter = new Intl.DateTimeFormat("en-CA", {
    timeZone,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
    hour12: false,
  });

  const parts = Object.fromEntries(
    formatter
      .formatToParts(date)
      .filter((part) => part.type !== "literal")
      .map((part) => [part.type, Number(part.value)]),
  ) as Record<string, number>;

  return {
    year: parts.year,
    month: parts.month,
    day: parts.day,
    hour: parts.hour,
    minute: parts.minute,
    second: parts.second,
  };
}

function zonedDateTimeToUtc(
  timeZone: string,
  year: number,
  month: number,
  day: number,
  hour: number,
  minute: number,
): Date {
  const utcGuess = new Date(Date.UTC(year, month - 1, day, hour, minute, 0, 0));
  const zonedGuess = getZonedParts(utcGuess, timeZone);
  const guessAsUtc = Date.UTC(
    zonedGuess.year,
    zonedGuess.month - 1,
    zonedGuess.day,
    zonedGuess.hour,
    zonedGuess.minute,
    zonedGuess.second,
    0,
  );
  const desiredAsUtc = Date.UTC(year, month - 1, day, hour, minute, 0, 0);
  return new Date(utcGuess.getTime() - (guessAsUtc - desiredAsUtc));
}

function addDaysToZonedDate(year: number, month: number, day: number, days: number) {
  const base = new Date(Date.UTC(year, month - 1, day, 12, 0, 0, 0));
  base.setUTCDate(base.getUTCDate() + days);
  return {
    year: base.getUTCFullYear(),
    month: base.getUTCMonth() + 1,
    day: base.getUTCDate(),
  };
}

export function generateNumbers(count: number, min: number, max: number): number[] {
  if (count <= 0) return [];
  if (min > max) return [];
  if (count > max - min + 1) return [];

  const pool = Array.from({ length: max - min + 1 }, (_, i) => i + min);
  const result: number[] = [];

  for (let i = 0; i < count && pool.length > 0; i++) {
    const idx = Math.floor(Math.random() * pool.length);
    result.push(pool[idx]);
    pool.splice(idx, 1);
  }

  return result.sort((a, b) => a - b);
}

export function getNextDrawDate(
  schedules: { day_of_week: number; draw_time: string; end_time?: string | null; interval_minutes?: number | null }[],
  timeZone = "Europe/Warsaw",
): { date: Date; time: string } | null {
  if (!schedules.length) return null;
  const now = new Date();
  const zonedNow = getZonedParts(now, timeZone);
  const currentDow = new Intl.DateTimeFormat("en-US", { timeZone, weekday: "short" }).format(now);
  const dowMap: Record<string, number> = {
    Sun: 0,
    Mon: 1,
    Tue: 2,
    Wed: 3,
    Thu: 4,
    Fri: 5,
    Sat: 6,
  };
  const zonedDow = dowMap[currentDow] ?? now.getDay();

  const upcoming = schedules
    .map((s) => {
      const daysUntil = (s.day_of_week - zonedDow + 7) % 7;
      const targetDate = addDaysToZonedDate(zonedNow.year, zonedNow.month, zonedNow.day, daysUntil);

      const [startHour, startMinute] = s.draw_time.split(":").map(Number);
      let next = zonedDateTimeToUtc(
        timeZone,
        targetDate.year,
        targetDate.month,
        targetDate.day,
        startHour,
        startMinute,
      );

      if (s.interval_minutes && s.end_time) {
        const [endHour, endMinute] = s.end_time.split(":").map(Number);
        const startMinutes = startHour * 60 + startMinute;
        const endMinutes = endHour * 60 + endMinute;

        if (daysUntil === 0) {
          const nowMinutes = zonedNow.hour * 60 + zonedNow.minute;
          const nowSeconds = zonedNow.second;

          if (nowMinutes > endMinutes || (nowMinutes === endMinutes && nowSeconds >= 30)) {
            const nextWeek = addDaysToZonedDate(targetDate.year, targetDate.month, targetDate.day, 7);
            next = zonedDateTimeToUtc(timeZone, nextWeek.year, nextWeek.month, nextWeek.day, startHour, startMinute);
          } else if (nowMinutes < startMinutes || (nowMinutes === startMinutes && nowSeconds < 30)) {
            next = zonedDateTimeToUtc(
              timeZone,
              targetDate.year,
              targetDate.month,
              targetDate.day,
              startHour,
              startMinute,
            );
          } else {
            const elapsedMinutes = nowMinutes - startMinutes;
            const passedSlots = Math.floor(elapsedMinutes / s.interval_minutes);
            const slotMinutes = startMinutes + passedSlots * s.interval_minutes;

            if (slotMinutes === nowMinutes && nowSeconds < 30) {
              next = zonedDateTimeToUtc(
                timeZone,
                targetDate.year,
                targetDate.month,
                targetDate.day,
                Math.floor(slotMinutes / 60),
                slotMinutes % 60,
              );
              const zonedNext = getZonedParts(next, timeZone);
              return {
                date: next,
                time: `${String(zonedNext.hour).padStart(2, "0")}:${String(zonedNext.minute).padStart(2, "0")}`,
              };
            }

            const nextMinutes = startMinutes + (passedSlots + 1) * s.interval_minutes;

            if (nextMinutes > endMinutes) {
              const nextWeek = addDaysToZonedDate(targetDate.year, targetDate.month, targetDate.day, 7);
              next = zonedDateTimeToUtc(timeZone, nextWeek.year, nextWeek.month, nextWeek.day, startHour, startMinute);
            } else {
              next = zonedDateTimeToUtc(
                timeZone,
                targetDate.year,
                targetDate.month,
                targetDate.day,
                Math.floor(nextMinutes / 60),
                nextMinutes % 60,
              );
            }
          }
        }
      } else if (daysUntil === 0 && now > next) {
        const nextWeek = addDaysToZonedDate(targetDate.year, targetDate.month, targetDate.day, 7);
        next = zonedDateTimeToUtc(timeZone, nextWeek.year, nextWeek.month, nextWeek.day, startHour, startMinute);
      }

      const zonedNext = getZonedParts(next, timeZone);
      return {
        date: next,
        time: `${String(zonedNext.hour).padStart(2, "0")}:${String(zonedNext.minute).padStart(2, "0")}`,
      };
    })
    .sort((a, b) => a.date.getTime() - b.date.getTime());

  const nearest = upcoming[0];
  if (!nearest) return null;

  const diff = nearest.date.getTime() - now.getTime();
  if (diff < -300000) return null;
  return nearest;
}

export function formatScheduleLabel(schedule: {
  draw_time: string;
  end_time?: string | null;
  interval_minutes?: number | null;
}): string {
  const start = schedule.draw_time.slice(0, 5);
  if (!schedule.end_time || !schedule.interval_minutes) {
    return start;
  }

  return `${start} - ${schedule.end_time.slice(0, 5)} co ${schedule.interval_minutes} min`;
}

export function formatDrawDateTime(date: Date | null, timeZone = "Europe/Warsaw"): string {
  if (!date) return "—";
  return date.toLocaleString("pl-PL", { dateStyle: "medium", timeStyle: "short", timeZone });
}

export function ticketLimits(game: {
  key: string;
  main_numbers_count: number;
  main_numbers_count_min?: number | null;
}) {
  if (game.key === "keno" || game.key === "multi_multi") return { min: 1, max: 10 };
  return { min: game.main_numbers_count_min ?? game.main_numbers_count, max: game.main_numbers_count };
}

// Limit pracy jest stały. Każdy kolejny zestaw zaczyna się za poprzednim.
export function generateWheel(poolSize: number, pickSize: number, limit: number): number[][] {
  if (
    ![poolSize, pickSize, limit].every(Number.isSafeInteger) ||
    poolSize > 80 ||
    pickSize < 1 ||
    pickSize > poolSize ||
    limit < 1
  )
    return [];
  const tickets: number[][] = [];
  for (let i = 0; i < Math.min(5, limit); i++) {
    const start = (i * pickSize) % poolSize;
    if (i > 0 && start === 0) break;
    tickets.push(Array.from({ length: pickSize }, (_, j) => ((start + j) % poolSize) + 1).sort((a, b) => a - b));
  }
  return tickets;
}

export function generateStatisticalPick(
  frequencies: { number: number; count: number }[],
  count: number,
  mode: "hot" | "cold" | "balanced",
): number[] {
  const sorted = [...frequencies].sort((a, b) =>
    mode === "hot" ? b.count - a.count : mode === "cold" ? a.count - b.count : 0,
  );
  if (mode === "balanced") {
    const half = Math.ceil(count / 2);
    const hot = sorted.slice(0, half * 3);
    const cold = sorted.slice(-half * 3).reverse();
    const mixed = [...hot, ...cold].filter((_, i, a) => i < a.length);
    const pool = [...new Set(mixed.map((f) => f.number))];
    const result: number[] = [];
    while (result.length < count && pool.length > 0) {
      const idx = Math.floor(Math.random() * pool.length);
      result.push(pool[idx]);
      pool.splice(idx, 1);
    }
    return result.sort((a, b) => a - b);
  }
  const pool = sorted.slice(0, count * 4).map((f) => f.number);
  const result: number[] = [];
  while (result.length < count && pool.length > 0) {
    const idx = Math.floor(Math.random() * pool.length);
    result.push(pool[idx]);
    pool.splice(idx, 1);
  }
  return result.sort((a, b) => a - b);
}

export function generateAntiPopularPick(mainCount: number, rangeMin: number, rangeMax: number): number[] {
  const highNumbers = Array.from({ length: rangeMax - 31 }, (_, i) => i + 32).filter((n) => n >= 32 && n <= rangeMax);
  if (highNumbers.length < mainCount) {
    return generateNumbers(mainCount, rangeMin, rangeMax);
  }
  const shuffled = [...highNumbers].sort(() => Math.random() - 0.5);
  return shuffled.slice(0, mainCount).sort((a, b) => a - b);
}

export function generateBalancedPick(
  count: number,
  min: number,
  max: number,
  options?: { enforceParity?: boolean; avoidConsecutive?: boolean; preferMidRange?: boolean },
): number[] {
  const opts = { enforceParity: true, avoidConsecutive: true, preferMidRange: true, ...options };
  const maxAttempts = 100;

  for (let attempt = 0; attempt < maxAttempts; attempt++) {
    const pick = generateNumbers(count, min, max);

    // Check parity: should have roughly equal even/odd
    if (opts.enforceParity) {
      const even = pick.filter((n) => n % 2 === 0).length;
      const expected = count / 2;
      if (Math.abs(even - expected) > Math.max(1, Math.floor(count * 0.25))) continue;
    }

    // Check consecutive: no more than 2 in a row
    if (opts.avoidConsecutive) {
      let consecutive = 0;
      let hasLongRun = false;
      for (let i = 1; i < pick.length; i++) {
        if (pick[i] === pick[i - 1] + 1) {
          consecutive++;
          if (consecutive >= 2) {
            hasLongRun = true;
            break;
          }
        } else {
          consecutive = 0;
        }
      }
      if (hasLongRun) continue;
    }

    // Check sum: prefer sums in the middle 80% range
    if (opts.preferMidRange) {
      const sum = pick.reduce((a, b) => a + b, 0);
      const minSum = min * count;
      const maxSum = max * count;
      const midLow = minSum + (maxSum - minSum) * 0.15;
      const midHigh = minSum + (maxSum - minSum) * 0.85;
      if (sum < midLow || sum > midHigh) continue;
    }

    return pick;
  }

  // Fallback: return a random pick
  return generateNumbers(count, min, max);
}

export function csvCell(value: string): string {
  // Tytuł gry może zawierać separator, cudzysłów lub początek formuły arkusza.
  const text = /^\s*[=+@-]/.test(value) ? "'" + value : value;
  return /[;"\r\n]/.test(text) ? '"' + text.replace(/"/g, '""') + '"' : text;
}

export function exportToCSV(filename: string, headers: string[], rows: string[][]): void {
  const bom = "\uFEFF";
  const csv = bom + [headers, ...rows].map((row) => row.map(csvCell).join(";")).join("\n");
  const blob = new Blob([csv], { type: "text/csv;charset=utf-8" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  a.click();
  URL.revokeObjectURL(url);
}

export function parseCSV(text: string): { headers: string[]; rows: string[][]; invalidLines: number[] } {
  const trimmed = text.trim();
  if (!trimmed) return { headers: [], rows: [], invalidLines: [] };

  const lines = trimmed.split("\n");

  const invalidLines: number[] = [];
  const separator = lines[0].replace(/"(?:[^"]|"")*"/g, "").includes(";") ? ";" : ",";
  const parseLine = (line: string, index: number) => {
    const fields: string[] = [];
    let buffer = "",
      quoted = false;
    for (let i = 0; i < line.length; i++) {
      const ch = line[i];
      if (ch === '"' && quoted && line[i + 1] === '"') {
        buffer += ch;
        i++;
      } else if (ch === '"') quoted = !quoted;
      else if (ch === separator && !quoted) {
        fields.push(buffer.trim());
        buffer = "";
      } else buffer += ch;
    }
    if (quoted) invalidLines.push(index + 1);
    fields.push(buffer.trim());
    return fields;
  };
  const headers = parseLine(lines[0], 0);
  const rows: string[][] = [];
  for (let i = 1; i < lines.length; i++) {
    const row = parseLine(lines[i], i);
    if (invalidLines[invalidLines.length - 1] === i + 1) continue;
    if (row.length === headers.length) rows.push(row);
    else invalidLines.push(i + 1);
  }
  return { headers, rows, invalidLines };
}
