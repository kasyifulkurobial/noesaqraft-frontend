<script setup lang="ts">
import { computed, onMounted, ref, watch } from 'vue';
import { useRoute } from 'vue-router';
import {
  type CreateDeliveryCarrierInput,
  type DeliveryCarrierDto,
  type DeliveryRuleOperator,
  type DeliveryRuleVariable,
  type DeliveryType,
  type ProductListItemDto,
  type ProductTagDto,
} from '@nusa-erp/core-manifest';
import { COUNTRIES, getStatesForCountries } from '@/lib/geo';
import { salesApiService } from '@/features/sales/api/sales.service';
import { useAuthStore } from '@/stores/auth';
import { useRecordForm } from '@/composables/useRecordForm';
import { useRecordTitle } from '@/composables/useRecordTitle';
import RecordHeader from '@/components/common/RecordHeader.vue';
import RecordFormDialogs from '@/components/common/RecordFormDialogs.vue';
import RecordFormBody from '@/components/common/RecordFormBody.vue';
import ProductSelect from '@/components/common/ProductSelect.vue';
import MoneyField from '@/components/common/MoneyField.vue';
import NumberField from '@/components/common/NumberField.vue';
import { AMOUNT_MAX, INT_MAX } from '@/components/common/number-limits';
import LoadingState from '@/components/common/LoadingState.vue';
import EmptyState from '@/components/common/EmptyState.vue';

interface EditableRule {
  key: number;
  variable: DeliveryRuleVariable;
  operator: DeliveryRuleOperator;
  maxValue: number | null;
  listBasePrice: number | null;
  listPrice: number | null;
  variableFactor: DeliveryRuleVariable;
}

const LIST_PATH = '/sales/delivery-methods';

const PROVIDER_OPTIONS: Array<{ title: string; value: DeliveryType }> = [
  { title: 'Fixed Price', value: 'FIXED' },
  { title: 'Based on Rules', value: 'BASE_ON_RULE' },
];

const VARIABLE_OPTIONS: Array<{ title: string; value: DeliveryRuleVariable }> = [
  { title: 'Weight (kg)', value: 'WEIGHT' },
  { title: 'Volume (m³)', value: 'VOLUME' },
  { title: 'Weight * Volume', value: 'WV' },
  { title: 'Price (Rp)', value: 'PRICE' },
  { title: 'Quantity', value: 'QUANTITY' },
];

const OPERATOR_OPTIONS: Array<{ title: string; value: DeliveryRuleOperator }> = [
  { title: '=', value: 'EQ' },
  { title: '<=', value: 'LTE' },
  { title: '<', value: 'LT' },
  { title: '>=', value: 'GTE' },
  { title: '>', value: 'GT' },
];

const route = useRoute();
const auth = useAuthStore();
const id = computed(() => (route.params.id && route.params.id !== 'new' ? String(route.params.id) : undefined));
const isEdit = computed(() => Boolean(id.value));
const canManage = computed(() => auth.hasPermission('sales.manage'));

let ruleKey = 1;
const blankRule = (): EditableRule => ({
  key: ruleKey++,
  variable: 'WEIGHT',
  operator: 'LTE',
  maxValue: 5,
  listBasePrice: 0,
  listPrice: 0,
  variableFactor: 'WEIGHT',
});

const form = ref({
  name: '',
  companyId: (auth.activeCompanyId ?? null) as string | null,
  sequence: 10 as number | null,
  isActive: true,
  deliveryType: 'FIXED' as DeliveryType,
  allowCashOnDelivery: false,
  productId: null as string | null,
  productLabel: null as string | null,
  fixedPrice: 0 as number | null,
  margin: 0 as number | null,
  fixedMargin: 0 as number | null,
  freeOver: false,
  amount: 0 as number | null,
  trackingUrl: '',
  countryCodes: [] as string[],
  stateCodes: [] as string[],
  zipPrefixes: [] as string[],
  mustHaveTagIds: [] as string[],
  excludedTagIds: [] as string[],
  maxWeight: null as number | null,
  maxVolume: null as number | null,
  carrierDescription: '',
  priceRules: [] as EditableRule[],
});

const savedName = ref('');
const productTags = ref<ProductTagDto[]>([]);
const activeTab = ref<'pricing' | 'availability' | 'description'>('availability');
const loading = ref(true);
const loadError = ref<string | null>(null);
const showErrors = ref(false);

const companyOptions = computed(() =>
  auth.companies.map((c) => ({ id: c.companyId, name: c.companyName })),
);

