<script setup lang="ts">
import { computed, onMounted, ref } from 'vue';
import { useRoute } from 'vue-router';
import {
  type CreatePaymentMethodInput,
  type PaymentCapabilitySupport,
  type PaymentMethodDto,
  type PaymentMethodRef,
  type PaymentProviderDto,
  type PaymentProviderRef,
} from '@nusa-erp/core-manifest';
import { COUNTRIES } from '@/lib/geo';
import { salesApiService } from '@/features/sales/api/sales.service';
import { useAuthStore } from '@/stores/auth';
import { useRecordForm } from '@/composables/useRecordForm';
import { useRecordTitle } from '@/composables/useRecordTitle';
import { useRouteTab } from '@/composables/useRouteTab';
import RecordHeader from '@/components/common/RecordHeader.vue';
import RecordFormDialogs from '@/components/common/RecordFormDialogs.vue';
import RecordFormBody from '@/components/common/RecordFormBody.vue';
import NumberField from '@/components/common/NumberField.vue';
import { INT_MAX } from '@/components/common/number-limits';
import LoadingState from '@/components/common/LoadingState.vue';
import EmptyState from '@/components/common/EmptyState.vue';
import ErpStatusChip from '@/components/erp/ErpStatusChip.vue';

const LIST_PATH = '/sales/payment-methods';

const MANUAL_CAPTURE_OPTIONS: Array<{ title: string; value: PaymentCapabilitySupport }> = [
  { title: 'Unsupported', value: 'NONE' },
  { title: 'Full Only', value: 'FULL_ONLY' },
  { title: 'Full & Partial', value: 'PARTIAL' },
];

const REFUND_OPTIONS: Array<{ title: string; value: PaymentCapabilitySupport }> = [
  { title: 'Unsupported', value: 'NONE' },
  { title: 'Full Only', value: 'FULL_ONLY' },
  { title: 'Full & Partial', value: 'PARTIAL' },
];

const CURRENCY_OPTIONS = [
  { title: 'IDR — Indonesian Rupiah', value: 'IDR' },
  { title: 'USD — US Dollar', value: 'USD' },
  { title: 'SGD — Singapore Dollar', value: 'SGD' },
  { title: 'MYR — Malaysian Ringgit', value: 'MYR' },
  { title: 'EUR — Euro', value: 'EUR' },
  { title: 'GBP — British Pound', value: 'GBP' },
  { title: 'AUD — Australian Dollar', value: 'AUD' },
  { title: 'JPY — Japanese Yen', value: 'JPY' },
];

const route = useRoute();
const auth = useAuthStore();
const openRoute = useRouteTab();
const id = computed(() => (route.params.id && route.params.id !== 'new' ? String(route.params.id) : undefined));
const isEdit = computed(() => Boolean(id.value));
// Payment methods are shared by every company of the tenant
const canManage = computed(() => auth.isSystemAdmin);

const form = ref({
  name: '',
  code: '',
  sequence: 10 as number | null,
  isActive: true,
  primaryMethodId: null as string | null,
  supportTokenization: false,
  supportExpressCheckout: false,
  supportManualCapture: 'NONE' as PaymentCapabilitySupport,
  supportRefund: 'NONE' as PaymentCapabilitySupport,
  countryCodes: [] as string[],
  currencyCodes: [] as string[],
  providerIds: [] as string[],
});

const savedName = ref('');
const allMethods = ref<PaymentMethodDto[]>([]);
const allProviders = ref<PaymentProviderDto[]>([]);
const brandMethods = ref<PaymentMethodRef[]>([]);
const linkedProviders = ref<PaymentProviderRef[]>([]);
const activeTab = ref<'providers' | 'brands' | 'configuration'>('providers');
const loading = ref(true);
const loadError = ref<string | null>(null);
const showErrors = ref(false);

const primaryCandidates = computed(() =>
  allMethods.value.filter((m) => !m.primaryMethodId && m.id !== id.value),
);

