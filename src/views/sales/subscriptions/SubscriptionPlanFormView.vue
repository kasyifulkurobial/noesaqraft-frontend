<script setup lang="ts">
import { computed, onMounted, ref } from 'vue';
import { useRoute } from 'vue-router';
import type { BillingPeriodUnit } from '@nusa-erp/core-manifest';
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

const LIST_PATH = '/sales/subscription-plans';
const unitOptions = [
  { title: 'Week(s)', value: 'WEEK' },
  { title: 'Month(s)', value: 'MONTH' },
  { title: 'Year(s)', value: 'YEAR' },
];

const route = useRoute();
const auth = useAuthStore();
const id = computed(() => route.params.id as string | undefined);
const isEdit = computed(() => Boolean(id.value));
const canManage = computed(() => auth.hasPermission('sales.manage'));

const form = ref({
  name: '',
  billingPeriodValue: 1 as number | null,
  billingPeriodUnit: 'MONTH' as BillingPeriodUnit,
  autoCloseLimit: 0 as number | null,
  isActive: true,
});
const savedName = ref('');
const subscriptionsCount = ref(0);
const loading = ref(true);
const loadError = ref<string | null>(null);
const showErrors = ref(false);

const isWhole = (n: number | null, min: number, max: number) => n !== null && Number.isInteger(n) && n >= min && n <= max;
const errors = computed(() => {
  const f = form.value;
  const name = f.name.trim();
  return {
    name: !name ? 'Enter the plan name' : name.length > 120 ? 'The name can have at most 120 characters' : '',
    billingPeriodValue: isWhole(f.billingPeriodValue, 1, 120) ? '' : 'Enter a whole number from 1 to 120',
    autoCloseLimit: isWhole(f.autoCloseLimit, 0, 9999) ? '' : 'Enter a whole number, 0 or more (0 = no limit)',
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
      // The API has no single-plan read; the list is small and already company-scoped
      const plan = (await salesApiService.getSubscriptionPlans()).find((p) => p.id === id.value);
      if (!plan) throw new Error('This subscription plan does not exist or was deleted.');
      savedName.value = plan.name;
      subscriptionsCount.value = plan.subscriptionsCount ?? 0;
      form.value = {
        name: plan.name,
        billingPeriodValue: plan.billingPeriodValue,
        billingPeriodUnit: plan.billingPeriodUnit,
        autoCloseLimit: plan.autoCloseLimit || 0,
        isActive: plan.isActive,
      };
      recordForm.markClean();
    }
  } catch (err) {
    loadError.value = err instanceof Error ? err.message : 'The subscription plan could not be loaded';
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
    billingPeriodValue: f.billingPeriodValue!,
    billingPeriodUnit: f.billingPeriodUnit,
    autoCloseLimit: f.autoCloseLimit!,
    isActive: f.isActive,
  };
  await recordForm.commit(async () => {
    const saved = isEdit.value
      ? await salesApiService.updateSubscriptionPlan(id.value!, payload)
      : await salesApiService.createSubscriptionPlan(payload);
    savedName.value = saved.name;
    return { id: saved.id, title: saved.name };
  });
}
</script>

<template>
  <div class="wp-page pa-4 pa-md-6">
    <LoadingState v-if="loading" :rows="3" :columns="3" />
    <EmptyState v-else-if="loadError" icon="mdi-alert-circle-outline" title="The subscription plan could not be loaded" :description="loadError" />

    <template v-else>
      <RecordHeader
        :title="isEdit ? savedName : 'New subscription plan'"
        :subtitle="isEdit ? `Used by ${subscriptionsCount} subscription${subscriptionsCount === 1 ? '' : 's'}` : 'How often a subscription contract is billed, and when it closes by itself.'"
        :actions="recordForm.actions.value"
      />

      <v-alert v-if="recordForm.error.value" type="error" variant="tonal" density="compact" class="mb-4" closable @click:close="recordForm.error.value = null">
        {{ recordForm.error.value }}
      </v-alert>

      <RecordFormBody :readonly="recordForm.readonly.value" @submit="save">
        <v-card variant="outlined" class="pa-4 mb-4">
          <h2 class="wp-section-title">Plan details</h2>
          <div class="wp-form-grid">
            <v-text-field
              v-model="form.name"
              label="Plan name *"
              placeholder="e.g. Monthly, Quarterly, Annual"
              variant="outlined"
              density="comfortable"
              maxlength="120"
              :error-messages="shown('name')"
            />
            <NumberField
              v-model="form.billingPeriodValue"
              label="Interval *"
              integer
              nullable
              :min="1"
              :max="120"
              :error-messages="shown('billingPeriodValue')"
            />
            <v-select
              v-model="form.billingPeriodUnit"
              label="Billing unit *"
              :items="unitOptions"
              variant="outlined"
              density="comfortable"
            />
            <NumberField
              v-model="form.autoCloseLimit"
              label="Auto-close limit (cycles)"
              integer
              nullable
              :min="0"
              :max="9999"
              hint="Close the subscription after this many billing cycles. 0 = no limit."
              persistent-hint
              :error-messages="shown('autoCloseLimit')"
            />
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
      :delete-message="`Delete the subscription plan &quot;${savedName}&quot;? A plan that contracts use cannot be deleted; archive it instead.`"
      @confirm-discard="recordForm.confirmDiscard"
      @confirm-delete="recordForm.erase(() => salesApiService.deleteSubscriptionPlan(id!))"
    />
  </div>
</template>
