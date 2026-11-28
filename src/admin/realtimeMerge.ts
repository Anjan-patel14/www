import type {
  FirestoreDailyStatRow,
  FirestoreToolStatRow,
} from './firebaseCms';

const TOOL_IDS = [
  'merge-pdf',
  'split-pdf',
  'compress-pdf',
  'jpg-to-pdf',
  'pdf-to-jpg',
  'text-to-pdf',
] as const;

export function buildDateBuckets(from: string, to: string): string[] {
  const result: string[] = [];
  if (!/^\d{4}-\d{2}-\d{2}$/.test(from) || !/^\d{4}-\d{2}-\d{2}$/.test(to) || from > to) {
    return result;
  }
  const cursor = new Date(`${from}T00:00:00.000Z`);
  const end = new Date(`${to}T00:00:00.000Z`);
  let safety = 0;
  while (cursor <= end && safety < 400) {
    result.push(cursor.toISOString().slice(0, 10));
    cursor.setUTCDate(cursor.getUTCDate() + 1);
    safety++;
  }
  return result;
}

export function mergeDailyViews(
  baseDaily: Array<{ date: string; views: number }>,
  fsDaily: FirestoreDailyStatRow[],
  from: string,
  to: string
): Array<{ date: string; views: number }> {
  if (fsDaily.length === 0) return baseDaily;
  const byDate = new Map<string, number>();
  for (const row of baseDaily) {
    byDate.set(row.date, (byDate.get(row.date) || 0) + row.views);
  }
  for (const row of fsDaily) {
    if (row.date >= from && row.date <= to) {
      byDate.set(row.date, (byDate.get(row.date) || 0) + row.views);
    }
  }
  const dates = buildDateBuckets(from, to);
  if (dates.length === 0) {
    return [...byDate.entries()]
      .sort(([a], [b]) => a.localeCompare(b))
      .map(([date, views]) => ({ date, views }));
  }
  return dates.map((date) => ({ date, views: byDate.get(date) || 0 }));
}

export function mergeViewsByPage(
  basePages: Array<{ page: string; views: number }>,
  fsDaily: FirestoreDailyStatRow[]
): Array<{ page: string; views: number }> {
  if (fsDaily.length === 0) return basePages;
  const map = new Map<string, number>();
  for (const row of basePages) {
    map.set(row.page, (map.get(row.page) || 0) + row.views);
  }
  for (const row of fsDaily) {
    if (row.page) {
      map.set(row.page, (map.get(row.page) || 0) + row.views);
    }
  }
  return [...map.entries()]
    .map(([page, views]) => ({ page, views }))
    .sort((a, b) => b.views - a.views);
}

export function mergeToolUsageTotals(
  baseTools: Array<{ tool: string; runs: number; filesCount: number; pagesCount: number }>,
  fsTools: FirestoreToolStatRow[]
): Array<{ tool: string; runs: number; filesCount: number; pagesCount: number }> {
  if (fsTools.length === 0) return baseTools;
  const map = new Map<string, { runs: number; filesCount: number; pagesCount: number }>();
  for (const id of TOOL_IDS) {
    map.set(id, { runs: 0, filesCount: 0, pagesCount: 0 });
  }
  for (const row of baseTools) {
    const cur = map.get(row.tool) || { runs: 0, filesCount: 0, pagesCount: 0 };
    cur.runs += row.runs;
    cur.filesCount += row.filesCount;
    cur.pagesCount += row.pagesCount;
    map.set(row.tool, cur);
  }
  for (const row of fsTools) {
    const cur = map.get(row.tool) || { runs: 0, filesCount: 0, pagesCount: 0 };
    cur.runs += row.runs;
    cur.filesCount += row.filesCount;
    cur.pagesCount += row.pagesCount;
    map.set(row.tool, cur);
  }
  return [...map.entries()]
    .map(([tool, stats]) => ({ tool, ...stats }))
    .sort((a, b) => b.runs - a.runs);
}

export function mergeDailyToolRuns(
  baseDaily: Array<{ date: string; runs: number; filesCount: number; pagesCount: number }>,
  fsTools: FirestoreToolStatRow[],
  from: string,
  to: string
): Array<{ date: string; runs: number; filesCount: number; pagesCount: number }> {
  if (fsTools.length === 0) return baseDaily;
  const byDate = new Map<string, { runs: number; filesCount: number; pagesCount: number }>();
  for (const row of baseDaily) {
    byDate.set(row.date, {
      runs: row.runs,
      filesCount: row.filesCount,
      pagesCount: row.pagesCount,
    });
  }
  for (const row of fsTools) {
    if (row.date >= from && row.date <= to) {
      const cur = byDate.get(row.date) || { runs: 0, filesCount: 0, pagesCount: 0 };
      cur.runs += row.runs;
      cur.filesCount += row.filesCount;
      cur.pagesCount += row.pagesCount;
      byDate.set(row.date, cur);
    }
  }
  const dates = buildDateBuckets(from, to);
  return dates.map((date) => ({
    date,
    ...(byDate.get(date) || { runs: 0, filesCount: 0, pagesCount: 0 }),
  }));
}
