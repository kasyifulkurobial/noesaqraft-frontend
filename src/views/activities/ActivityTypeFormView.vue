<script setup lang="ts">
import { computed, onMounted, ref } from 'vue';
import { useRoute } from 'vue-router';
import type { ActivityTypeDto } from '@nusa-erp/core-manifest';
import { collaborationApi } from '@/features/collaboration/api';
import { useAuthStore } from '@/stores/auth';
import { useRecordForm } from '@/composables/useRecordForm';
import { useRecordTitle } from '@/composables/useRecordTitle';
import RecordHeader from '@/components/common/RecordHeader.vue';
import RecordFormBody from '@/components/common/RecordFormBody.vue';
import RecordFormDialogs from '@/components/common/RecordFormDialogs.vue';
import LoadingState from '@/components/common/LoadingState.vue';
import EmptyState from '@/components/common/EmptyState.vue';

const DEFAULT_ICON = 'mdi-checkbox-marked-circle-outline';
const COMMON_ICONS = [
  'mdi-email-outline',
  'mdi-phone-outline',
  'mdi-calendar-clock-outline',
  DEFAULT_ICON,
  'mdi-file-upload-outline',
  'mdi-account-check-outline',
  'mdi-file-document-edit-outline',
  'mdi-handshake-outline',
  'mdi-car-outline',
  'mdi-bell-outline',
];

const route = useRoute();
const auth = useAuthStore();
// The same page serves the Sales and the CRM menu; records open under the path it was entered from
const base = route.path.startsWith('/crm') ? '/crm/activity-types' : '/sales/activity-types';
const id = computed(() => route.params.id as string | undefined);
const isEdit = computed(() => Boolean(id.value));
const canManage = computed(() => auth.hasPermission('sales.manage') || auth.hasPermission('crm.manage'));

const form = ref({
  name: '',
  icon: DEFAULT_ICON,
  sequence: 10 as number | null,
  defaultSummary: '',
  defaultDelayDays: 0 as number | null,
  nextActivityTypeId: null as string | null,
  isActive: true,
});
const others = ref<ActivityTypeDto[]>([]);
const savedName = ref('');
const loading = ref(true);
const loadError = ref<string | null>(null);
const showErrors = ref(false);

const chainedOptions = computed(() => [
  { id: null, name: 'None (no automatic chaining)' },
  ...others.value.filter((t) => t.id !== id.value).map((t) => ({ id: t.id, name: t.name })),
]);

const errors = computed(() => {
  const f = form.value;
  const name = f.name.trim();
  return {
    name: !name ? 'Enter the activity type name' : name.length > 120 ? 'The name can have at most 120 characters' : '',
    sequence: f.sequence === null || !Number.isInteger(f.sequence) || f.sequence < 0 ? 'Enter a whole number, 0 or more' : '',
    defaultDelayDays: f.defaultDelayDays === null || !Number.isInteger(f.defaultDelayDays) || f.defaultDelayDays < 0 ? 'Enter a whole number of days, 0 or more' : '',
  };
});
const shown = (key: keyof typeof errors.value) => (showErrors.value ? errors.value[key] : '');

const recordForm = useRecordForm(form, {
  listPath: base,
  recordPath: (rid) => `${base}/${rid}`,
  canManage,
  isEdit,
  save,
});

useRecordTitle(() => savedName.value, true);

onMounted(async () => {
  try {
    others.value = await collaborationApi.listActivityTypes(true);
    if (id.value) {
      const type = others.value.find((t) => t.id === id.value);
      if (!type) throw new Error('This activity type does not exist or was deleted.');
      savedName.value = type.name;
      form.value = {
        name: type.name,
        icon: type.icon || DEFAULT_ICON,
        sequence: type.sequence,
        defaultSummary: type.defaultSummary || '',
        defaultDelayDays: type.defaultDelayDays,
        nextActivityTypeId: type.nextActivityTypeId || null,
        isActive: type.isActive,
      };
    } else {
      form.value.sequence = (others.value.length + 1) * 10;
    }
    recordForm.markClean();
  } catch (err) {
    loadError.value = err instanceof Error ? err.message : 'The activity type could not be loaded';
  } finally {
    loading.value = false;
  }
});

async function save() {
  showErrors.value = true;
  if (Object.values(errors.value).some(Boolean)) return;
  const f = form.value;
  const payload = {
    name: f.name.trim(),
    icon: f.icon,
    sequence: f.sequence ?? 0,
    defaultDelayDays: f.defaultDelayDays ?? 0,
    defaultSummary: f.defaultSummary.trim() || null,
    nextActivityTypeId: f.nextActivityTypeId,
    isActive: f.isActive,
  };
  await recordForm.commit(async () => {
    const saved = isEdit.value ? await collaborationApi.updateActivityType(id.value!, payload) : await collaborationApi.createActivityType(payload);
    savedName.value = saved.name;
    return { id: saved.id, title: saved.name };
  });
}
</script>

