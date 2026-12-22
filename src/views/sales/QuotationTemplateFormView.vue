<script setup lang="ts">
import { computed, onMounted, ref } from 'vue';
import { useRoute } from 'vue-router';
import type { CreateQuotationTemplateInput, ProductListItemDto, QuotationTemplateLineDto, SalesOrderLineType } from '@nusa-erp/core-manifest';
import { salesApiService } from '@/features/sales/api/sales.service';
import { useProductsStore } from '@/stores/products';
import { useAuthStore } from '@/stores/auth';
import { useRecordForm } from '@/composables/useRecordForm';
import { useRecordTitle } from '@/composables/useRecordTitle';
import RecordHeader from '@/components/common/RecordHeader.vue';
import RecordFormDialogs from '@/components/common/RecordFormDialogs.vue';
import RecordFormBody from '@/components/common/RecordFormBody.vue';
import ProductSelect from '@/components/common/ProductSelect.vue';
import NumberField from '@/components/common/NumberField.vue';
import { AMOUNT_MAX, QUANTITY_DECIMALS, QUANTITY_MAX } from '@/components/common/number-limits';
import LoadingState from '@/components/common/LoadingState.vue';
import EmptyState from '@/components/common/EmptyState.vue';

const LIST_PATH = '/sales/quotation-templates';
const MAX_VALIDITY_DAYS = 3650;
const lineTypeOptions = [
  { title: 'Product', value: 'PRODUCT' },
  { title: 'Section', value: 'SECTION' },
  { title: 'Note', value: 'NOTE' },
];

interface TemplateLineRow {
  key: number;
  lineType: SalesOrderLineType;
  productId: string | null;
  /** The product name a saved line carries, so the picker shows it without another request */
  productLabel: string | null;
  name: string;
  quantity: number | null;
  uomId: string | null;
  unitPrice: number | null;
  discountPercent: number | null;
  isOptional: boolean;
}

const route = useRoute();
const auth = useAuthStore();
const productsStore = useProductsStore();
const id = computed(() => route.params.id as string | undefined);
const isEdit = computed(() => Boolean(id.value));
const canManage = computed(() => auth.hasPermission('sales.manage'));

let nextKey = 1;
const blankLine = (lineType: SalesOrderLineType): TemplateLineRow => ({
  key: nextKey++,
  lineType,
  productId: null,
  productLabel: null,
  name: '',
  quantity: lineType === 'PRODUCT' ? 1 : null,
  uomId: null,
  unitPrice: lineType === 'PRODUCT' ? 0 : null,
  discountPercent: 0,
  isOptional: false,
});

const form = ref({
  name: '',
  validityDays: 30 as number | null,
  isActive: true,
  notes: '',
  termsAndConditions: '',
  lines: [] as TemplateLineRow[],
});
const activeTab = ref<'lines' | 'terms'>('lines');
const savedName = ref('');
const loading = ref(true);
const loadError = ref<string | null>(null);
const showErrors = ref(false);
const uomOptions = computed(() => productsStore.uoms.map((u) => ({ id: u.id, displayName: `${u.name} (${u.symbol})` })));

const fieldErrors = computed(() => {
  const name = form.value.name.trim();
  const days = form.value.validityDays;
  return {
    name: !name ? 'Enter the template name' : name.length > 200 ? 'The name can have at most 200 characters' : '',
    validityDays: days !== null && Number.isInteger(days) && days >= 1 && days <= MAX_VALIDITY_DAYS ? '' : `Enter a whole number of days from 1 to ${MAX_VALIDITY_DAYS}`,
  };
});

