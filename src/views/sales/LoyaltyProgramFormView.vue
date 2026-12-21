<script setup lang="ts">
import { computed, onMounted, ref } from 'vue';
import { useRoute } from 'vue-router';
import { salesApiService } from '@/features/sales/api/sales.service';
import {
  PROGRAM_TYPE_LABEL,
  dayOf,
  isPosOnlyProgram,
  type LoyaltyProgramPayload,
  type LoyaltyProgramType,
  type LoyaltyRewardType,
} from '@/features/sales/loyalty-program';
import { useAuthStore } from '@/stores/auth';
import { useRecordForm } from '@/composables/useRecordForm';
import { useRecordTitle } from '@/composables/useRecordTitle';
import AppDatePicker from '@/components/common/AppDatePicker.vue';
import MoneyField from '@/components/common/MoneyField.vue';
import RecordHeader from '@/components/common/RecordHeader.vue';
import RecordFormDialogs from '@/components/common/RecordFormDialogs.vue';
import LoadingState from '@/components/common/LoadingState.vue';
import EmptyState from '@/components/common/EmptyState.vue';

const LIST_PATH = '/sales/discount-loyalty';
const NAME_MAX = 200;
const CODE_MAX = 50;
const CODE_PATTERN = /^[A-Za-z0-9_-]+$/;
const LIMIT_MAX = 1_000_000;

const route = useRoute();
const auth = useAuthStore();
const id = computed(() => route.params.id as string | undefined);
const isEdit = computed(() => Boolean(id.value));
const posOnly = ref(false);
// These rows are what the Point of Sale applies too: changing one needs its configuration permission as well
const canManage = computed(() => auth.hasPermission('sales.manage') && auth.hasPermission('pos.config.manage') && !posOnly.value);

const form = ref({
  name: '',
  programType: 'PROMOTION' as LoyaltyProgramType,
  promoCode: '',
  rewardType: 'PERCENT' as LoyaltyRewardType,
  rewardValue: 10 as number | null,
  minPurchase: 0 as number | null,
  startDate: null as string | null,
  endDate: null as string | null,
  usageLimit: null as number | null,
  perCustomerLimit: null as number | null,
  isActive: true,
});
const savedName = ref('');
const loading = ref(true);
const loadError = ref<string | null>(null);
const showErrors = ref(false);

const typeItems = computed(() =>
  posOnly.value
    ? Object.entries(PROGRAM_TYPE_LABEL).map(([value, title]) => ({ value, title }))
    : [
        { value: 'PROMOTION', title: 'Promotion (applies when the order qualifies)' },
        { value: 'COUPON', title: 'Discount code (the salesperson enters it)' },
      ],
);
const rewardItems = computed(() => [
  { value: 'PERCENT', title: 'Percentage off' },
  { value: 'FIXED', title: 'Fixed amount off' },
  ...(posOnly.value ? [{ value: 'POINTS', title: 'Loyalty points' }] : []),
]);

const isLimit = (n: number | null) => n === null || (Number.isInteger(n) && n >= 1 && n <= LIMIT_MAX);
const errors = computed(() => {
  const f = form.value;
  const name = f.name.trim();
  const code = f.promoCode.trim();
  const value = f.rewardValue;
  return {
    name: !name ? 'Enter the program name' : name.length > NAME_MAX ? `The name can have at most ${NAME_MAX} characters` : '',
    promoCode:
      f.programType === 'COUPON' && !code
        ? 'A discount code needs a code'
        : code && !CODE_PATTERN.test(code)
          ? 'Use letters, digits, - and _ only (no spaces or "/")'
          : code.length > CODE_MAX
            ? `The code can have at most ${CODE_MAX} characters`
            : '',
    rewardValue:
      typeof value !== 'number' || Number.isNaN(value) || value < 0
        ? 'Enter a reward value of 0 or more'
        : f.rewardType === 'PERCENT' && value > 100
          ? 'A percentage must be between 0 and 100'
          : '',
    minPurchase: f.minPurchase === null ? 'Enter a minimum purchase of 0 or more' : '',
    dates: f.startDate && f.endDate && f.endDate < f.startDate ? 'The end date cannot be before the start date' : '',
    usageLimit: isLimit(f.usageLimit) ? '' : `Enter a whole number from 1 to ${LIMIT_MAX.toLocaleString('en-US')}, or leave it empty`,
    perCustomerLimit: isLimit(f.perCustomerLimit) ? '' : `Enter a whole number from 1 to ${LIMIT_MAX.toLocaleString('en-US')}, or leave it empty`,
  };
});
const shown = (key: keyof typeof errors.value) => (showErrors.value ? errors.value[key] : '');
const setLimit = (key: 'usageLimit' | 'perCustomerLimit', value: string) => {
  form.value[key] = value.trim() === '' ? null : Number(value);
};

