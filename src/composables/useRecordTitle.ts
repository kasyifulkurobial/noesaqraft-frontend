import { watch } from 'vue';
import { useRoute } from 'vue-router';
import { useWorkspaceStore } from '@/stores/workspace';

/**
 * Names the page after the record it shows, as Odoo does: once the record has loaded its number or name
 * ("SO/2026/005489", "Main warehouse") becomes the workspace tab title and with it the browser tab title.
 * Pass a getter that returns the title, or nothing while the record is still loading. The first title of a record
 * is kept, so typing in a name field does not rename the tab before the record is saved. A page whose getter only changes
 * when the record is loaded or saved passes `followSaved` so a rename shows in the tab right after Save.
 */
export function useRecordTitle(title: () => string | null | undefined, followSaved = false) {
  const route = useRoute();
  const workspace = useWorkspaceStore();
  const bare = (path: string) => path.split('?')[0];
  let loaded: { path: string; title: string } | null = null;

  watch(
    () => {
      const tab = workspace.tabs.find((t) => bare(t.path) === route.path);
      return [title()?.toString().trim(), tab?.title, route.path] as const;
    },
    ([text, current, path]) => {
      if (loaded && loaded.path !== path) loaded = null;
      if (!loaded && text) loaded = { path, title: text };
      else if (loaded && followSaved && text) loaded.title = text;
      if (loaded && loaded.title !== current) workspace.setTitleForPath(path, loaded.title);
    },
    { immediate: true },
  );
}
