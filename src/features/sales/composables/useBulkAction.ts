import { ref } from 'vue';

export interface BulkResult {
  /** "Deleted 3 of 4 quotations." */
  summary: string;
  /** One line per document the server refused: "SO/2026/000123: reason" */
  failures: string[];
  ok: boolean;
}

/**
 * Runs one request per selected document, one after the other, and reports how many went through and why the others
 * did not, so a mass action never hides a refusal.
 */
export function useBulkAction() {
  const busy = ref(false);
  const result = ref<BulkResult | null>(null);

  async function run(items: Array<{ id: string; documentNumber: string }>, verb: string, request: (id: string) => Promise<unknown>) {
    if (busy.value || items.length === 0) return 0;
    busy.value = true;
    result.value = null;
    const failures: string[] = [];
    for (const item of items) {
      try {
        await request(item.id);
      } catch (err) {
        failures.push(`${item.documentNumber}: ${(err as { message?: string })?.message || 'The request failed.'}`);
      }
    }
    const done = items.length - failures.length;
    result.value = {
      summary: `${verb} ${done} of ${items.length} document${items.length === 1 ? '' : 's'}.`,
      failures,
      ok: failures.length === 0,
    };
    busy.value = false;
    return done;
  }

  return { busy, result, run, dismiss: () => (result.value = null) };
}
