import { ref } from 'vue';

export interface BulkActionResult {
  summary: string;
  failures: string[];
  ok: boolean;
}

export interface CsvColumn<T> {
  label: string;
  value: (row: T) => string | number | boolean | null | undefined;
}

function escapeCsvCell(val: string): string {
  const safe = /^[=+\-@\t\r]/.test(val) ? `'${val}` : val;
  if (/[",\n\r]/.test(safe)) {
    return `"${safe.replace(/"/g, '""')}"`;
  }
  return safe;
}

export function exportRowsToCsv<T>(filename: string, columns: Array<CsvColumn<T>>, rows: T[]) {
  if (!rows.length) return;
  const header = columns.map((c) => escapeCsvCell(c.label)).join(',');
  const lines = rows.map((row) =>
    columns.map((c) => escapeCsvCell(String(c.value(row) ?? ''))).join(','),
  );
  const csv = [header, ...lines].join('\r\n');
  const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename.endsWith('.csv') ? filename : `${filename}.csv`;
  document.body.appendChild(a);
  a.click();
  a.remove();
  URL.revokeObjectURL(url);
}

export function useListBulkActions() {
  const busy = ref(false);
  const result = ref<BulkActionResult | null>(null);
  const deleteDialogOpen = ref(false);

  async function run<T extends { id: string }>(
    items: T[],
    verb: string,
    labelOf: (item: T) => string,
    request: (item: T) => Promise<unknown>,
  ) {
    if (busy.value || items.length === 0) return 0;
    busy.value = true;
    result.value = null;
    const failures: string[] = [];
    for (const item of items) {
      try {
        await request(item);
      } catch (err) {
        failures.push(`${labelOf(item)}: ${(err as { message?: string })?.message || 'Request failed.'}`);
      }
    }
    const done = items.length - failures.length;
    result.value = {
      summary: `${verb} ${done} of ${items.length} record${items.length === 1 ? '' : 's'}.`,
      failures,
      ok: failures.length === 0,
    };
    busy.value = false;
    return done;
  }

  return {
    busy,
    result,
    deleteDialogOpen,
    run,
    dismiss: () => (result.value = null),
  };
}
