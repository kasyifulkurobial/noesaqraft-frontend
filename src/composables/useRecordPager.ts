import { computed } from 'vue';
import { useRoute, useRouter } from 'vue-router';
import { useWorkspaceStore } from '@/stores/workspace';

interface PagerRecord {
  id: string;
  title?: string;
}

/**
 * Odoo's record pager ("1 / 11"): lists remember what they show, a record page steps through the latest list that
 * holds it.
 * shortcut: only the loaded page of a server-paged list; fetch the neighbouring page when users need to cross it.
 */
const KEY = 'nusa_erp_record_pager';
const MAX_LISTS = 20;

function read(): PagerRecord[][] {
  try {
    return JSON.parse(sessionStorage.getItem(KEY) ?? '[]');
  } catch {
    return [];
  }
}

export function rememberList(rows: readonly any[]) {
  const list: PagerRecord[] = rows.flatMap((r) => (r?.id ? [{ id: String(r.id), title: r.documentNumber ?? r.paymentNumber ?? r.name ?? r.code ?? undefined }] : []));
  if (!list.length) return;
  const ids = (l: PagerRecord[]) => l.map((r) => r.id).join();
  try {
    sessionStorage.setItem(KEY, JSON.stringify([list, ...read().filter((l) => ids(l) !== ids(list))].slice(0, MAX_LISTS)));
  } catch {
    // storage unavailable: no pager
  }
}

/** The pager of the current record page, only inside the apps in `apps` */
export function useRecordPager(apps: string[]) {
  const route = useRoute();
  const router = useRouter();
  const workspace = useWorkspaceStore();

  const pager = computed(() => {
    const id = route.params.id as string | undefined;
    // Editing a document has no pager: moving on would drop what was typed
    if (!id || route.path.endsWith('/edit') && /\/(invoices|orders)\//.test(route.path)) return null;
    if (!apps.includes(workspace.getActiveTab().appId)) return null;
    const list = read().find((l) => l.some((r) => r.id === id));
    if (!list) return null;
    return { list, index: list.findIndex((r) => r.id === id), id };
  });

  async function step(delta: number) {
    const p = pager.value;
    if (!p) return;
    const next = p.list[(p.index + delta + p.list.length) % p.list.length]!;
    const path = route.fullPath.replace(p.id, next.id);
    // The tab shows the next record in place: no extra breadcrumb step
    const tab = workspace.getActiveTab();
    const before = { path: tab.path, title: tab.title };
    tab.path = path;
    tab.title = next.title ?? tab.title;
    const failure = await router.push(path);
    if (failure) Object.assign(tab, before);
  }

  return { pager, step };
}
