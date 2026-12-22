<script setup lang="ts">
import { computed, onMounted, ref } from 'vue';
import { useRoute } from 'vue-router';
import type {
  ActivityChainingType,
  ActivityDelayFrom,
  ActivityDelayUnit,
  ActivityTypeCategory,
  ActivityTypeDecoration,
  ActivityTypeDto,
} from '@nusa-erp/core-manifest';
import { collaborationApi } from '@/features/collaboration/api';
import { commercialApi } from '@/features/commercial/api';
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
  'mdi-chat-processing-outline',
  'mdi-video-outline',
  'mdi-clipboard-check-outline',
  'mdi-receipt-text-outline',
  'mdi-cash-multiple',
  'mdi-truck-delivery-outline',
  'mdi-wrench-outline',
  'mdi-draw-pen',
  'mdi-send-outline',
  'mdi-star-outline',
  'mdi-flag-outline',
  'mdi-alert-circle-outline',
  'mdi-clock-outline',
  'mdi-briefcase-outline',
  'mdi-domain',
  'mdi-cog-outline',
  'mdi-storefront-outline',
  'mdi-tag-outline',
];

const ACTION_OPTIONS: Array<{ title: string; value: ActivityTypeCategory }> = [
  { title: 'None', value: 'NONE' },
  { title: 'Upload Document', value: 'UPLOAD_DOCUMENT' },
  { title: 'Phonecall', value: 'PHONECALL' },
  { title: 'Meeting', value: 'MEETING' },
];

const DECORATION_OPTIONS: Array<{ title: string; value: ActivityTypeDecoration }> = [
  { title: 'None', value: null },
  { title: 'Alert (Warning)', value: 'WARNING' },
  { title: 'Error (Danger)', value: 'DANGER' },
];

const DELAY_UNIT_OPTIONS: Array<{ title: string; value: ActivityDelayUnit }> = [
  { title: 'days', value: 'DAYS' },
  { title: 'weeks', value: 'WEEKS' },
  { title: 'months', value: 'MONTHS' },
];

const DELAY_FROM_OPTIONS: Array<{ title: string; value: ActivityDelayFrom }> = [
  { title: 'after previous activity deadline', value: 'PREVIOUS_ACTIVITY' },
  { title: 'after completion date', value: 'CURRENT_DATE' },
];

const CHAINING_OPTIONS: Array<{ title: string; value: ActivityChainingType }> = [
  { title: 'Suggest Next Activity', value: 'SUGGEST' },
  { title: 'Trigger Next Activity', value: 'TRIGGER' },
];

const MODEL_OPTIONS = [
  { title: 'All Models', value: null },
  { title: 'Sales Order', value: 'SALES_ORDER' },
  { title: 'Lead', value: 'CRM_LEAD' },
  { title: 'Opportunity', value: 'CRM_OPPORTUNITY' },
  { title: 'Contact / Customer', value: 'CONTACT' },
];

const route = useRoute();
const auth = useAuthStore();
const base = route.path.startsWith('/crm') ? '/crm/activity-types' : '/sales/activity-types';
const id = computed(() => (route.params.id && route.params.id !== 'new' ? String(route.params.id) : undefined));
const isEdit = computed(() => Boolean(id.value));
const canManage = computed(() => auth.hasPermission('sales.manage') || auth.hasPermission('crm.manage'));

const form = ref({
  name: '',
  category: 'NONE' as ActivityTypeCategory,
  defaultUserId: null as string | null,
  icon: DEFAULT_ICON,
  decorationType: null as ActivityTypeDecoration,
  sequence: 10 as number | null,
  defaultSummary: '',
  defaultNote: '',
  defaultDelayDays: 0 as number | null,
  delayUnit: 'DAYS' as ActivityDelayUnit,
  delayFrom: 'PREVIOUS_ACTIVITY' as ActivityDelayFrom,
  resModel: null as string | null,
  chainingType: 'SUGGEST' as ActivityChainingType,
  suggestedNextTypeIds: [] as string[],
  nextActivityTypeId: null as string | null,
  isActive: true,
});

const others = ref<ActivityTypeDto[]>([]);
const users = ref<Array<{ id: string; fullName: string }>>([]);
const savedName = ref('');
const loading = ref(true);
const loadError = ref<string | null>(null);
const showErrors = ref(false);

const nextTypeChoices = computed(() =>
  others.value.filter((t) => t.id !== id.value).map((t) => ({ id: t.id, name: t.name })),
);

