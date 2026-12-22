import { computed, ref, watch, type Ref } from 'vue';
import type { RecordAction } from '@/components/common/RecordHeader.vue';
import { useWorkspaceStore } from '@/stores/workspace';
import { useLeaveGuard } from './useLeaveGuard';
import { useRouteTab } from './useRouteTab';
import { useTabBack } from './useTabNavigation';

interface RecordFormOptions {
  /** The list this record belongs to: where the page leaves to when it was not opened from it */
  listPath: string;
  recordPath: (id: string) => string;
  canManage: Ref<boolean>;
  isEdit: Ref<boolean>;
  save: () => void;
  /** Records that can only be archived hide the Delete action */
  canDelete?: Ref<boolean>;
}

const messageOf = (err: unknown, fallback: string) => (err instanceof Error && err.message ? err.message : fallback);

/**
 * Shared behaviour of the configuration record pages (one page for create and edit): read-only first with an Edit button,
 * unsaved-changes guard, Save / Discard / Delete actions for `RecordHeader`, server errors kept visible on the page,
 * leaving the way the page was entered. An existing record opens read-only; a new record starts in edit mode.
 * The view binds `readonly` to its form (`<v-form :readonly="readonly">`) so every field follows the mode.
 * Dirty state compares the form with the last loaded or saved copy, so loading a record does not mark it as changed.
 */
export function useRecordForm<T extends object>(form: Ref<T>, options: RecordFormOptions) {
  const workspace = useWorkspaceStore();
  const tabBack = useTabBack();
  const openRoute = useRouteTab();

  let baseline = JSON.stringify(form.value);
  const isDirty = ref(false);
  const discardOpen = ref(false);
  const deleteOpen = ref(false);
  const editing = ref(!options.isEdit.value);
  const readonly = computed(() => !editing.value);
  const saving = ref(false);
  const deleting = ref(false);
  const error = ref<string | null>(null);
  const notice = ref('');
  const leaveGuard = useLeaveGuard(isDirty, discardOpen);

  watch(
    () => JSON.stringify(form.value),
    (now) => {
      isDirty.value = now !== baseline;
    },
  );

  function markClean() {
    baseline = JSON.stringify(form.value);
    isDirty.value = false;
  }

  function startEdit() {
    if (options.canManage.value) editing.value = true;
  }

  /** Leaves edit mode and puts the last loaded or saved values back */
  function stopEditing() {
    form.value = JSON.parse(baseline) as T;
    isDirty.value = false;
    editing.value = false;
  }

  function back() {
    tabBack(() => {
      const own = workspace.getActiveTab();
      void openRoute(options.listPath, undefined, { root: true });
      workspace.closeTab(own.id);
    });
  }

  function leaveEditing() {
    if (options.isEdit.value) stopEditing();
    else back();
  }

  function discard() {
    if (isDirty.value) discardOpen.value = true;
    else leaveEditing();
  }

  function confirmDiscard() {
    discardOpen.value = false;
    if (leaveGuard.leave()) return;
    isDirty.value = false;
    leaveEditing();
  }

  /** Runs the create/update call. A new record continues on its own page, an existing one stays; both show a notice. */
  async function commit(action: () => Promise<{ id: string; title: string }>) {
    saving.value = true;
    error.value = null;
    try {
      const wasNew = !options.isEdit.value;
      const saved = await action();
      markClean();
      editing.value = false;
      if (wasNew) await openRoute(options.recordPath(saved.id), saved.title);
      notice.value = 'Saved';
    } catch (err) {
      error.value = messageOf(err, 'The record could not be saved');
    } finally {
      saving.value = false;
    }
  }

  async function erase(action: () => Promise<unknown>) {
    deleting.value = true;
    error.value = null;
    try {
      await action();
      markClean();
      deleteOpen.value = false;
      back();
    } catch (err) {
      deleteOpen.value = false;
      error.value = messageOf(err, 'The record could not be deleted');
    } finally {
      deleting.value = false;
    }
  }

  const actions = computed<RecordAction[]>(() => {
    if (!options.canManage.value) return [];
    if (!editing.value) {
      return [
        { id: 'edit', label: 'Edit', icon: 'mdi-pencil-outline', primary: true, onClick: startEdit },
        ...(options.canDelete?.value === false
          ? []
          : [{ id: 'delete', label: 'Delete', icon: 'mdi-delete-outline', danger: true, onClick: () => (deleteOpen.value = true) }]),
      ];
    }
    return [
      { id: 'save', label: 'Save', icon: 'mdi-content-save-outline', primary: true, loading: saving.value, onClick: options.save },
      { id: 'discard', label: 'Discard', icon: 'mdi-close', disabled: saving.value, onClick: discard },
    ];
  });

  return { editing, readonly, startEdit, isDirty, discardOpen, deleteOpen, saving, deleting, error, notice, actions, markClean, commit, erase, confirmDiscard, back };
}
