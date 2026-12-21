import { computed, watchEffect } from 'vue';
import { useRoute } from 'vue-router';
import { APP_NAME } from '@/lib/brand';
import { useWorkspaceStore } from '@/stores/workspace';

/**
 * Keeps the browser tab title in step with the page, as Odoo does: a list or report shows its name ("Sales Order"),
 * a record shows its number or name ("SO/2026/005489"). Inside the shell the active workspace tab already carries
 * exactly that title (views update it when a record loads), so one watcher covers every page. The home page, the
 * login page and anything without a title show the product name alone.
 */
export function useDocumentTitle() {
  const route = useRoute();
  const workspace = useWorkspaceStore();

  const pageTitle = computed(() => {
    const inShell = route.meta?.layout !== 'auth' && route.meta?.layout !== 'focus' && route.name !== 'login';
    const metaTitle = (route.meta?.tab as { title?: string } | undefined)?.title;
    // While a reload restores the tab strip the active tab can still be another page: only trust it when it is this one
    const active = workspace.getActiveTab();
    const here = inShell
      ? active.path.split('?')[0] === route.path
        ? active
        : workspace.tabs.find((t) => t.path.split('?')[0] === route.path)
      : undefined;
    const title = here?.title ?? metaTitle;
    return !title || title === 'Home' ? APP_NAME : title;
  });

  watchEffect(() => {
    document.title = pageTitle.value;
  });
}
