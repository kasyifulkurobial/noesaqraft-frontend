<script setup lang="ts">
import { computed, onMounted, ref } from 'vue';
import { useRoute } from 'vue-router';
import {
  type CreatePaymentProviderInput,
  type PaymentMethodDto,
  type PaymentProviderDto,
  type PaymentProviderState,
} from '@nusa-erp/core-manifest';
import { COUNTRIES } from '@/lib/geo';
import { salesApiService } from '@/features/sales/api/sales.service';
import { useAuthStore } from '@/stores/auth';
import { useRecordForm } from '@/composables/useRecordForm';
import { useRecordTitle } from '@/composables/useRecordTitle';
import RecordHeader from '@/components/common/RecordHeader.vue';
import RecordFormDialogs from '@/components/common/RecordFormDialogs.vue';
import RecordFormBody from '@/components/common/RecordFormBody.vue';
import MoneyField from '@/components/common/MoneyField.vue';
import NumberField from '@/components/common/NumberField.vue';
import { INT_MAX } from '@/components/common/number-limits';
import LoadingState from '@/components/common/LoadingState.vue';
import EmptyState from '@/components/common/EmptyState.vue';

const LIST_PATH = '/sales/payment-providers';

const PROVIDER_CODE_OPTIONS = [
  { title: 'Custom Payment Instructions', value: 'custom' },
  { title: 'Wire / Bank Transfer (Manual)', value: 'manual' },
  { title: 'Midtrans', value: 'midtrans' },
  { title: 'Xendit', value: 'xendit' },
  { title: 'Stripe', value: 'stripe' },
  { title: 'No Provider Set', value: 'none' },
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
const id = computed(() => (route.params.id && route.params.id !== 'new' ? String(route.params.id) : undefined));
const isEdit = computed(() => Boolean(id.value));
const canManage = computed(() => auth.hasPermission('sales.manage'));

const form = ref({
  name: '',
  code: 'custom',
  state: 'DISABLED' as PaymentProviderState,
  isPublished: false,
  companyId: (auth.activeCompanyId ?? null) as string | null,
  sequence: 10 as number | null,
  allowTokenization: false,
  captureManually: false,
  allowExpressCheckout: false,
  maximumAmount: null as number | null,
  countryCodes: [] as string[],
  currencyCodes: [] as string[],
  paymentMethodIds: [] as string[],
  credentials: {
    merchantId: '',
    clientKey: '',
    serverKey: '',
    apiKey: '',
    webhookSecret: '',
    bankName: '',
    accountNumber: '',
    accountHolder: '',
  } as Record<string, string>,
  preMsg: '',
  pendingMsg: 'Your payment has been processed but is waiting for approval.',
  authMsg: 'Your payment has been authorized.',
  doneMsg: 'Your payment has been processed.',
  cancelMsg: 'Your payment has been cancelled.',
});

const savedName = ref('');
const paymentMethods = ref<PaymentMethodDto[]>([]);
const activeTab = ref<'credentials' | 'configuration' | 'messages'>('credentials');
const loading = ref(true);
const loadError = ref<string | null>(null);
const showErrors = ref(false);

const companyOptions = computed(() =>
  auth.companies.map((c) => ({ id: c.companyId, name: c.companyName })),
);

const codeOptions = computed(() => {
  const known = PROVIDER_CODE_OPTIONS.some((o) => o.value === form.value.code);
  return known || !form.value.code
    ? PROVIDER_CODE_OPTIONS
    : [...PROVIDER_CODE_OPTIONS, { title: form.value.code.toUpperCase(), value: form.value.code }];
});

const statusBadge = computed(() => {
  if (form.value.state === 'ENABLED') {
    return { label: 'Enabled', color: 'var(--erp-success)', bg: 'rgba(16, 185, 129, 0.12)' };
  }
  if (form.value.state === 'TEST') {
    return { label: 'Test Mode', color: '#B45309', bg: 'rgba(245, 158, 11, 0.14)' };
  }
  return { label: 'Disabled', color: 'var(--erp-text-secondary)', bg: 'var(--erp-surface-raised)' };
});

const errors = computed(() => ({
  name: !form.value.name.trim()
    ? 'Enter the provider name'
    : form.value.name.trim().length > 150
      ? 'At most 150 characters'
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

function applyProvider(p: PaymentProviderDto) {
  savedName.value = p.name;
  const creds = p.credentials ?? {};
  form.value = {
    name: p.name,
    code: p.code || 'custom',
    state: p.state,
    isPublished: Boolean(p.isPublished),
    companyId: p.companyId ?? null,
    sequence: p.sequence,
    allowTokenization: Boolean(p.allowTokenization),
    captureManually: Boolean(p.captureManually),
    allowExpressCheckout: Boolean(p.allowExpressCheckout),
    maximumAmount: p.maximumAmount !== null ? Number(p.maximumAmount) : null,
    countryCodes: [...(p.countryCodes ?? [])],
    currencyCodes: [...(p.currencyCodes ?? [])],
    paymentMethodIds: [...(p.paymentMethodIds ?? [])],
    credentials: {
      merchantId: creds.merchantId ?? '',
      clientKey: creds.clientKey ?? '',
      serverKey: creds.serverKey ?? '',
      apiKey: creds.apiKey ?? '',
      webhookSecret: creds.webhookSecret ?? '',
      bankName: creds.bankName ?? '',
      accountNumber: creds.accountNumber ?? '',
      accountHolder: creds.accountHolder ?? '',
    },
    preMsg: p.preMsg ?? '',
    pendingMsg: p.pendingMsg ?? '',
    authMsg: p.authMsg ?? '',
    doneMsg: p.doneMsg ?? '',
    cancelMsg: p.cancelMsg ?? '',
  };
}

onMounted(async () => {
  try {
    const [methods, provider] = await Promise.all([
      salesApiService.getPaymentMethods().catch(() => [] as PaymentMethodDto[]),
      id.value ? salesApiService.getPaymentProviderById(id.value) : Promise.resolve(null),
    ]);
    paymentMethods.value = methods;
    if (provider) {
      applyProvider(provider);
      recordForm.markClean();
    }
  } catch (err) {
    loadError.value = err instanceof Error ? err.message : 'The payment provider could not be loaded';
  } finally {
    loading.value = false;
  }
});

function buildCredentialsPayload(): Record<string, string> {
  const out: Record<string, string> = {};
  for (const [k, v] of Object.entries(form.value.credentials)) {
    const trimmed = String(v ?? '').trim();
    if (trimmed) out[k] = trimmed;
  }
  return out;
}

async function save() {
  showErrors.value = true;
  if (Object.values(errors.value).some(Boolean)) return;

  const f = form.value;
  const payload: CreatePaymentProviderInput = {
    name: f.name.trim(),
    code: f.code,
    state: f.state,
    isPublished: f.isPublished,
    companyId: f.companyId || null,
    sequence: f.sequence ?? 10,
    allowTokenization: f.allowTokenization,
    captureManually: f.captureManually,
    allowExpressCheckout: f.allowExpressCheckout,
    maximumAmount: f.maximumAmount !== null && f.maximumAmount > 0 ? Number(f.maximumAmount) : null,
    countryCodes: f.countryCodes,
    currencyCodes: f.currencyCodes,
    paymentMethodIds: f.paymentMethodIds,
    credentials: buildCredentialsPayload(),
    preMsg: f.preMsg.trim() || null,
    pendingMsg: f.pendingMsg.trim() || null,
    authMsg: f.authMsg.trim() || null,
    doneMsg: f.doneMsg.trim() || null,
    cancelMsg: f.cancelMsg.trim() || null,
  };

  await recordForm.commit(async () => {
    const saved = isEdit.value
      ? await salesApiService.updatePaymentProvider(id.value!, payload)
      : await salesApiService.createPaymentProvider(payload);
    applyProvider(saved);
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
      title="The payment provider could not be loaded"
      :description="loadError"
    />

    <template v-else>
      <RecordHeader
        :title="isEdit ? savedName : 'New payment provider'"
        :subtitle="isEdit ? undefined : 'Configure gateway credentials, supported payment methods, availability and customer messages.'"
        :status="statusBadge"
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
            <h2 class="wp-section-title">Provider details</h2>
            <v-row>
              <v-col cols="12" md="6">
                <v-row>
                  <v-col cols="12">
                    <v-text-field
                      v-model="form.name"
                      label="Provider name *"
                      placeholder="e.g. Midtrans Gateway, Bank Transfer BCA"
                      variant="outlined"
                      density="comfortable"
                      maxlength="150"
                      hide-details="auto"
                      :error-messages="shown('name')"
                    />
                  </v-col>
                  <v-col cols="12">
                    <v-autocomplete
                      v-model="form.code"
                      :items="codeOptions"
                      label="Code *"
                      variant="outlined"
                      density="comfortable"
                      hide-details="auto"
                    />
                  </v-col>
                  <v-col cols="12">
                    <v-autocomplete
                      v-model="form.companyId"
                      :items="companyOptions"
                      item-title="name"
                      item-value="id"
                      label="Company"
                      placeholder="Visible to all"
                      clearable
                      variant="outlined"
                      density="comfortable"
                      hide-details="auto"
                    />
                  </v-col>
                </v-row>
              </v-col>

              <v-col cols="12" md="6">
                <v-row>
                  <v-col cols="12">
                    <div class="text-caption text-medium-emphasis mb-1">State</div>
                    <v-radio-group v-model="form.state" inline color="primary" density="comfortable" hide-details>
                      <v-radio label="Disabled" value="DISABLED" />
                      <v-radio label="Enabled" value="ENABLED" />
                      <v-radio label="Test Mode" value="TEST" />
                    </v-radio-group>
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
                  <v-col cols="12" class="py-1">
                    <v-switch
                      v-model="form.isPublished"
                      label="Published on website & customer portal"
                      color="primary"
                      density="comfortable"
                      hide-details
                    />
                  </v-col>
                </v-row>
              </v-col>
            </v-row>
          </div>

          <v-divider />

          <v-tabs v-model="activeTab" density="comfortable" color="primary" class="px-4">
            <v-tab value="credentials" class="text-none">Credentials</v-tab>
            <v-tab value="configuration" class="text-none">Configuration</v-tab>
            <v-tab value="messages" class="text-none">Messages</v-tab>
          </v-tabs>

          <v-divider />

          <v-window v-model="activeTab" class="pa-4 pa-md-6">
            <v-window-item value="credentials">
              <template v-if="form.code === 'midtrans'">
                <v-row>
                  <v-col cols="12" md="6">
                    <v-text-field
                      v-model="form.credentials.merchantId"
                      label="Merchant ID"
                      placeholder="e.g. G123456789"
                      variant="outlined"
                      density="comfortable"
                      hide-details="auto"
                    />
                  </v-col>
                  <v-col cols="12" md="6">
                    <v-text-field
                      v-model="form.credentials.clientKey"
                      label="Client Key"
                      placeholder="SB-Mid-client-..."
                      variant="outlined"
                      density="comfortable"
                      hide-details="auto"
                    />
                  </v-col>
                  <v-col cols="12" md="6">
                    <v-text-field
                      v-model="form.credentials.serverKey"
                      label="Server Key"
                      type="password"
                      placeholder="SB-Mid-server-..."
                      variant="outlined"
                      density="comfortable"
                      hide-details="auto"
                    />
                  </v-col>
                  <v-col cols="12" md="6">
                    <v-text-field
                      v-model="form.credentials.webhookSecret"
                      label="Webhook Signature Key"
                      type="password"
                      variant="outlined"
                      density="comfortable"
                      hide-details="auto"
                    />
                  </v-col>
                </v-row>
              </template>

              <template v-else-if="form.code === 'xendit' || form.code === 'stripe'">
                <v-row>
                  <v-col cols="12" md="6">
                    <v-text-field
                      v-model="form.credentials.clientKey"
                      :label="form.code === 'stripe' ? 'Publishable Key' : 'Public Key'"
                      variant="outlined"
                      density="comfortable"
                      hide-details="auto"
                    />
                  </v-col>
                  <v-col cols="12" md="6">
                    <v-text-field
                      v-model="form.credentials.apiKey"
                      :label="form.code === 'stripe' ? 'Secret Key' : 'Secret API Key'"
                      type="password"
                      variant="outlined"
                      density="comfortable"
                      hide-details="auto"
                    />
                  </v-col>
                  <v-col cols="12" md="6">
                    <v-text-field
                      v-model="form.credentials.webhookSecret"
                      :label="form.code === 'xendit' ? 'Callback Verification Token' : 'Webhook Signing Secret'"
                      type="password"
                      variant="outlined"
                      density="comfortable"
                      hide-details="auto"
                    />
                  </v-col>
                </v-row>
              </template>

              <template v-else>
                <v-row>
                  <v-col cols="12" md="4">
                    <v-text-field
                      v-model="form.credentials.bankName"
                      label="Bank / Payment Channel"
                      placeholder="e.g. Bank Central Asia (BCA)"
                      variant="outlined"
                      density="comfortable"
                      hide-details="auto"
                    />
                  </v-col>
                  <v-col cols="12" md="4">
                    <v-text-field
                      v-model="form.credentials.accountNumber"
                      label="Account Number / VA Prefix"
                      placeholder="e.g. 542-0192-881"
                      variant="outlined"
                      density="comfortable"
                      hide-details="auto"
                    />
                  </v-col>
                  <v-col cols="12" md="4">
                    <v-text-field
                      v-model="form.credentials.accountHolder"
                      label="Account Holder Name"
                      placeholder="e.g. PT Nusa Teknologi Mandiri"
                      variant="outlined"
                      density="comfortable"
                      hide-details="auto"
                    />
                  </v-col>
                </v-row>
              </template>
            </v-window-item>

            <v-window-item value="configuration">
              <v-row>
                <v-col cols="12" md="6">
                  <h3 class="wp-section-title">Payment form</h3>
                  <v-row>
                    <v-col cols="12">
                      <v-autocomplete
                        v-model="form.paymentMethodIds"
                        :items="paymentMethods"
                        item-title="name"
                        item-value="id"
                        label="Supported payment methods"
                        placeholder="Select supported methods..."
                        multiple
                        chips
                        closable-chips
                        variant="outlined"
                        density="comfortable"
                        hide-details="auto"
                      />
                    </v-col>
                    <v-col cols="12" class="py-1">
                      <v-checkbox
                        v-model="form.allowTokenization"
                        label="Allow saving payment methods (Tokenization)"
                        color="primary"
                        density="compact"
                        hide-details
                      />
                    </v-col>
                    <v-col cols="12" class="py-1">
                      <v-checkbox
                        v-model="form.captureManually"
                        label="Capture amount manually"
                        color="primary"
                        density="compact"
                        hide-details
                      />
                    </v-col>
                    <v-col cols="12" class="py-1">
                      <v-checkbox
                        v-model="form.allowExpressCheckout"
                        label="Allow express checkout"
                        color="primary"
                        density="compact"
                        hide-details
                      />
                    </v-col>
                  </v-row>
                </v-col>

                <v-col cols="12" md="6">
                  <h3 class="wp-section-title">Availability</h3>
                  <v-row>
                    <v-col cols="12">
                      <MoneyField
                        v-model="form.maximumAmount"
                        label="Maximum amount"
                        nullable
                        hint="Leave empty for no maximum transaction limit."
                        persistent-hint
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
                        label="Currencies"
                        placeholder="Leave empty for all currencies..."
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
                        v-model="form.countryCodes"
                        :items="COUNTRIES"
                        item-title="name"
                        item-value="code"
                        label="Countries"
                        placeholder="Leave empty for universal availability..."
                        multiple
                        chips
                        closable-chips
                        variant="outlined"
                        density="comfortable"
                        hide-details="auto"
                      />
                    </v-col>
                  </v-row>
                </v-col>
              </v-row>
            </v-window-item>

            <v-window-item value="messages">
              <v-row>
                <v-col cols="12">
                  <v-textarea
                    v-model="form.preMsg"
                    label="Help message"
                    placeholder="Instructions displayed when the customer selects this payment provider..."
                    rows="2"
                    auto-grow
                    variant="outlined"
                    density="comfortable"
                    hide-details="auto"
                  />
                </v-col>
                <v-col cols="12" md="6">
                  <v-textarea
                    v-model="form.pendingMsg"
                    label="Pending message"
                    rows="2"
                    auto-grow
                    variant="outlined"
                    density="comfortable"
                    hide-details="auto"
                  />
                </v-col>
                <v-col cols="12" md="6">
                  <v-textarea
                    v-model="form.authMsg"
                    label="Authorize message"
                    rows="2"
                    auto-grow
                    variant="outlined"
                    density="comfortable"
                    hide-details="auto"
                  />
                </v-col>
                <v-col cols="12" md="6">
                  <v-textarea
                    v-model="form.doneMsg"
                    label="Done message"
                    rows="2"
                    auto-grow
                    variant="outlined"
                    density="comfortable"
                    hide-details="auto"
                  />
                </v-col>
                <v-col cols="12" md="6">
                  <v-textarea
                    v-model="form.cancelMsg"
                    label="Cancelled message"
                    rows="2"
                    auto-grow
                    variant="outlined"
                    density="comfortable"
                    hide-details="auto"
                  />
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
      :delete-message="`Delete payment provider &quot;${savedName}&quot;?`"
      @confirm-discard="recordForm.confirmDiscard"
      @confirm-delete="recordForm.erase(() => salesApiService.deletePaymentProvider(id!))"
    />
  </div>
</template>
