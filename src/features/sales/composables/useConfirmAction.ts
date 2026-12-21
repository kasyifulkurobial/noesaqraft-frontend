import { ref } from 'vue';

/**
 * State of a confirmation dialog that runs an action: the dialog shows loading while the request runs (a second click
 * does nothing) and closes when it ends. A refusal leaves its server message in `error` for the page to show, so the
 * message is never hidden behind a dialog.
 */
export function useConfirmAction() {
  const open = ref(false);
  const title = ref('');
  const message = ref('');
  const busy = ref(false);
  const error = ref<string | null>(null);
  let action: () => Promise<void> = () => Promise.resolve();

  function ask(dialogTitle: string, dialogMessage: string, run: () => Promise<void>) {
    title.value = dialogTitle;
    message.value = dialogMessage;
    error.value = null;
    action = run;
    open.value = true;
  }

  async function confirm() {
    if (busy.value) return;
    busy.value = true;
    error.value = null;
    try {
      await action();
    } catch (err) {
      error.value = (err as { message?: string })?.message || 'The action could not be completed.';
    } finally {
      open.value = false;
      busy.value = false;
    }
  }

  const clearError = () => (error.value = null);

  return { open, title, message, busy, error, ask, confirm, clearError };
}