const recordForm = useRecordForm(form, {
  listPath: LIST_PATH,
  recordPath: (rid) => `/sales/loyalty-programs/${rid}`,
  canManage,
  isEdit,
  save,
});

useRecordTitle(() => savedName.value, true);

onMounted(async () => {
  try {
    if (id.value) {
      const p = await salesApiService.getLoyaltyProgram(id.value);
      posOnly.value = isPosOnlyProgram(p);
      savedName.value = p.name;
      form.value = {
        name: p.name,
        programType: p.programType,
        promoCode: p.promoCode ?? '',
        rewardType: p.rewardType,
        rewardValue: p.rewardValue,
        minPurchase: p.minPurchase,
        startDate: dayOf(p.startDate),
        endDate: dayOf(p.endDate),
        usageLimit: p.usageLimit,
        perCustomerLimit: p.perCustomerLimit,
        isActive: p.isActive,
      };
      recordForm.markClean();
    }
  } catch (err) {
    loadError.value = err instanceof Error ? err.message : 'The program could not be loaded';
  } finally {
    loading.value = false;
  }
});

async function save() {
  showErrors.value = true;
  if (Object.values(errors.value).some(Boolean)) return;
  const f = form.value;
  const payload: LoyaltyProgramPayload = {
    name: f.name.trim(),
    programType: f.programType,
    rewardType: f.rewardType,
    rewardValue: f.rewardValue!,
    minPurchase: f.minPurchase!,
    promoCode: f.promoCode.trim() || null,
    usageLimit: f.usageLimit,
    perCustomerLimit: f.perCustomerLimit,
    isActive: f.isActive,
    startDate: f.startDate,
    endDate: f.endDate,
  };
  await recordForm.commit(async () => {
    const saved = isEdit.value ? await salesApiService.updateLoyaltyProgram(id.value!, payload) : await salesApiService.createLoyaltyProgram(payload);
    savedName.value = saved.name;
    return { id: saved.id, title: saved.name };
  });
}
</script>

