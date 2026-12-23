<script setup lang="ts">
import { computed, onMounted, ref, watch } from 'vue';
import type {
  PriceListComputePrice,
  PriceListDto,
  PriceListRuleWithParentDto,
  VariantDto,
} from '@nusa-erp/core-manifest';
import { priceListsApi } from '@/features/products/price-lists.service';
import { useAuthStore } from '@/stores/auth';
import { useModuleRegistryStore } from '@/stores/moduleRegistry';
import ConfirmDialog from '@/components/common/ConfirmDialog.vue';
import AppDatePicker from '@/components/common/AppDatePicker.vue';

const props = withDefaults(
  defineProps<{
    productId?: string;
    templateId?: string;
    productName?: string;
    baseUomSymbol?: string;
    variants?: VariantDto[];
    readonly?: boolean;
  }>(),
  {
    productId: undefined,
    templateId: undefined,
    productName: '',
    baseUomSymbol: 'Units',
    variants: () => [],
    readonly: false,
  },
);

const authStore = useAuthStore();
const registry = useModuleRegistryStore();

const canUsePriceLists = computed(
  () =>
    registry.isModuleInstalled('sales') ||
    registry.isModuleInstalled('retail') ||
    registry.isModuleInstalled('pos'),
);
const canManage = computed(
  () =>
    !props.readonly &&
    (authStore.hasPermission('products.pricelists.manage') ||
      authStore.hasPermission('sales.manage') ||
      authStore.hasPermission('retail.pricelists.manage')),
);

const rules = ref<PriceListRuleWithParentDto[]>([]);
const priceLists = ref<PriceListDto[]>([]);
const loading = ref(false);
const error = ref<string | null>(null);

const modalOpen = ref(false);
const modalLoading = ref(false);
const modalError = ref<string | null>(null);
const draft = ref({
  priceListId: null as string | null,
  variantProductId: null as string | null,
  computePrice: 'FIXED' as PriceListComputePrice,
  base: 'LIST_PRICE' as 'LIST_PRICE' | 'STANDARD_PRICE',
  fixedPrice: 0,
  discountPercent: 10,
  priceSurcharge: 0,
  minQuantity: 1,
  startDate: '',
  endDate: '',
});

const deleteDialogOpen = ref(false);
const deletingRule = ref<PriceListRuleWithParentDto | null>(null);
const deleteLoading = ref(false);

const selectedPriceList = computed(() => priceLists.value.find((p) => p.id === draft.value.priceListId) ?? null);
const currencySymbol = computed(() => {
  const code = selectedPriceList.value?.currencyCode || 'IDR';
  return code === 'IDR' ? 'Rp' : code;
});

const variantItems = computed(() => {
  const list: Array<{ value: string | null; title: string }> = [{ value: null, title: 'All variants' }];
  for (const v of props.variants ?? []) {
    const label = v.values.map((val) => val.valueName).join(', ');
    list.push({
      value: v.productId,
      title: label ? `${v.name} (${label})` : v.name,
    });
  }
  return list;
});

const companyLabel = computed(() => authStore.activeCompany?.name || 'All Companies');

async function loadRules() {
  if (!canUsePriceLists.value || (!props.productId && !props.templateId)) {
    rules.value = [];
    return;
  }
  loading.value = true;
  error.value = null;
  try {
    rules.value = await priceListsApi.getRulesForTarget({
      productId: props.productId,
      templateId: props.templateId,
    });
  } catch (err: any) {
    error.value = err?.message || 'Could not load pricelist rules';
  } finally {
    loading.value = false;
  }
}

function resetDraft(keepPriceList = false) {
  draft.value = {
    priceListId: keepPriceList ? draft.value.priceListId : (priceLists.value[0]?.id ?? null),
    variantProductId: null,
    computePrice: 'FIXED',
    base: 'LIST_PRICE',
    fixedPrice: 0,
    discountPercent: 10,
    priceSurcharge: 0,
    minQuantity: 1,
    startDate: '',
    endDate: '',
  };
}

async function openAddPriceModal() {
  modalError.value = null;
  if (priceLists.value.length === 0) {
    try {
      priceLists.value = await priceListsApi.getPriceLists();
    } catch {
      priceLists.value = [];
    }
  }
  resetDraft(false);
  modalOpen.value = true;
}