function lineError(l: TemplateLineRow): string {
  if (l.lineType === 'PRODUCT') {
    if (!l.productId) return 'Choose a product or remove the empty line';
    if (l.quantity === null || l.quantity <= 0) return 'Enter a quantity above 0';
    if (l.unitPrice === null || l.unitPrice < 0) return 'The unit price cannot be negative';
    if (l.discountPercent === null || l.discountPercent < 0 || l.discountPercent > 100) return 'The discount must be between 0 and 100';
    return '';
  }
  return l.name.trim() ? '' : `Enter the ${l.lineType === 'SECTION' ? 'section title' : 'note'} or remove the empty line`;
}
const linesProblem = computed(() => form.value.lines.map((l, i) => ({ i, message: lineError(l) })).find((x) => x.message));

const recordForm = useRecordForm(form, {
  listPath: LIST_PATH,
  recordPath: (rid) => `${LIST_PATH}/${rid}`,
  canManage,
  isEdit,
  save,
});

useRecordTitle(() => savedName.value, true);

function addLine(type: SalesOrderLineType) {
  form.value.lines.push(blankLine(type));
}

function removeLine(index: number) {
  form.value.lines.splice(index, 1);
}

function pickProduct(line: TemplateLineRow, productId: string | null) {
  line.productId = productId;
  line.productLabel = null;
}

/** A newly picked product presets the description, unit price and unit of the line */
function applyProduct(line: TemplateLineRow, product: ProductListItemDto | null) {
  if (!product) return;
  if (!line.name.trim()) line.name = product.name;
  line.unitPrice = product.salePrice ? Number(product.salePrice) : 0;
  line.uomId = product.baseUomId || line.uomId;
}

onMounted(async () => {
  try {
    if (!productsStore.uoms.length) await productsStore.fetchUoms();
    if (id.value) {
      const data = await salesApiService.getQuotationTemplateById(id.value);
      const lines: QuotationTemplateLineDto[] = data.lines ?? [];
      savedName.value = data.name;
      form.value = {
        name: data.name,
        validityDays: data.validityDays,
        isActive: data.isActive,
        notes: data.notes ?? '',
        termsAndConditions: data.termsAndConditions ?? '',
        lines: lines.map((l) => ({
          key: nextKey++,
          lineType: l.lineType || 'PRODUCT',
          productId: l.productId,
          productLabel: l.productId ? (l.productSku ? `[${l.productSku}] ${l.productName ?? l.name}` : (l.productName ?? l.name)) : null,
          name: l.name,
          quantity: l.lineType === 'PRODUCT' ? Number(l.quantity) : null,
          uomId: l.uomId,
          unitPrice: l.unitPrice === null ? null : Number(l.unitPrice),
          discountPercent: Number(l.discountPercent) || 0,
          isOptional: Boolean(l.isOptional),
        })),
      };
      recordForm.markClean();
    }
  } catch (err) {
    loadError.value = err instanceof Error ? err.message : 'The quotation template could not be loaded';
  } finally {
    loading.value = false;
  }
});

async function save() {
  showErrors.value = true;
  if (Object.values(fieldErrors.value).some(Boolean)) return;
  if (linesProblem.value) {
    activeTab.value = 'lines';
    return;
  }
  const f = form.value;
  const payload: CreateQuotationTemplateInput = {
    name: f.name.trim(),
    validityDays: f.validityDays!,
    notes: f.notes.trim() || null,
    termsAndConditions: f.termsAndConditions.trim() || null,
    isActive: f.isActive,
    lines: f.lines.map((l, i) => ({
      sequence: i + 1,
      lineType: l.lineType,
      productId: l.lineType === 'PRODUCT' ? l.productId : null,
      name: l.name.trim(),
      quantity: l.lineType === 'PRODUCT' ? l.quantity! : 0,
      uomId: l.lineType === 'PRODUCT' ? l.uomId : null,
      unitPrice: l.lineType === 'PRODUCT' ? l.unitPrice : null,
      discountPercent: l.lineType === 'PRODUCT' ? l.discountPercent! : 0,
      isOptional: l.lineType === 'PRODUCT' && l.isOptional,
    })),
  };
  await recordForm.commit(async () => {
    const saved = isEdit.value
      ? await salesApiService.updateQuotationTemplate(id.value!, payload)
      : await salesApiService.createQuotationTemplate(payload);
    savedName.value = saved.name;
    return { id: saved.id, title: saved.name };
  });
}
</script>