const errors = computed(() => ({
  name: !form.value.name.trim()
    ? 'Enter the payment method name'
    : form.value.name.trim().length > 150
      ? 'At most 150 characters'
      : '',
  code: !form.value.code.trim()
    ? 'Enter the payment method code'
    : form.value.code.trim().length > 60
      ? 'At most 60 characters'
      : '',
  sequence:
    form.value.sequence === null || !Number.isInteger(form.value.sequence) || form.value.sequence < 0
      ? 'Enter a whole number, 0 or more'
      : '',
}));
const shown = (key: keyof typeof errors.value) => (showErrors.value ? errors.value[key] : '');

const recordForm = useRecordForm(form, {
  listPath: LIST_PATH,
  recordPath: (rid) => `${LIST_PATH}/${rid}`,
  canManage,
  isEdit,
  save,
});

useRecordTitle(() => savedName.value, true);

function applyMethod(m: PaymentMethodDto) {
  savedName.value = m.name;
  brandMethods.value = m.brandMethods ?? [];
  linkedProviders.value = m.providers ?? [];
  form.value = {
    name: m.name,
    code: m.code,
    sequence: m.sequence,
    isActive: m.isActive,
    primaryMethodId: m.primaryMethodId ?? null,
    supportTokenization: Boolean(m.supportTokenization),
    supportExpressCheckout: Boolean(m.supportExpressCheckout),
    supportManualCapture: m.supportManualCapture,
    supportRefund: m.supportRefund,
    countryCodes: [...(m.countryCodes ?? [])],
    currencyCodes: [...(m.currencyCodes ?? [])],
    providerIds: [...(m.providerIds ?? [])],
  };
}

onMounted(async () => {
  try {
    const [methods, providers, method] = await Promise.all([
      salesApiService.getPaymentMethods().catch(() => [] as PaymentMethodDto[]),
      salesApiService.getPaymentProviders().catch(() => [] as PaymentProviderDto[]),
      id.value ? salesApiService.getPaymentMethodById(id.value) : Promise.resolve(null),
    ]);
    allMethods.value = methods;
    allProviders.value = providers;
    if (method) {
      applyMethod(method);
      recordForm.markClean();
    }
  } catch (err) {
    loadError.value = err instanceof Error ? err.message : 'The payment method could not be loaded';
  } finally {
    loading.value = false;
  }
});

async function save() {
  showErrors.value = true;
  if (Object.values(errors.value).some(Boolean)) return;

  const f = form.value;
  const payload: CreatePaymentMethodInput = {
    name: f.name.trim(),
    code: f.code.trim().toLowerCase(),
    sequence: f.sequence ?? 10,
    isActive: f.isActive,
    primaryMethodId: f.primaryMethodId || null,
    supportTokenization: f.supportTokenization,
    supportExpressCheckout: f.supportExpressCheckout,
    supportManualCapture: f.supportManualCapture,
    supportRefund: f.supportRefund,
    countryCodes: f.countryCodes,
    currencyCodes: f.currencyCodes,
    providerIds: f.providerIds,
  };

  await recordForm.commit(async () => {
    const saved = isEdit.value
      ? await salesApiService.updatePaymentMethod(id.value!, payload)
      : await salesApiService.createPaymentMethod(payload);
    applyMethod(saved);
    return { id: saved.id, title: saved.name };
  });
}
</script>