async function submitPriceRule(keepOpen: boolean) {
  if (!draft.value.priceListId) {
    modalError.value = 'Select a pricelist';
    return;
  }
  if (!draft.value.minQuantity || draft.value.minQuantity < 0.0001) {
    modalError.value = 'Minimum quantity must be greater than 0';
    return;
  }
  if (draft.value.startDate && draft.value.endDate && draft.value.endDate < draft.value.startDate) {
    modalError.value = 'End date cannot be earlier than start date';
    return;
  }

  const targetProductId = draft.value.variantProductId || (!props.templateId ? (props.productId ?? null) : null);
  const applyOn = targetProductId ? 'PRODUCT' : 'TEMPLATE';

  modalLoading.value = true;
  modalError.value = null;
  try {
    await priceListsApi.addRuleToPriceList(draft.value.priceListId, {
      applyOn,
      productId: applyOn === 'PRODUCT' ? targetProductId : null,
      templateId: applyOn === 'TEMPLATE' ? (props.templateId ?? null) : null,
      computePrice: draft.value.computePrice,
      base: draft.value.computePrice === 'FORMULA' ? draft.value.base : 'LIST_PRICE',
      minQuantity: Number(draft.value.minQuantity),
      fixedPrice: draft.value.computePrice === 'FIXED' ? Number(draft.value.fixedPrice) : null,
      discountPercent: draft.value.computePrice !== 'FIXED' ? Number(draft.value.discountPercent) : null,
      priceSurcharge: draft.value.computePrice === 'FORMULA' ? Number(draft.value.priceSurcharge) : null,
      startDate: draft.value.startDate || null,
      endDate: draft.value.endDate || null,
    });
    await loadRules();
    if (keepOpen) {
      resetDraft(true);
    } else {
      modalOpen.value = false;
    }
  } catch (err: any) {
    modalError.value = err?.message || 'Could not add pricelist rule';
  } finally {
    modalLoading.value = false;
  }
}

function promptDelete(rule: PriceListRuleWithParentDto) {
  deletingRule.value = rule;
  deleteDialogOpen.value = true;
}

async function confirmDelete() {
  if (!deletingRule.value) return;
  deleteLoading.value = true;
  try {
    await priceListsApi.deleteRuleFromPriceList(deletingRule.value.priceListId, deletingRule.value.id);
    deleteDialogOpen.value = false;
    deletingRule.value = null;
    await loadRules();
  } catch (err: any) {
    error.value = err?.message || 'Could not delete pricelist rule';
    deleteDialogOpen.value = false;
  } finally {
    deleteLoading.value = false;
  }
}

function appliedOnLabel(r: PriceListRuleWithParentDto): string {
  if (r.productName) return r.productName;
  if (r.templateName) return `${r.templateName} (All variants)`;
  if (r.categoryName) return `${r.categoryName} (Category)`;
  return 'All Products';
}

function formatRulePrice(r: PriceListRuleWithParentDto): string {
  if (r.fixedPrice !== null && r.computePrice !== 'FORMULA') {
    return `${r.currencyCode} ${Number(r.fixedPrice).toLocaleString('id-ID')}`;
  }
  if (r.computePrice === 'FORMULA') {
    const parts: string[] = [r.base === 'STANDARD_PRICE' ? 'Cost' : 'Sales Price'];
    if (r.discountPercent) parts.push(`-${Number(r.discountPercent)}%`);
    if (r.priceSurcharge) parts.push(`+${Number(r.priceSurcharge).toLocaleString('id-ID')}`);
    return parts.join(' ');
  }
  return `${Number(r.discountPercent ?? 0)}% discount`;
}

function formatValidity(r: PriceListRuleWithParentDto): string {
  if (!r.startDate && !r.endDate) return '—';
  const start = r.startDate ? r.startDate.slice(0, 10) : '...';
  const end = r.endDate ? r.endDate.slice(0, 10) : '...';
  return `${start} → ${end}`;
}

onMounted(loadRules);
watch(() => [props.productId, props.templateId], loadRules);
</script>