<template>
  <div class="wp-page pa-4 pa-md-6">
    <LoadingState v-if="loading" :rows="4" :columns="3" />
    <EmptyState v-else-if="loadError" icon="mdi-alert-circle-outline" title="The quotation template could not be loaded" :description="loadError" />

    <template v-else>
      <RecordHeader
        :title="isEdit ? savedName : 'New quotation template'"
        :subtitle="isEdit ? undefined : 'Preset lines, validity and terms for new quotations.'"
        :actions="recordForm.actions.value"
      />

      <v-alert v-if="recordForm.error.value" type="error" variant="tonal" density="compact" class="mb-4" closable @click:close="recordForm.error.value = null">
        {{ recordForm.error.value }}
      </v-alert>

      <RecordFormBody :readonly="recordForm.readonly.value" @submit="save">
        <v-card variant="outlined" class="pa-4 mb-4">
          <h2 class="wp-section-title">Template details</h2>
          <div class="wp-form-grid">
            <v-text-field
              v-model="form.name"
              label="Template name *"
              placeholder="e.g. Standard service package"
              variant="outlined"
              density="comfortable"
              maxlength="200"
              :error-messages="showErrors ? fieldErrors.name : ''"
            />
            <NumberField
              v-model="form.validityDays"
              label="Quotation validity (days) *"
              integer
              nullable
              :min="1"
              :max="MAX_VALIDITY_DAYS"
              hint="Days before a quotation made from this template expires"
              persistent-hint
              :error-messages="showErrors ? fieldErrors.validityDays : ''"
            />
            <v-switch v-model="form.isActive" label="Active (available when creating a quotation)" color="primary" density="comfortable" hide-details />
          </div>
        </v-card>

        <v-card variant="outlined" class="pa-4 mb-4">
          <v-tabs v-model="activeTab" density="compact" color="primary" class="mb-4">
            <v-tab value="lines" class="text-none">Lines ({{ form.lines.length }})</v-tab>
            <v-tab value="terms" class="text-none">Notes and terms</v-tab>
          </v-tabs>

          <v-window v-model="activeTab">
            <v-window-item value="lines">
              <div class="wp-table-scroll">
                <v-table class="wp-table editor">
                  <thead>
                    <tr>
                      <th style="width: 130px">Type</th>
                      <th style="min-width: 220px">Product</th>
                      <th style="min-width: 200px">Description</th>
                      <th style="width: 100px">Qty</th>
                      <th style="width: 150px">Unit</th>
                      <th style="width: 130px">Unit price</th>
                      <th style="width: 90px">Disc %</th>
                      <th style="width: 80px">Optional</th>
                      <th style="width: 48px"><span class="sr-only">Remove</span></th>
                    </tr>
                  </thead>
                  <tbody>
                    <tr v-for="(line, idx) in form.lines" :key="line.key" :class="{ 'is-section': line.lineType === 'SECTION' }">
                      <td>
                        <v-select v-model="line.lineType" :items="lineTypeOptions" variant="outlined" density="compact" hide-details aria-label="Line type" />
                      </td>
                      <template v-if="line.lineType === 'PRODUCT'">
                        <td>
                          <ProductSelect
                            :model-value="line.productId"
                            :label="line.productLabel"
                            usage="sale"
                            placeholder="Choose a product"
                            variant="outlined"
                            density="compact"
                            hide-details="auto"
                            aria-label="Product"
                            :error-messages="showErrors && !line.productId ? 'Choose a product or remove the empty line' : ''"
                            @update:model-value="pickProduct(line, $event)"
                            @update:product="applyProduct(line, $event)"
                          />
                        </td>
                        <td><v-text-field v-model="line.name" placeholder="Description" variant="outlined" density="compact" hide-details aria-label="Description" /></td>
                        <td><NumberField v-model="line.quantity" nullable :min="0.0001" :max="QUANTITY_MAX" :decimals="QUANTITY_DECIMALS" density="compact" hide-details aria-label="Quantity" /></td>
                        <td>
                          <v-select v-model="line.uomId" :items="uomOptions" item-title="displayName" item-value="id" variant="outlined" density="compact" hide-details aria-label="Unit of measure" />
                        </td>
                        <td><NumberField v-model="line.unitPrice" nullable :min="0" :max="AMOUNT_MAX" density="compact" hide-details aria-label="Unit price" /></td>
                        <td><NumberField v-model="line.discountPercent" nullable :min="0" :max="100" density="compact" hide-details aria-label="Discount percent" /></td>
                        <td><v-checkbox v-model="line.isOptional" density="compact" hide-details aria-label="Optional product" /></td>
                      </template>
                      <template v-else>
                        <td colspan="7">
                          <v-text-field
                            v-model="line.name"
                            :placeholder="line.lineType === 'SECTION' ? 'Section title' : 'Note'"
                            variant="outlined"
                            density="compact"
                            hide-details="auto"
                            :aria-label="line.lineType === 'SECTION' ? 'Section title' : 'Note'"
                            :error-messages="showErrors && !line.name.trim() ? lineError(line) : ''"
                          />
                        </td>
                      </template>
                      <td>
                        <v-btn v-if="!recordForm.readonly.value" icon="mdi-close" size="small" variant="text" aria-label="Remove line" @click="removeLine(idx)" />
                      </td>
                    </tr>
                    <tr v-if="!form.lines.length">
                      <td colspan="9" class="wp-muted">No lines yet. A template without lines only presets validity, notes and terms.</td>
                    </tr>
                  </tbody>
                </v-table>
              </div>

              <p v-if="showErrors && linesProblem" class="lines-problem mt-3" role="alert">
                <v-icon icon="mdi-alert-circle-outline" size="16" class="mr-1" />Line {{ linesProblem.i + 1 }}: {{ linesProblem.message }}
              </p>

              <div v-if="!recordForm.readonly.value" class="d-flex flex-wrap gap-2 mt-3">
                <v-btn variant="text" color="primary" size="small" class="text-none" prepend-icon="mdi-plus" @click="addLine('PRODUCT')">Add a product</v-btn>
                <v-btn variant="text" color="primary" size="small" class="text-none" prepend-icon="mdi-format-title" @click="addLine('SECTION')">Add a section</v-btn>
                <v-btn variant="text" color="primary" size="small" class="text-none" prepend-icon="mdi-note-text-outline" @click="addLine('NOTE')">Add a note</v-btn>
              </div>
            </v-window-item>

            <v-window-item value="terms">
              <v-textarea
                v-model="form.notes"
                label="Preset notes"
                placeholder="Notes copied to quotations made from this template"
                rows="3"
                variant="outlined"
                density="comfortable"
              />
              <v-textarea
                v-model="form.termsAndConditions"
                label="Preset terms and conditions"
                placeholder="Warranty, delivery time or payment terms"
                rows="4"
                variant="outlined"
                density="comfortable"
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
      :delete-message="`Delete the quotation template &quot;${savedName}&quot;? This cannot be undone.`"
      @confirm-discard="recordForm.confirmDiscard"
      @confirm-delete="recordForm.erase(() => salesApiService.deleteQuotationTemplate(id!))"
    />
  </div>
</template>

<style scoped>
.editor {
  --wp-min-width: 980px;
  --wp-th-pad: 6px 8px;
  --wp-td-pad: 6px 8px;
}
.is-section > td {
  background-color: var(--erp-surface-raised);
}
.lines-problem {
  display: flex;
  align-items: center;
  margin: 0;
  font-size: 13px;
  color: var(--erp-status-error);
}
.sr-only {
  position: absolute;
  width: 1px;
  height: 1px;
  margin: -1px;
  overflow: hidden;
  clip: rect(0, 0, 0, 0);
}
</style>