const availableStates = computed(() => getStatesForCountries(form.value.countryCodes));

watch(
  () => form.value.countryCodes,
  (codes) => {
    const allowed = new Set(getStatesForCountries(codes).map((s) => s.code));
    if (form.value.stateCodes.some((st) => !allowed.has(st))) {
      form.value.stateCodes = form.value.stateCodes.filter((st) => allowed.has(st));
    }
  },
  { deep: true },
);

watch(
  () => form.value.deliveryType,
  (next) => {
    if (next === 'BASE_ON_RULE') {
      activeTab.value = 'pricing';
    } else if (activeTab.value === 'pricing') {
      activeTab.value = 'availability';
    }
  },
);

const errors = computed(() => {
  const f = form.value;
  return {
    name: !f.name.trim() ? 'Enter the delivery method name' : f.name.trim().length > 150 ? 'At most 150 characters' : '',
    productId: f.productId ? '' : 'Choose a delivery product',
    sequence: f.sequence === null || !Number.isInteger(f.sequence) || f.sequence < 0 ? 'Enter a whole number, 0 or more' : '',
    margin:
      f.deliveryType === 'BASE_ON_RULE' && (f.margin === null || f.margin < -100 || f.margin > 1000)
        ? 'Margin must be between -100% and 1000%'
        : '',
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

function addRule() {
  form.value.priceRules.push(blankRule());
}

function removeRule(index: number) {
  form.value.priceRules.splice(index, 1);
}

function moveRule(index: number, direction: -1 | 1) {
  const target = index + direction;
  if (target < 0 || target >= form.value.priceRules.length) return;
  const copy = [...form.value.priceRules];
  const tmp = copy[index]!;
  copy[index] = copy[target]!;
  copy[target] = tmp;
  form.value.priceRules = copy;
}

function pickProduct(productId: string | null) {
  form.value.productId = productId;
  form.value.productLabel = null;
}

function applyProduct(product: ProductListItemDto | null) {
  if (!product) return;
  form.value.productLabel = product.internalReference ? `[${product.internalReference}] ${product.name}` : product.name;
}

function applyCarrier(carrier: DeliveryCarrierDto) {
  savedName.value = carrier.name;
  form.value = {
    name: carrier.name,
    companyId: carrier.companyId ?? null,
    sequence: carrier.sequence,
    isActive: carrier.isActive,
    deliveryType: carrier.deliveryType,
    allowCashOnDelivery: Boolean(carrier.allowCashOnDelivery),
    productId: carrier.productId,
    productLabel: carrier.productSku
      ? `[${carrier.productSku}] ${carrier.productName ?? ''}`
      : (carrier.productName ?? null),
    fixedPrice: Math.round(Number(carrier.fixedPrice) || 0),
    margin: Number(carrier.margin) || 0,
    fixedMargin: Math.round(Number(carrier.fixedMargin) || 0),
    freeOver: Boolean(carrier.freeOver),
    amount: Math.round(Number(carrier.amount) || 0),
    trackingUrl: carrier.trackingUrl ?? '',
    countryCodes: [...(carrier.countryCodes ?? [])],
    stateCodes: [...(carrier.stateCodes ?? [])],
    zipPrefixes: [...(carrier.zipPrefixes ?? [])],
    mustHaveTagIds: [...(carrier.mustHaveTagIds ?? [])],
    excludedTagIds: [...(carrier.excludedTagIds ?? [])],
    maxWeight: carrier.maxWeight !== null ? Number(carrier.maxWeight) : null,
    maxVolume: carrier.maxVolume !== null ? Number(carrier.maxVolume) : null,
    carrierDescription: carrier.carrierDescription ?? '',
    priceRules: (carrier.priceRules ?? []).map((r) => ({
      key: ruleKey++,
      variable: r.variable,
      operator: r.operator,
      maxValue: Number(r.maxValue) || 0,
      listBasePrice: Math.round(Number(r.listBasePrice) || 0),
      listPrice: Math.round(Number(r.listPrice) || 0),
      variableFactor: r.variableFactor,
    })),
  };
  activeTab.value = carrier.deliveryType === 'BASE_ON_RULE' ? 'pricing' : 'availability';
}

onMounted(async () => {
  try {
    const [tags, carrier] = await Promise.all([
      salesApiService.getProductTags().catch(() => [] as ProductTagDto[]),
      id.value ? salesApiService.getDeliveryMethodById(id.value) : Promise.resolve(null),
    ]);
    productTags.value = tags;
    if (carrier) {
      applyCarrier(carrier);
      recordForm.markClean();
    }
  } catch (err) {
    loadError.value = err instanceof Error ? err.message : 'The delivery method could not be loaded';
  } finally {
    loading.value = false;
  }
});

async function save() {
  showErrors.value = true;
  if (Object.values(errors.value).some(Boolean)) return;

  const f = form.value;
  const payload: CreateDeliveryCarrierInput = {
    name: f.name.trim(),
    companyId: f.companyId || null,
    sequence: f.sequence ?? 10,
    isActive: f.isActive,
    deliveryType: f.deliveryType,
    allowCashOnDelivery: f.allowCashOnDelivery,
    productId: f.productId!,
    fixedPrice: f.deliveryType === 'FIXED' ? Number(f.fixedPrice ?? 0) : 0,
    margin: f.deliveryType === 'BASE_ON_RULE' ? Number(f.margin ?? 0) : 0,
    fixedMargin: f.deliveryType === 'BASE_ON_RULE' ? Number(f.fixedMargin ?? 0) : 0,
    freeOver: f.deliveryType === 'FIXED' ? f.freeOver : false,
    amount: f.deliveryType === 'FIXED' && f.freeOver ? Number(f.amount ?? 0) : 0,
    trackingUrl: f.trackingUrl.trim() || null,
    countryCodes: f.countryCodes,
    stateCodes: f.stateCodes,
    zipPrefixes: f.zipPrefixes,
    mustHaveTagIds: f.mustHaveTagIds,
    excludedTagIds: f.excludedTagIds,
    maxWeight: f.maxWeight,
    maxVolume: f.maxVolume,
    carrierDescription: f.carrierDescription.trim() || null,
    priceRules:
      f.deliveryType === 'BASE_ON_RULE'
        ? f.priceRules.map((r, i) => ({
            sequence: (i + 1) * 10,
            variable: r.variable,
            operator: r.operator,
            maxValue: Number(r.maxValue ?? 0),
            listBasePrice: Number(r.listBasePrice ?? 0),
            listPrice: Number(r.listPrice ?? 0),
            variableFactor: r.variableFactor,
          }))
        : [],
  };

  await recordForm.commit(async () => {
    const saved = isEdit.value
      ? await salesApiService.updateDeliveryMethod(id.value!, payload)
      : await salesApiService.createDeliveryMethod(payload);
    applyCarrier(saved);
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
      title="The delivery method could not be loaded"
      :description="loadError"
    />

    <template v-else>
      <RecordHeader
        :title="isEdit ? savedName : 'New delivery method'"
        :subtitle="isEdit ? undefined : 'Configure shipping provider rates, weight rules, destination restrictions and delivery product.'"
        :status="!form.isActive ? { label: 'Archived', color: 'var(--erp-text-secondary)', bg: 'var(--erp-surface-raised)' } : null"
        :actions="recordForm.actions.value"
      />

      <v-alert v-if="recordForm.error.value" type="error" variant="tonal" density="compact" class="mb-4" closable @click:close="recordForm.error.value = null">
        {{ recordForm.error.value }}
      </v-alert>

      <RecordFormBody :readonly="recordForm.readonly.value" @submit="save">
        <v-card variant="outlined">
          <div class="pa-4 pa-md-6">
            <h2 class="wp-section-title">Carrier details</h2>
            <v-row>
              <!-- Left column: Method identity, Provider, Company, Sequence, Active -->
              <v-col cols="12" md="6">
                <v-row>
                  <v-col cols="12">
                    <v-text-field
                      v-model="form.name"
                      label="Delivery method *"
                      placeholder="e.g. JNE Regular, Internal Fleet"
                      variant="outlined"
                      density="comfortable"
                      maxlength="150"
                      hide-details="auto"
                      :error-messages="shown('name')"
                    />
                  </v-col>
                  <v-col cols="12">
                    <v-autocomplete
                      v-model="form.deliveryType"
                      :items="PROVIDER_OPTIONS"
                      label="Provider *"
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
                    <v-switch v-model="form.isActive" label="Active" color="primary" density="comfortable" hide-details />
                  </v-col>
                </v-row>
              </v-col>

              <!-- Right column: Rates, Delivery product, Tracking link, Checkboxes cleanly grouped below -->
              <v-col cols="12" md="6">
                <v-row>
                  <template v-if="form.deliveryType === 'FIXED'">
                    <v-col cols="12">
                      <MoneyField
                        v-model="form.fixedPrice"
                        label="Fixed price"
                        variant="outlined"
                        density="comfortable"
                        hide-details="auto"
                      />
                    </v-col>
                  </template>

                  <template v-else>
                    <v-col cols="12" sm="6">
                      <NumberField
                        v-model="form.margin"
                        label="Margin on rate"
                        suffix="%"
                        :min="-100"
                        :max="1000"
                        :decimals="2"
                        nullable
                        variant="outlined"
                        density="comfortable"
                        hide-details="auto"
                        :error-messages="shown('margin')"
                      />
                    </v-col>
                    <v-col cols="12" sm="6">
                      <MoneyField
                        v-model="form.fixedMargin"
                        label="Additional margin"
                        variant="outlined"
                        density="comfortable"
                        hide-details="auto"
                      />
                    </v-col>
                  </template>

                  <v-col cols="12">
                    <div class="text-caption text-medium-emphasis mb-1">Delivery product *</div>
                    <ProductSelect
                      :model-value="form.productId"
                      :label="form.productLabel"
                      placeholder="Select shipping service product..."
                      density="comfortable"
                      hide-details="auto"
                      :error-messages="shown('productId')"
                      @update:model-value="pickProduct"
                      @update:product="applyProduct"
                    />
                  </v-col>

                  <v-col cols="12">
                    <v-text-field
                      v-model="form.trackingUrl"
                      label="Tracking link"
                      placeholder="https://carrier.example/track/<shipmenttrackingnumber>"
                      variant="outlined"
                      density="comfortable"
                      :hint="recordForm.readonly.value ? undefined : 'Use <shipmenttrackingnumber> as placeholder for tracking URL'"
                      hide-details="auto"
                    />
                  </v-col>

                  <v-col cols="12" class="py-1">
                    <v-checkbox
                      v-model="form.allowCashOnDelivery"
                      label="Cash on Delivery"
                      color="primary"
                      density="compact"
                      hide-details
                    />
                  </v-col>

                  <v-col v-if="form.deliveryType === 'FIXED'" cols="12" class="py-1">
                    <div class="d-flex align-center flex-wrap ga-3">
                      <v-checkbox
                        v-model="form.freeOver"
                        label="Free if order amount is above"
                        color="primary"
                        density="compact"
                        hide-details
                      />
                      <div v-if="form.freeOver" style="width: 190px">
                        <MoneyField
                          v-model="form.amount"
                          label="Threshold amount"
                          variant="outlined"
                          density="compact"
                          hide-details="auto"
                        />
                      </div>
                    </div>
                  </v-col>
                </v-row>
              </v-col>
            </v-row>
          </div>

          <v-divider />

          <v-tabs v-model="activeTab" density="comfortable" color="primary" class="px-4">
            <v-tab v-if="form.deliveryType === 'BASE_ON_RULE'" value="pricing">
              Pricing ({{ form.priceRules.length }})
            </v-tab>
            <v-tab value="availability">Availability</v-tab>
            <v-tab value="description">Description</v-tab>
          </v-tabs>
          <v-divider />

          <v-window v-model="activeTab" class="pa-4 pa-md-6">
            <v-window-item v-if="form.deliveryType === 'BASE_ON_RULE'" value="pricing">
              <div class="wp-table-scroll">
                <v-table density="compact" class="wp-table editor">
                  <thead>
                    <tr>
                      <th v-if="!recordForm.readonly.value" style="width: 72px">Order</th>
                      <th style="width: 160px">Condition</th>
                      <th style="width: 90px">Operator</th>
                      <th style="width: 120px">Max value</th>
                      <th style="width: 150px">Base price</th>
                      <th style="width: 150px">Price * factor</th>
                      <th style="width: 160px">Factor</th>
                      <th v-if="!recordForm.readonly.value" style="width: 48px"></th>
                    </tr>
                  </thead>
                  <tbody>
                    <tr v-for="(rule, idx) in form.priceRules" :key="rule.key">
                      <td v-if="!recordForm.readonly.value">
                        <div class="d-flex align-center">
                          <v-btn icon="mdi-arrow-up" size="x-small" variant="text" :disabled="idx === 0" @click="moveRule(idx, -1)" />
                          <v-btn icon="mdi-arrow-down" size="x-small" variant="text" :disabled="idx === form.priceRules.length - 1" @click="moveRule(idx, 1)" />
                        </div>
                      </td>
                      <td>
                        <v-autocomplete v-model="rule.variable" :items="VARIABLE_OPTIONS" variant="outlined" density="compact" hide-details />
                      </td>
                      <td>
                        <v-autocomplete v-model="rule.operator" :items="OPERATOR_OPTIONS" variant="outlined" density="compact" hide-details />
                      </td>
                      <td>
                        <NumberField v-model="rule.maxValue" nullable :min="0" :decimals="3" density="compact" hide-details />
                      </td>
                      <td>
                        <NumberField v-model="rule.listBasePrice" nullable :min="0" :max="AMOUNT_MAX" density="compact" hide-details />
                      </td>
                      <td>
                        <NumberField v-model="rule.listPrice" nullable :min="0" :max="AMOUNT_MAX" density="compact" hide-details />
                      </td>
                      <td>
                        <v-autocomplete v-model="rule.variableFactor" :items="VARIABLE_OPTIONS" variant="outlined" density="compact" hide-details />
                      </td>
                      <td v-if="!recordForm.readonly.value">
                        <v-btn icon="mdi-close" size="small" variant="text" aria-label="Remove rule" @click="removeRule(idx)" />
                      </td>
                    </tr>
                    <tr v-if="!form.priceRules.length">
                      <td :colspan="recordForm.readonly.value ? 6 : 8" class="wp-muted">
                        No pricing rules added yet. Add a weight, volume, price or quantity rule below.
                      </td>
                    </tr>
                  </tbody>
                </v-table>
              </div>

              <div v-if="!recordForm.readonly.value" class="mt-3">
                <v-btn variant="text" color="primary" size="small" class="text-none" prepend-icon="mdi-plus" @click="addRule">
                  Add a pricing rule
                </v-btn>
              </div>
            </v-window-item>

            <v-window-item value="availability">
              <p class="wp-muted mb-4">
                Filling this form allows you to make the shipping method available according to the content of the order or its destination.
              </p>
              <v-row>
                <v-col cols="12" md="6">
                  <h3 class="wp-section-title">Destination</h3>
                  <v-row>
                    <v-col cols="12">
                      <v-autocomplete
                        v-model="form.countryCodes"
                        :items="COUNTRIES"
                        item-title="name"
                        item-value="code"
                        label="Countries"
                        placeholder="Select countries..."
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
                        v-model="form.stateCodes"
                        :items="availableStates"
                        item-title="name"
                        item-value="code"
                        label="States"
                        :placeholder="form.countryCodes.length ? 'Select states/provinces...' : 'Please select a country first'"
                        :disabled="form.countryCodes.length === 0"
                        multiple
                        chips
                        closable-chips
                        variant="outlined"
                        density="comfortable"
                        hide-details="auto"
                      />
                    </v-col>
                    <v-col cols="12">
                      <v-combobox
                        v-model="form.zipPrefixes"
                        label="Zip prefixes"
                        placeholder="Type postal prefix e.g. 10, 40 and press Enter"
                        :disabled="form.countryCodes.length === 0"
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

                <v-col cols="12" md="6">
                  <h3 class="wp-section-title">Content</h3>
                  <v-row>
                    <v-col cols="12">
                      <NumberField
                        v-model="form.maxWeight"
                        label="Max weight"
                        suffix="kg"
                        nullable
                        :min="0"
                        :decimals="3"
                        variant="outlined"
                        density="comfortable"
                        hide-details="auto"
                      />
                    </v-col>
                    <v-col cols="12">
                      <NumberField
                        v-model="form.maxVolume"
                        label="Max volume"
                        suffix="m³"
                        nullable
                        :min="0"
                        :decimals="3"
                        variant="outlined"
                        density="comfortable"
                        hide-details="auto"
                      />
                    </v-col>
                    <v-col cols="12">
                      <v-autocomplete
                        v-model="form.mustHaveTagIds"
                        :items="productTags"
                        item-title="name"
                        item-value="id"
                        label="Must have tags"
                        placeholder="Select required product tags..."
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
                        v-model="form.excludedTagIds"
                        :items="productTags"
                        item-title="name"
                        item-value="id"
                        label="Excluded tags"
                        placeholder="Select excluded product tags..."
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

            <v-window-item value="description">
              <v-textarea
                v-model="form.carrierDescription"
                label="Carrier description"
                placeholder="Shipping details shown on sales quotations and order confirmation emails."
                rows="4"
                variant="outlined"
                density="comfortable"
                hide-details="auto"
              />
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
      :delete-message="`Delete delivery method &quot;${savedName}&quot;?`"
      @confirm-discard="recordForm.confirmDiscard"
      @confirm-delete="recordForm.erase(() => salesApiService.deleteDeliveryMethod(id!))"
    />
  </div>
</template>