<template>
  <section class="wp-doc-section">
    <div v-if="error" class="mb-3">
      <v-alert type="error" variant="tonal" density="compact" closable @click:close="error = null">{{ error }}</v-alert>
    </div>

    <div class="wp-table-scroll">
      <v-table density="comfortable" class="prices-table">
        <thead>
          <tr>
            <th class="text-left">Pricelist</th>
            <th class="text-left">Applied On</th>
            <th class="text-left">Price</th>
            <th class="text-left">Min. Quantity</th>
            <th class="text-left">Validity Period</th>
            <th v-if="canManage" class="text-right" style="width: 64px" />
          </tr>
        </thead>
        <tbody>
          <tr v-for="r in rules" :key="r.id">
            <td class="text-left font-weight-medium">{{ r.priceListName }}</td>
            <td class="text-left">{{ appliedOnLabel(r) }}</td>
            <td class="text-left wp-num">{{ formatRulePrice(r) }}</td>
            <td class="text-left wp-num">{{ Number(r.minQuantity ?? 1).toLocaleString('id-ID') }}</td>
            <td class="text-left wp-muted">{{ formatValidity(r) }}</td>
            <td v-if="canManage" class="text-right">
              <v-btn
                size="x-small"
                variant="text"
                color="error"
                icon="mdi-trash-can-outline"
                aria-label="Delete rule"
                @click="promptDelete(r)"
              />
            </td>
          </tr>
          <tr v-if="!loading && rules.length === 0">
            <td :colspan="canManage ? 6 : 5" class="text-center text-medium-emphasis py-8">
              <div class="d-flex flex-column align-center justify-center ga-2">
                <v-icon icon="mdi-tag-off-outline" size="28" color="grey-lighten-1" />
                <span>No pricelist rules configured for this product yet.</span>
              </div>
            </td>
          </tr>
          <!-- Odoo-style Add a price inside table body -->
          <tr v-if="canManage" class="add-price-row">
            <td :colspan="6" class="text-left py-2">
              <v-btn
                variant="text"
                color="primary"
                size="small"
                class="text-none px-1"
                @click="openAddPriceModal"
              >
                Add a price
              </v-btn>
            </td>
          </tr>
        </tbody>
      </v-table>
    </div>

    <!-- Odoo 19 Create Pricelist Rules Wizard -->
    <v-dialog v-model="modalOpen" max-width="1000" persistent>
      <v-card>
        <v-card-title class="d-flex align-center justify-space-between pt-4 px-6">
          <span class="text-h6 font-weight-semibold">Create Pricelist Rules</span>
          <v-btn icon="mdi-close" variant="text" density="compact" aria-label="Close" @click="modalOpen = false" />
        </v-card-title>
        <v-divider />

        <v-card-text class="px-6 py-4">
          <v-alert v-if="modalError" type="error" variant="tonal" density="compact" class="mb-3" closable @click:close="modalError = null">
            {{ modalError }}
          </v-alert>

          <div class="wizard-grid">
            <!-- Row 1: Product (readonly input) | Min Qty -->
            <v-text-field
              :model-value="productName || 'Current Product'"
              label="Product"
              variant="outlined"
              density="comfortable"
              readonly
              hide-details
            />
            <v-text-field
              v-model.number="draft.minQuantity"
              type="number"
              min="0.0001"
              step="any"
              label="Min Qty *"
              variant="outlined"
              density="comfortable"
              hide-details="auto"
            />

            <!-- Row 2: Variant | Validity Period (label above date inputs, input boxes aligned flush) -->
            <v-select
              v-model="draft.variantProductId"
              :items="variantItems"
              item-title="title"
              item-value="value"
              label="Variant"
              :disabled="!templateId || (variants?.length ?? 0) === 0"
              density="comfortable"
              variant="outlined"
              hide-details="auto"
              class="align-self-end"
            />
            <div class="validity-field-wrap align-self-end">
              <div class="validity-field-label">Validity Period</div>
              <div class="d-flex ga-2">
                <AppDatePicker v-model="draft.startDate" label="Start Date" hide-details />
                <AppDatePicker v-model="draft.endDate" label="End Date" hide-details />
              </div>
            </div>

            <!-- Row 3: Only Price Type -->
            <div class="wizard-full-row">
              <div class="inline-radio-row">
                <span class="inline-radio-label">Price Type</span>
                <v-radio-group v-model="draft.computePrice" inline density="compact" hide-details class="inline-radio-group">
                  <v-radio label="Discount" value="DISCOUNT" color="primary" class="mr-3" />
                  <v-radio label="Formula" value="FORMULA" color="primary" class="mr-3" />
                  <v-radio label="Fixed Price" value="FIXED" color="primary" />
                </v-radio-group>
              </div>
            </div>

            <!-- Row 4: Fixed Price / Discount / Formula | Pricelist -->
            <div>
              <v-text-field
                v-if="draft.computePrice === 'FIXED'"
                v-model.number="draft.fixedPrice"
                type="number"
                min="0"
                step="0.01"
                label="Fixed Price *"
                :prefix="currencySymbol"
                :suffix="`per ${baseUomSymbol || 'Units'}`"
                variant="outlined"
                density="comfortable"
                hide-details="auto"
              />
              <v-text-field
                v-else-if="draft.computePrice === 'DISCOUNT'"
                v-model.number="draft.discountPercent"
                type="number"
                min="0.01"
                max="100"
                step="0.01"
                suffix="%"
                label="Discount (%) *"
                variant="outlined"
                density="comfortable"
                hide-details="auto"
              />
              <div v-else class="d-flex flex-column ga-3">
                <v-autocomplete
                  v-model="draft.base"
                  :items="[
                    { value: 'LIST_PRICE', title: 'Sales Price' },
                    { value: 'STANDARD_PRICE', title: 'Cost' },
                  ]"
                  label="Based on"
                  variant="outlined"
                  density="comfortable"
                  hide-details="auto"
                />
                <div class="d-flex ga-2">
                  <v-text-field
                    v-model.number="draft.discountPercent"
                    type="number"
                    min="-100"
                    max="100"
                    step="0.01"
                    suffix="%"
                    label="Discount (%)"
                    variant="outlined"
                    density="comfortable"
                    hide-details="auto"
                  />
                  <v-text-field
                    v-model.number="draft.priceSurcharge"
                    type="number"
                    step="0.01"
                    :prefix="currencySymbol"
                    label="Extra Fee"
                    variant="outlined"
                    density="comfortable"
                    hide-details="auto"
                  />
                </div>
              </div>
            </div>

            <v-autocomplete
              v-model="draft.priceListId"
              :items="priceLists.map((p) => ({ value: p.id, title: `${p.name} (${p.currencyCode})` }))"
              label="Pricelist *"
              variant="outlined"
              density="comfortable"
              hide-details="auto"
            />

            <!-- Row 5: Alert under Pricelist (when Fixed Price or Formula) -->
            <div v-if="draft.computePrice === 'FIXED' || draft.computePrice === 'FORMULA'" />
            <v-alert
              v-if="draft.computePrice === 'FIXED' || draft.computePrice === 'FORMULA'"
              type="info"
              variant="tonal"
              density="compact"
              border="start"
            >
              For formula or fixed pricing, the original price isn't shown in sale orders.
            </v-alert>
          </div>

          <v-divider class="my-4" />
          <section>
            <h3 class="wp-doc-section-title mb-2">COMPANY SETTINGS</h3>
            <div class="wizard-grid">
              <v-text-field
                :model-value="companyLabel"
                label="Company"
                variant="outlined"
                density="comfortable"
                readonly
                hide-details
              />
            </div>
          </section>
        </v-card-text>

        <v-divider />
        <v-card-actions class="px-6 py-3 ga-2 justify-start">
          <v-btn color="primary" variant="flat" class="text-none" :loading="modalLoading" @click="submitPriceRule(false)">
            Save &amp; Close
          </v-btn>
          <v-btn color="primary" variant="tonal" class="text-none" :loading="modalLoading" @click="submitPriceRule(true)">
            Save &amp; New
          </v-btn>
          <v-btn variant="tonal" class="text-none discard-btn" :disabled="modalLoading" @click="modalOpen = false">
            Discard
          </v-btn>
        </v-card-actions>
      </v-card>
    </v-dialog>

    <ConfirmDialog
      v-model="deleteDialogOpen"
      title="Delete pricelist rule?"
      :message="`Remove this rule from '${deletingRule?.priceListName ?? ''}'?`"
      confirm-text="Delete"
      color="error"
      icon="mdi-trash-can-outline"
      :loading="deleteLoading"
      @confirm="confirmDelete"
    />
  </section>
</template>

<style scoped>
.prices-table {
  border: 1px solid rgba(var(--v-border-color), 0.14);
  border-radius: 8px;
}

.add-price-row td {
  background: rgba(var(--v-theme-surface), 0.6);
  border-top: 1px dashed rgba(var(--v-border-color), 0.22);
}

.wizard-grid {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  column-gap: 20px;
  row-gap: 10px;
  align-items: start;
}

.wizard-full-row {
  grid-column: 1 / -1;
}

@media (max-width: 760px) {
  .wizard-grid {
    grid-template-columns: minmax(0, 1fr);
  }
}

.validity-field-wrap {
  width: 100%;
}

.validity-field-label {
  font-size: 12px;
  font-weight: 600;
  line-height: 16px;
  color: var(--erp-text-secondary);
  margin-bottom: 6px;
}

.inline-radio-row {
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  gap: 8px 16px;
  min-height: 40px;
}

.inline-radio-label {
  font-size: 14px;
  font-weight: 600;
  color: var(--erp-text-primary);
  white-space: nowrap;
}

.inline-radio-group {
  flex: 1 1 auto;
}

.discard-btn {
  background-color: #f1f5f9 !important;
  color: var(--erp-text-primary) !important;
}
</style>