<template>
  <div class="wp-page pa-4 pa-md-6">
    <LoadingState v-if="loading" :rows="3" :columns="3" />
    <EmptyState v-else-if="loadError" icon="mdi-alert-circle-outline" title="The program could not be loaded" :description="loadError" />

    <template v-else>
      <RecordHeader
        :title="isEdit ? savedName : 'New program'"
        :subtitle="isEdit ? PROGRAM_TYPE_LABEL[form.programType] : 'A promotion or discount code that sales orders and the Point of Sale can apply.'"
        :actions="recordForm.actions.value"
      />

      <v-alert v-if="posOnly" type="info" variant="tonal" density="compact" class="mb-4">
        This program is managed in the Point of Sale: loyalty cards, eWallets and point rewards cannot be used on sales orders or changed here.
      </v-alert>

      <v-alert v-if="recordForm.error.value" type="error" variant="tonal" density="compact" class="mb-4" closable @click:close="recordForm.error.value = null">
        {{ recordForm.error.value }}
      </v-alert>

      <v-card variant="outlined" class="pa-4 mb-4">
        <h2 class="wp-section-title">Program</h2>
        <div class="wp-form-grid form-grid">
          <v-text-field
            v-model="form.name"
            label="Program name *"
            placeholder="e.g. Ramadan 15% off"
            variant="outlined"
            density="comfortable"
            :maxlength="NAME_MAX"
            :error-messages="shown('name')"
            :disabled="!canManage"
          />
          <v-select v-model="form.programType" :items="typeItems" label="Program type *" variant="outlined" density="comfortable" :disabled="!canManage" />
          <v-text-field
            v-if="form.programType !== 'LOYALTY_CARD'"
            v-model="form.promoCode"
            :label="form.programType === 'COUPON' ? 'Promo code *' : 'Promo code'"
            :placeholder="form.programType === 'COUPON' ? 'e.g. PROMO2026' : 'Leave empty to offer it from the list'"
            hint="Letters, digits, - and _. Unique per company."
            persistent-hint
            variant="outlined"
            density="comfortable"
            :maxlength="CODE_MAX"
            :error-messages="shown('promoCode')"
            :disabled="!canManage"
          />
          <v-switch v-model="form.isActive" label="Active" color="primary" density="comfortable" hide-details :disabled="!canManage" />
        </div>
      </v-card>

      <v-card variant="outlined" class="pa-4 mb-4">
        <h2 class="wp-section-title">Reward</h2>
        <div class="wp-form-grid form-grid">
          <v-select v-model="form.rewardType" :items="rewardItems" label="Reward type *" variant="outlined" density="comfortable" :disabled="!canManage" />
          <MoneyField
            v-if="form.rewardType === 'FIXED'"
            v-model="form.rewardValue"
            label="Discount amount *"
            variant="outlined"
            density="comfortable"
            :error-messages="shown('rewardValue')"
            :disabled="!canManage"
          />
          <v-text-field
            v-else
            v-model.number="form.rewardValue"
            :label="form.rewardType === 'PERCENT' ? 'Discount percentage *' : 'Points *'"
            type="number"
            min="0"
            :max="form.rewardType === 'PERCENT' ? 100 : undefined"
            step="any"
            :suffix="form.rewardType === 'PERCENT' ? '%' : undefined"
            variant="outlined"
            density="comfortable"
            :error-messages="shown('rewardValue')"
            :disabled="!canManage"
          />
          <MoneyField
            v-model="form.minPurchase"
            label="Minimum purchase"
            hint="Order amount before tax needed to qualify"
            persistent-hint
            variant="outlined"
            density="comfortable"
            :error-messages="shown('minPurchase')"
            :disabled="!canManage"
          />
        </div>
      </v-card>

      <v-card variant="outlined" class="pa-4 mb-4">
        <h2 class="wp-section-title">Validity and limits</h2>
        <div class="wp-form-grid form-grid">
          <AppDatePicker v-model="form.startDate" label="Valid from" :max="form.endDate ?? undefined" :disabled="!canManage" hide-details="auto" />
          <AppDatePicker v-model="form.endDate" label="Valid until" :min="form.startDate ?? undefined" :disabled="!canManage" hide-details="auto" />
          <v-text-field
            :model-value="form.usageLimit"
            label="Total uses"
            placeholder="Unlimited"
            type="number"
            min="1"
            step="1"
            variant="outlined"
            density="comfortable"
            hint="Cancelled sales do not count as a use"
            persistent-hint
            :error-messages="shown('usageLimit')"
            :disabled="!canManage"
            @update:model-value="setLimit('usageLimit', $event)"
          />
          <v-text-field
            :model-value="form.perCustomerLimit"
            label="Uses per customer"
            placeholder="Unlimited"
            type="number"
            min="1"
            step="1"
            variant="outlined"
            density="comfortable"
            :error-messages="shown('perCustomerLimit')"
            :disabled="!canManage"
            @update:model-value="setLimit('perCustomerLimit', $event)"
          />
        </div>
        <p v-if="shown('dates')" class="date-problem mt-3" role="alert">
          <v-icon icon="mdi-alert-circle-outline" size="16" class="mr-1" />{{ shown('dates') }}
        </p>
      </v-card>
    </template>

    <RecordFormDialogs
      v-model:discard-open="recordForm.discardOpen.value"
      v-model:delete-open="recordForm.deleteOpen.value"
      v-model:notice="recordForm.notice.value"
      :deleting="recordForm.deleting.value"
      :delete-message="`Delete the program &quot;${savedName}&quot;? A program used on orders cannot be deleted; deactivate it instead.`"
      @confirm-discard="recordForm.confirmDiscard"
      @confirm-delete="recordForm.erase(() => salesApiService.deleteLoyaltyProgram(id!))"
    />
  </div>
</template>

<style scoped>
/* A hint or error under one field must not stretch its neighbours */
.form-grid {
  align-items: start;
}
.date-problem {
  display: flex;
  align-items: center;
  margin: 0;
  font-size: 13px;
  color: var(--erp-status-error);
}
</style>