<template>
  <div class="wp-page pa-4 pa-md-6">
    <LoadingState v-if="loading" :rows="4" :columns="3" />
    <EmptyState
      v-else-if="loadError"
      icon="mdi-alert-circle-outline"
      title="The payment method could not be loaded"
      :description="loadError"
    />

    <template v-else>
      <RecordHeader
        :title="isEdit ? savedName : 'New payment method'"
        :subtitle="isEdit ? undefined : 'Define a customer payment method, brand relationship and supported gateways.'"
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
        <v-card variant="outlined">
          <div class="pa-4 pa-md-6">
            <h2 class="wp-section-title">Method details</h2>
            <v-row>
              <v-col cols="12" md="6">
                <v-row>
                  <v-col cols="12">
                    <v-text-field
                      v-model="form.name"
                      label="Name *"
                      placeholder="e.g. QRIS, Virtual Account BCA, Visa"
                      variant="outlined"
                      density="comfortable"
                      maxlength="150"
                      hide-details="auto"
                      :error-messages="shown('name')"
                    />
                  </v-col>
                  <v-col cols="12">
                    <v-text-field
                      v-model="form.code"
                      label="Code *"
                      placeholder="e.g. qris, va_bca, visa"
                      variant="outlined"
                      density="comfortable"
                      maxlength="60"
                      hide-details="auto"
                      :error-messages="shown('code')"
                    />
                  </v-col>
                  <v-col cols="12">
                    <NumberField
                      v-model="form.sequence"
                      label="Sequence"
                      integer
                      nullable
                      :min="0"
                      :max="INT_MAX"
                      variant="outlined"
                      density="comfortable"
                      hide-details="auto"
                      :error-messages="shown('sequence')"
                    />
                  </v-col>
                </v-row>
              </v-col>

              <v-col cols="12" md="6">
                <v-row>
                  <v-col cols="12">
                    <v-autocomplete
                      v-model="form.primaryMethodId"
                      :items="primaryCandidates"
                      item-title="name"
                      item-value="id"
                      label="Primary payment method"
                      placeholder="None (Primary method)"
                      :disabled="brandMethods.length > 0"
                      clearable
                      variant="outlined"
                      density="comfortable"
                      hide-details="auto"
                    />
                  </v-col>
                  <v-col cols="12">
                    <v-autocomplete
                      v-model="form.countryCodes"
                      :items="COUNTRIES"
                      item-title="name"
                      item-value="code"
                      label="Supported countries"
                      placeholder="Leave empty for all countries..."
                      multiple
                      chips
                      closable-chips
                      variant="outlined"
                      density="comfortable"
                      hide-details="auto"
                    />
                  </v-col>
                  <v-col cols="12">
                    <v-autocomplete
                      v-model="form.currencyCodes"
                      :items="CURRENCY_OPTIONS"
                      item-title="title"
                      item-value="value"
                      label="Supported currencies"
                      placeholder="Leave empty for all currencies..."
                      multiple
                      chips
                      closable-chips
                      variant="outlined"
                      density="comfortable"
                      hide-details="auto"
                    />
                  </v-col>
                  <v-col cols="12" class="py-1">
                    <v-switch v-model="form.isActive" label="Active" color="primary" density="comfortable" hide-details />
                  </v-col>
                </v-row>
              </v-col>
            </v-row>
          </div>

          <v-divider />

          <v-tabs v-model="activeTab" density="comfortable" color="primary" class="px-4">
            <v-tab value="providers" class="text-none">Providers</v-tab>
            <v-tab v-if="!form.primaryMethodId" value="brands" class="text-none">
              Brands ({{ brandMethods.length }})
            </v-tab>
            <v-tab value="configuration" class="text-none">Configuration</v-tab>
          </v-tabs>

          <v-divider />

          <v-window v-model="activeTab" class="pa-4 pa-md-6">
            <v-window-item value="providers">
              <v-row>
                <v-col cols="12">
                  <v-autocomplete
                    v-model="form.providerIds"
                    :items="allProviders"
                    item-title="name"
                    item-value="id"
                    label="Supported payment providers"
                    placeholder="Select payment providers..."
                    multiple
                    chips
                    closable-chips
                    variant="outlined"
                    density="comfortable"
                    hide-details="auto"
                  />
                </v-col>
                <v-col v-if="linkedProviders.length" cols="12">
                  <v-table density="comfortable">
                    <thead>
                      <tr>
                        <th>Provider</th>
                        <th>Code</th>
                        <th>State</th>
                      </tr>
                    </thead>
                    <tbody>
                      <tr v-for="p in linkedProviders" :key="p.id">
                        <td>
                          <a
                            :href="`/sales/payment-providers/${p.id}`"
                            class="link"
                            @click.prevent="openRoute(`/sales/payment-providers/${p.id}`, p.name)"
                          >
                            {{ p.name }}
                          </a>
                        </td>
                        <td><code class="text-caption">{{ p.code }}</code></td>
                        <td>
                          <ErpStatusChip
                            :status="p.state === 'ENABLED' ? 'ACTIVE' : p.state === 'TEST' ? 'WAITING' : 'INACTIVE'"
                            :label="p.state === 'ENABLED' ? 'Enabled' : p.state === 'TEST' ? 'Test Mode' : 'Disabled'"
                          />
                        </td>
                      </tr>
                    </tbody>
                  </v-table>
                </v-col>
              </v-row>
            </v-window-item>

            <v-window-item v-if="!form.primaryMethodId" value="brands">
              <div v-if="brandMethods.length">
                <v-table density="comfortable">
                  <thead>
                    <tr>
                      <th>Brand name</th>
                      <th>Code</th>
                      <th>Status</th>
                    </tr>
                  </thead>
                  <tbody>
                    <tr v-for="b in brandMethods" :key="b.id">
                      <td>
                        <a
                          :href="`/sales/payment-methods/${b.id}`"
                          class="link"
                          @click.prevent="openRoute(`/sales/payment-methods/${b.id}`, b.name)"
                        >
                          {{ b.name }}
                        </a>
                      </td>
                      <td><code class="text-caption">{{ b.code }}</code></td>
                      <td>
                        <ErpStatusChip :status="b.isActive ? 'ACTIVE' : 'ARCHIVED'" />
                      </td>
                    </tr>
                  </tbody>
                </v-table>
              </div>
              <div v-else class="text-body-2 text-medium-emphasis">
                No child brands linked to this primary payment method. Create another payment method and select this one as its primary method to register card or channel brands.
              </div>
            </v-window-item>

            <v-window-item value="configuration">
              <v-row>
                <v-col cols="12" md="6">
                  <h3 class="wp-section-title">Payment form features</h3>
                  <v-row>
                    <v-col cols="12" class="py-1">
                      <v-checkbox
                        v-model="form.supportTokenization"
                        label="Support tokenization (saving payment details)"
                        color="primary"
                        density="compact"
                        hide-details
                      />
                    </v-col>
                    <v-col cols="12" class="py-1">
                      <v-checkbox
                        v-model="form.supportExpressCheckout"
                        label="Support express checkout"
                        color="primary"
                        density="compact"
                        hide-details
                      />
                    </v-col>
                  </v-row>
                </v-col>

                <v-col cols="12" md="6">
                  <h3 class="wp-section-title">Transaction operations</h3>
                  <v-row>
                    <v-col cols="12">
                      <v-autocomplete
                        v-model="form.supportManualCapture"
                        :items="MANUAL_CAPTURE_OPTIONS"
                        label="Manual capture supported"
                        variant="outlined"
                        density="comfortable"
                        hide-details="auto"
                      />
                    </v-col>
                    <v-col cols="12">
                      <v-autocomplete
                        v-model="form.supportRefund"
                        :items="REFUND_OPTIONS"
                        label="Refund supported"
                        variant="outlined"
                        density="comfortable"
                        hide-details="auto"
                      />
                    </v-col>
                  </v-row>
                </v-col>
              </v-row>
            </v-window-item>
          </v-window>
        </v-card>
      </RecordFormBody>
    </template>

    <RecordFormDialogs
      v-model:discard-open="recordForm.discardOpen.value"
      v-model:delete-open="recordForm.deleteOpen.value"
      v-model:notice="recordForm.notice.value"
      :deleting="recordForm.deleting.value"
      :delete-message="`Delete payment method &quot;${savedName}&quot;?`"
      @confirm-discard="recordForm.confirmDiscard"
      @confirm-delete="recordForm.erase(() => salesApiService.deletePaymentMethod(id!))"
    />
  </div>
</template>
