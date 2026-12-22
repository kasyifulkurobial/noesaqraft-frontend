<script setup lang="ts">
import { computed, onMounted, ref } from 'vue';
import { useRoute } from 'vue-router';
import { salesApiService } from '@/features/sales/api/sales.service';
import { useAuthStore } from '@/stores/auth';
import { useRecordForm } from '@/composables/useRecordForm';
import { useRecordTitle } from '@/composables/useRecordTitle';
import RecordHeader from '@/components/common/RecordHeader.vue';
import RecordFormDialogs from '@/components/common/RecordFormDialogs.vue';
import RecordFormBody from '@/components/common/RecordFormBody.vue';
import LoadingState from '@/components/common/LoadingState.vue';
import EmptyState from '@/components/common/EmptyState.vue';
import NumberField from '@/components/common/NumberField.vue';
import { INT_MAX } from '@/components/common/number-limits';

const LIST_PATH = '/sales/subscription-close-reasons';

const route = useRoute();
const auth = useAuthStore();
const id = computed(() => route.params.id as string | undefined);
const isEdit = computed(() => Boolean(id.value));
const canManage = computed(() => auth.hasPermission('sales.manage'));

const form = ref({ name: '', sequence: 10 as number | null, isActive: true });
const savedName = ref('');
const loading = ref(true);
const loadError = ref<string | null>(null);
const showErrors = ref(false);

const errors = computed(() => {
  const f = form.value;
  const name = f.name.trim();
  return {
    name: !name ? 'Enter the close reason' : name.length > 200 ? 'The name can have at most 200 characters' : '',
    sequence: f.sequence === null || !Number.isInteger(f.sequence) || f.sequence < 0 ? 'Enter a whole number, 0 or more' : '',
  };
});
const shown = (key: keyof typeof errors.value) => (showErrors.value ? errors.value[key] : '');

const recordForm = useRecordForm(form, {
  listPath: LIST_PATH,
  recordPath: (rid) => `${LIST_PATH}/${rid}`,
  canManage,
  isEdit,
  save,
});

useRecordTitle(() => savedName.value, true);

onMounted(async () => {
  try {
    if (id.value) {
      // The API has no single-reason read; the list is small and already company-scoped
      const reason = (await salesApiService.getSubscriptionCloseReasons()).find((r) => r.id === id.value);
      if (!reason) throw new Error('This close reason does not exist or was deleted.');
      savedName.value = reason.name;
      form.value = { name: reason.name, sequence: reason.sequence, isActive: reason.isActive };
      recordForm.markClean();
    }
  } catch (err) {
    loadError.value = err instanceof Error ? err.message : 'The close reason could not be loaded';
  } finally {
    loading.value = false;
  }
});

async function save() {
  showErrors.value = true;
  if (Object.values(errors.value).some(Boolean)) return;
  const f = form.value;
  const payload = { name: f.name.trim(), sequence: f.sequence!, isActive: f.isActive };
  await recordForm.commit(async () => {
    const saved = isEdit.value
      ? await salesApiService.updateSubscriptionCloseReason(id.value!, payload)
      : await salesApiService.createSubscriptionCloseReason(payload);
    savedName.value = saved.name;
    return { id: saved.id, title: saved.name };
  });
}
</script>

<template>
  <div class="wp-page pa-4 pa-md-6">
    <LoadingState v-if="loading" :rows="3" :columns="3" />
    <EmptyState v-else-if="loadError" icon="mdi-alert-circle-outline" title="The close reason could not be loaded" :description="loadError" />

    <template v-else>
      <RecordHeader
        :title="isEdit ? savedName : 'New close reason'"
        :subtitle="isEdit ? undefined : 'A reason users can pick when they close a subscription contract.'"
        :actions="recordForm.actions.value"
      />

      <v-alert v-if="recordForm.error.value" type="error" variant="tonal" density="compact" class="mb-4" closable @click:close="recordForm.error.value = null">
        {{ recordForm.error.value }}
      </v-alert>

      <RecordFormBody :readonly="recordForm.readonly.value" @submit="save">
        <v-card variant="outlined" class="pa-4 mb-4">
          <h2 class="wp-section-title">Close reason details</h2>
          <div class="wp-form-grid">
            <v-text-field
              v-model="form.name"
              label="Close reason *"
              placeholder="e.g. Too expensive, Moved to a competitor"
              variant="outlined"
              density="comfortable"
              maxlength="200"
              :error-messages="shown('name')"
            />
            <NumberField v-model="form.sequence" label="Sequence" integer nullable :min="0" :max="INT_MAX" :error-messages="shown('sequence')" />
            <v-switch v-model="form.isActive" label="Active" color="primary" density="comfortable" hide-details />
          </div>
        </v-card>
      </RecordFormBody>
    </template>

    <RecordFormDialogs
      v-model:discard-open="recordForm.discardOpen.value"
      v-model:delete-open="recordForm.deleteOpen.value"
      v-model:notice="recordForm.notice.value"
      :deleting="recordForm.deleting.value"
      :delete-message="`Delete the close reason &quot;${savedName}&quot;? A reason that closed subscriptions refer to cannot be deleted; archive it instead.`"
      @confirm-discard="recordForm.confirmDiscard"
      @confirm-delete="recordForm.erase(() => salesApiService.deleteSubscriptionCloseReason(id!))"
    />
  </div>
</template>