<template>
  <div class="wp-page pa-4 pa-md-6">
    <LoadingState v-if="loading" :rows="3" :columns="2" />
    <EmptyState v-else-if="loadError" icon="mdi-alert-circle-outline" title="The activity type could not be loaded" :description="loadError" />

    <template v-else>
      <RecordHeader
        :title="isEdit ? savedName : 'New activity type'"
        :subtitle="isEdit ? undefined : 'Icon, default summary, delay and follow-up chaining used when scheduling an activity.'"
        :actions="recordForm.actions.value"
      />

      <v-alert v-if="recordForm.error.value" type="error" variant="tonal" density="compact" class="mb-4" closable @click:close="recordForm.error.value = null">
        {{ recordForm.error.value }}
      </v-alert>

      <RecordFormBody :readonly="recordForm.readonly.value" @submit="save">
        <v-card variant="outlined" class="pa-4 mb-4">
          <h2 class="wp-section-title">Activity type details</h2>
          <div class="wp-form-grid">
            <v-text-field
              v-model="form.name"
              label="Name *"
              placeholder="e.g. Technical discovery call"
              variant="outlined"
              density="comfortable"
              maxlength="120"
              :error-messages="shown('name')"
            />
            <v-text-field
              v-model="form.defaultSummary"
              label="Default summary"
              placeholder="Default title when scheduling this activity"
              variant="outlined"
              density="comfortable"
            />
            <v-text-field
              v-model.number="form.defaultDelayDays"
              label="Default delay (days from today)"
              type="number"
              min="0"
              step="1"
              variant="outlined"
              density="comfortable"
              :error-messages="shown('defaultDelayDays')"
            />
            <v-text-field
              v-model.number="form.sequence"
              label="Sequence"
              type="number"
              min="0"
              step="1"
              variant="outlined"
              density="comfortable"
              :error-messages="shown('sequence')"
            />
            <v-select
              v-model="form.nextActivityTypeId"
              :items="chainedOptions"
              item-title="name"
              item-value="id"
              label="Next chained activity"
              hint="Suggested when an activity of this type is marked as done."
              persistent-hint
              variant="outlined"
              density="comfortable"
            />
            <v-switch v-model="form.isActive" label="Active (available in the activity scheduler)" color="primary" density="comfortable" hide-details />
          </div>

          <div class="mt-4">
            <div id="activity-icon-label" class="icon-label">Icon</div>
            <div class="icon-picker" role="group" aria-labelledby="activity-icon-label">
              <button
                v-for="ic in COMMON_ICONS"
                :key="ic"
                type="button"
                class="icon-pick"
                :class="{ 'is-selected': form.icon === ic }"
                :aria-label="ic.replace('mdi-', '').replace(/-/g, ' ')"
                :aria-pressed="form.icon === ic"
                :disabled="recordForm.readonly.value"
                @click="form.icon = ic"
              >
                <v-icon :icon="ic" size="18" />
              </button>
            </div>
          </div>
        </v-card>
      </RecordFormBody>
    </template>

    <RecordFormDialogs
      v-model:discard-open="recordForm.discardOpen.value"
      v-model:delete-open="recordForm.deleteOpen.value"
      v-model:notice="recordForm.notice.value"
      :deleting="recordForm.deleting.value"
      :delete-message="`Delete the activity type &quot;${savedName}&quot;? This cannot be undone.`"
      @confirm-discard="recordForm.confirmDiscard"
      @confirm-delete="recordForm.erase(() => collaborationApi.deleteActivityType(id!))"
    />
  </div>
</template>

<style scoped>
.icon-label {
  margin-bottom: 8px;
  font-size: 13px;
  font-weight: 500;
  color: var(--erp-text-secondary);
}
.icon-picker {
  display: flex;
  flex-wrap: wrap;
  gap: 8px;
}
.icon-pick {
  display: flex;
  align-items: center;
  justify-content: center;
  width: 36px;
  height: 36px;
  border: 1px solid var(--erp-border-strong);
  border-radius: 6px;
  background: var(--erp-surface);
  color: var(--erp-text-secondary);
  cursor: pointer;
}
.icon-pick:hover:not(:disabled) {
  background: var(--erp-surface-raised);
}
.icon-pick:disabled {
  cursor: default;
  opacity: 0.6;
}
.icon-pick:focus-visible {
  outline: 2px solid var(--erp-focus-ring);
  outline-offset: 2px;
}
.icon-pick.is-selected {
  border-color: var(--erp-action);
  background: var(--erp-primary-soft);
  color: var(--erp-action);
  opacity: 1;
  box-shadow: 0 0 0 1px var(--erp-action);
}
</style>
