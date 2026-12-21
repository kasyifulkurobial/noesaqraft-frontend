import { useRouter } from 'vue-router';
import { useWorkspaceStore, type OpenTabOptions } from '@/stores/workspace';

interface RouteTabMeta {
  viewId: string;
  title: string;
  icon: string;
}

/**
 * Opens a route inside the active workspace tab (a record from a list, "New …"), taking the tab's view id, icon and default
 * title from the route's `meta.tab`, so the caller only names the path. The tab keeps its app, and the page it leaves
 * becomes a breadcrumb. `{ root: true }` opens (or focuses) a tab of its own instead.
 */
export function useRouteTab() {
  const router = useRouter();
  const workspace = useWorkspaceStore();

  return function openRoute(path: string, title?: string, options: OpenTabOptions = {}) {
    const resolved = router.resolve(path);
    const tab = resolved.meta.tab as RouteTabMeta | undefined;
    workspace.openTab(
      {
        moduleId: workspace.getActiveTab().appId,
        viewId: tab?.viewId ?? resolved.path,
        recordId: resolved.params.id as string | undefined,
        title: title ?? tab?.title ?? 'Page',
        icon: tab?.icon,
        path,
        closable: true,
      },
      options,
    );
    return router.push(path);
  };
}
