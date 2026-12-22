<script setup lang="ts">
import ConfirmDialog from './ConfirmDialog.vue';

/**
 * The confirmations and the "Saved" notice every configuration record page shows (see composables/useRecordForm.ts).
 * Records that cannot be deleted leave out `deleteMessage`, and with it the delete confirmation.
 */
defineProps<{
  discardOpen: boolean;
  deleteOpen?: boolean;
  deleting?: boolean;
  notice: string;
  deleteMessage?: string;
}>();

const emit = defineEmits<{
  'update:discardOpen': [value: boolean];
  'update:deleteOpen': [value: boolean];
  'update:notice': [value: string];
  'confirm-discard': [];
  'confirm-delete': [];
}>();
</script>

<template>
  <ConfirmDialog
    :model-value="discardOpen"
    title="Discard changes?"
    message="You have unsaved changes. If you leave now they will be lost."
    confirm-text="Discard changes"
    color="warning"
    @update:model-value="emit('update:discardOpen', $event)"
    @confirm="emit('confirm-discard')"
  />
  <ConfirmDialog
    v-if="deleteMessage"
    :model-value="!!deleteOpen"
    title="Delete this record?"
    :message="deleteMessage"
    confirm-text="Delete"
    color="error"
    icon="mdi-trash-can-outline"
    :loading="!!deleting"
    @update:model-value="emit('update:deleteOpen', $event)"
    @confirm="emit('confirm-delete')"
  />
  <v-snackbar :model-value="!!notice" timeout="3000" location="bottom right" @update:model-value="!$event && emit('update:notice', '')">
    {{ notice }}
  </v-snackbar>
</template>