const errors = computed(() => {
  const f = form.value;
  const name = f.name.trim();
  return {
    name: !name ? 'Enter the activity type name' : name.length > 120 ? 'The name can have at most 120 characters' : '',
    sequence: f.sequence === null || !Number.isInteger(f.sequence) || f.sequence < 0 ? 'Enter a whole number, 0 or more' : '',
    defaultDelayDays:
      f.defaultDelayDays === null || !Number.isInteger(f.defaultDelayDays) || f.defaultDelayDays < 0
        ? 'Enter a whole number, 0 or more'
        : '',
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

function applyType(type: ActivityTypeDto) {
  savedName.value = type.name;
  form.value = {
    name: type.name,
    category: type.category ?? 'NONE',
    defaultUserId: type.defaultUserId ?? null,
    icon: type.icon || DEFAULT_ICON,
    decorationType: type.decorationType ?? null,
    sequence: type.sequence,
    defaultSummary: type.defaultSummary || '',
    defaultNote: type.defaultNote || '',
    defaultDelayDays: type.defaultDelayDays,
    delayUnit: type.delayUnit ?? 'DAYS',
    delayFrom: type.delayFrom ?? 'PREVIOUS_ACTIVITY',
    resModel: type.resModel ?? null,
    chainingType: type.chainingType ?? 'SUGGEST',
    suggestedNextTypeIds: [...(type.suggestedNextTypeIds ?? [])],
    nextActivityTypeId: type.nextActivityTypeId || null,
    isActive: type.isActive,
  };
}

onMounted(async () => {
  try {
    const [types, companyUsers] = await Promise.all([
      collaborationApi.listActivityTypes(true),
      commercialApi.getCompanyUsers().catch(() => [] as Array<{ id: string; fullName: string }>),
    ]);
    others.value = types;
    users.value = companyUsers;
    if (id.value) {
      const type = types.find((t) => t.id === id.value);
      if (!type) throw new Error('This activity type does not exist or was deleted.');
      applyType(type);
      recordForm.markClean();
    } else {
      form.value.sequence = (types.length + 1) * 10;
    }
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
    category: f.category,
    defaultUserId: f.defaultUserId,
    icon: f.icon,
    decorationType: f.decorationType,
    sequence: f.sequence ?? 0,
    defaultSummary: f.defaultSummary.trim() || null,
    defaultNote: f.defaultNote.trim() || null,
    defaultDelayDays: f.defaultDelayDays ?? 0,
    delayUnit: f.delayUnit,
    delayFrom: f.delayFrom,
    resModel: f.resModel,
    chainingType: f.chainingType,
    suggestedNextTypeIds: f.chainingType === 'SUGGEST' ? f.suggestedNextTypeIds : [],
    nextActivityTypeId: f.chainingType === 'TRIGGER' ? f.nextActivityTypeId : null,
    isActive: f.isActive,
  };
  await recordForm.commit(async () => {
    const saved = isEdit.value
      ? await collaborationApi.updateActivityType(id.value!, payload)
      : await collaborationApi.createActivityType(payload);
    applyType(saved);
    return { id: saved.id, title: saved.name };
  });
}
</script>

<template>
  <div class="wp-page pa-4 pa-md-6">
    <LoadingState v-if="loading" :rows="4" :columns="2" />
    <EmptyState
      v-else-if="loadError"
      icon="mdi-alert-circle-outline"
      title="The activity type could not be loaded"
      :description="loadError"
    />

    <template v-else>
      <RecordHeader
        :title="isEdit ? savedName : 'New activity type'"
        :subtitle="isEdit ? undefined : 'Activity settings, scheduling delay rules and follow-up chaining.'"
        :status="!form.isActive ? { label: 'Archived', color: 'var(--erp-text-secondary)', bg: 'var(--erp-surface-raised)' } : null"
        :actions="recordForm.actions.value"
      />

      <v-alert
        v-if="recordForm.error.value"
        type="error"
        variant="tonal"
        density="compact"
        class="mb-4"
        closable
        @click:close="recordForm.error.value = null"
      >
        {{ recordForm.error.value }}
      </v-alert>

      <RecordFormBody :readonly="recordForm.readonly.value" @submit="save">
        <v-card variant="outlined" class="pa-4 pa-md-6">
          <v-row class="mb-2">
            <v-col cols="12" md="6">
              <v-text-field
                v-model="form.name"
                label="Name *"
                placeholder="e.g. To-Do, Discovery Call"
                variant="outlined"
                density="comfortable"
                maxlength="120"
                hide-details="auto"
                :error-messages="shown('name')"
              />
            </v-col>
            <v-col cols="12" md="3">
              <v-autocomplete
                v-model="form.resModel"
                :items="MODEL_OPTIONS"
                label="Model"
                variant="outlined"
                density="comfortable"
                hide-details="auto"
              />
            </v-col>
            <v-col cols="12" md="3">
              <v-text-field
                v-model.number="form.sequence"
                label="Sequence"
                type="number"
                min="0"
                step="1"
                variant="outlined"
                density="comfortable"
                hide-details="auto"
                :error-messages="shown('sequence')"
              />
            </v-col>
          </v-row>

          <v-divider class="my-4" />

          <v-row>
            <v-col cols="12" md="6">
              <h2 class="wp-section-title">Activity settings</h2>
              <v-row>
                <v-col cols="12">
                  <v-autocomplete
                    v-model="form.category"
                    :items="ACTION_OPTIONS"
                    label="Action"
                    variant="outlined"
                    density="comfortable"
                    hide-details="auto"
                  />
                </v-col>
                <v-col cols="12">
                  <v-autocomplete
                    v-model="form.defaultUserId"
                    :items="users"
                    item-title="fullName"
                    item-value="id"
                    label="Default User"
                    placeholder="None"
                    clearable
                    variant="outlined"
                    density="comfortable"
                    hide-details="auto"
                  />
                </v-col>
                <v-col cols="12">
                  <v-text-field
                    v-model="form.defaultSummary"
                    label="Default Summary"
                    placeholder="e.g. To-Do"
                    variant="outlined"
                    density="comfortable"
                    hide-details="auto"
                  />
                </v-col>
                <v-col cols="12" md="6">
                  <v-autocomplete
                    v-model="form.decorationType"
                    :items="DECORATION_OPTIONS"
                    label="Decoration Type"
                    variant="outlined"
                    density="comfortable"
                    hide-details="auto"
                  />
                </v-col>
                <v-col cols="12" md="6" class="d-flex align-center">
                  <v-switch v-model="form.isActive" label="Active" color="primary" density="comfortable" hide-details />
                </v-col>
                <v-col cols="12">
                  <div class="text-caption text-medium-emphasis mb-1">Schedule</div>
                  <div class="d-flex flex-wrap align-start ga-2">
                    <div style="width: 110px">
                      <v-text-field
                        v-model.number="form.defaultDelayDays"
                        type="number"
                        min="0"
                        step="1"
                        variant="outlined"
                        density="comfortable"
                        hide-details="auto"
                        :error-messages="shown('defaultDelayDays')"
                      />
                    </div>
                    <div style="width: 120px">
                      <v-autocomplete
                        v-model="form.delayUnit"
                        :items="DELAY_UNIT_OPTIONS"
                        variant="outlined"
                        density="comfortable"
                        hide-details="auto"
                      />
                    </div>
                    <div class="flex-grow-1" style="min-width: 210px">
                      <v-autocomplete
                        v-model="form.delayFrom"
                        :items="DELAY_FROM_OPTIONS"
                        variant="outlined"
                        density="comfortable"
                        hide-details="auto"
                      />
                    </div>
                  </div>
                </v-col>
              </v-row>
            </v-col>

            <v-col cols="12" md="6">
              <h2 class="wp-section-title">Next activity &amp; details</h2>
              <v-row>
                <v-col cols="12">
                  <v-autocomplete
                    v-model="form.chainingType"
                    :items="CHAINING_OPTIONS"
                    label="Chaining Type"
                    variant="outlined"
                    density="comfortable"
                    hide-details="auto"
                  />
                </v-col>
                <v-col v-if="form.chainingType === 'SUGGEST'" cols="12">
                  <v-autocomplete
                    v-model="form.suggestedNextTypeIds"
                    :items="nextTypeChoices"
                    item-title="name"
                    item-value="id"
                    label="Suggest"
                    placeholder="Suggest next activity types once done..."
                    multiple
                    chips
                    closable-chips
                    variant="outlined"
                    density="comfortable"
                    hide-details="auto"
                  />
                </v-col>
                <v-col v-else cols="12">
                  <v-autocomplete
                    v-model="form.nextActivityTypeId"
                    :items="nextTypeChoices"
                    item-title="name"
                    item-value="id"
                    label="Trigger"
                    placeholder="Automatically schedule next activity..."
                    clearable
                    variant="outlined"
                    density="comfortable"
                    hide-details="auto"
                  />
                </v-col>
                <v-col cols="12">
                  <v-textarea
                    v-model="form.defaultNote"
                    label="Default Note"
                    placeholder='e.g. "Go over the offer and discuss details"'
                    rows="3"
                    auto-grow
                    variant="outlined"
                    density="comfortable"
                    hide-details="auto"
                  />
                </v-col>
                <v-col cols="12">
                  <div id="activity-icon-label" class="icon-label">Icon</div>
                  <div class="icon-picker" role="group" aria-labelledby="activity-icon-label">
                    <button
                      v-for="ic in COMMON_ICONS"
                      :key="ic"
                      type="button"
                      class="icon-pick"
                      :class="{ 'is-selected': form.icon === ic }"
                      :title="ic.replace('mdi-', '').replace(/-/g, ' ')"
                      :aria-label="ic.replace('mdi-', '').replace(/-/g, ' ')"
                      :aria-pressed="form.icon === ic"
                      :disabled="recordForm.readonly.value"
                      @click="form.icon = ic"
                    >
                      <v-icon :icon="ic" size="18" />
                    </button>
                  </div>
                </v-col>
              </v-row>
            </v-col>
          </v-row>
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
.icon-pick.is-selected {
  border-color: var(--erp-action);
  background: var(--erp-primary-soft);
  color: var(--erp-action);
  opacity: 1;
  box-shadow: 0 0 0 1px var(--erp-action);
}
</style>
