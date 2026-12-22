<script setup lang="ts">
import { computed, onMounted, ref } from 'vue';
import { useRoute } from 'vue-router';
import type { CreateProductComboInput, ProductListItemDto } from '@nusa-erp/core-manifest';
import { salesApiService } from '@/features/sales/api/sales.service';
import { useAuthStore } from '@/stores/auth';
import { useRecordForm } from '@/composables/useRecordForm';
import { useRecordTitle } from '@/composables/useRecordTitle';
import RecordHeader from '@/components/common/RecordHeader.vue';
import RecordFormDialogs from '@/components/common/RecordFormDialogs.vue';
import RecordFormBody from '@/components/common/RecordFormBody.vue';
import ProductSelect from '@/components/common/ProductSelect.vue';
import NumberField from '@/components/common/NumberField.vue';
import { AMOUNT_MAX, INT_MAX } from '@/components/common/number-limits';
import LoadingState from '@/components/common/LoadingState.vue';
import EmptyState from '@/components/common/EmptyState.vue';

interface EditableComboItem {
  key: number;
  productId: string | null;
  productLabel: string | null;
  originalPrice: number;
  extraPrice: number | null;
}

const LIST_PATH = '/sales/combo-choices';
const route = useRoute();
const auth = useAuthStore();
const id = computed(() => (route.params.id && route.params.id !== 'new' ? String(route.params.id) : undefined));
const isEdit = computed(() => Boolean(id.value));
const canManage = computed(() => auth.hasPermission('sales.manage'));

let rowKey = 1;
const blankItem = (): EditableComboItem => ({
  key: rowKey++,
  productId: null,
  productLabel: null,
  originalPrice: 0,
  extraPrice: 0,
});

const form = ref({
  name: '',
  companyId: (auth.activeCompanyId ?? null) as string | null,
  sequence: 10 as number | null,
  isActive: true,
  items: [] as EditableComboItem[],
});

const savedName = ref('');
const activeTab = ref<'options'>('options');
const loading = ref(true);
const loadError = ref<string | null>(null);
const showErrors = ref(false);

const companyOptions = computed(() =>
  auth.companies.map((c) => ({ id: c.companyId, name: c.companyName })),
);

const basePricePreview = computed(() => {
  const prices = form.value.items.filter((i) => i.productId).map((i) => i.originalPrice);
  return prices.length ? Math.min(...prices) : 0;
});

const itemsProblem = computed(() => {
  if (form.value.items.length === 0) return 'Add at least 1 product option.';
  const seen = new Set<string>();
  for (let i = 0; i < form.value.items.length; i++) {
    const item = form.value.items[i]!;
    if (!item.productId) return `Option ${i + 1}: choose a product.`;
    if (seen.has(item.productId)) return `Option ${i + 1}: duplicate product is not allowed in the same combo.`;
    seen.add(item.productId);
  }
  return '';
});

const errors = computed(() => ({
  name: form.value.name.trim() ? '' : 'Enter the combo choice name',
  sequence: form.value.sequence === null || !Number.isInteger(form.value.sequence) || form.value.sequence < 0 ? 'Enter a whole number, 0 or more' : '',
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

function addOption() {
  form.value.items.push(blankItem());
}

function removeOption(idx: number) {
  form.value.items.splice(idx, 1);
}

function moveOption(idx: number, dir: -1 | 1) {
  const target = idx + dir;
  if (target < 0 || target >= form.value.items.length) return;
  const copy = [...form.value.items];
  const tmp = copy[idx]!;
  copy[idx] = copy[target]!;
  copy[target] = tmp;
  form.value.items = copy;
}

function pickProduct(item: EditableComboItem, pid: string | null) {
  item.productId = pid;
  item.productLabel = null;
}

function applyProduct(item: EditableComboItem, prod: ProductListItemDto | null) {
  if (!prod) {
    item.originalPrice = 0;
    return;
  }
  item.productLabel = prod.internalReference ? `[${prod.internalReference}] ${prod.name}` : prod.name;
  item.originalPrice = Number(prod.salePrice) || 0;
}

const formatMoney = (n: number) => `Rp ${(n || 0).toLocaleString('id-ID')}`;

onMounted(async () => {
  try {
    if (id.value) {
      const data = await salesApiService.getComboChoiceById(id.value);
      savedName.value = data.name;
      form.value = {
        name: data.name,
        companyId: data.companyId ?? null,
        sequence: data.sequence,
        isActive: data.isActive,
        items: (data.items ?? []).map((it) => ({
          key: rowKey++,
          productId: it.productId,
          productLabel: it.productSku ? `[${it.productSku}] ${it.productName ?? ''}` : (it.productName ?? null),
          originalPrice: Number(it.originalPrice) || 0,
          extraPrice: Math.round(Number(it.extraPrice) || 0),
        })),
      };
      recordForm.markClean();
    }
  } catch (err) {
    loadError.value = err instanceof Error ? err.message : 'The combo choice could not be loaded';
  } finally {
    loading.value = false;
  }
});

async function save() {
  showErrors.value = true;
  if (Object.values(errors.value).some(Boolean) || itemsProblem.value) return;

  const f = form.value;
  const payload: CreateProductComboInput = {
    name: f.name.trim(),
    companyId: f.companyId || null,
    sequence: f.sequence ?? 10,
    isActive: f.isActive,
    items: f.items.map((it, idx) => ({
      sequence: (idx + 1) * 10,
      productId: it.productId!,
      extraPrice: Number(it.extraPrice ?? 0),
    })),
  };

  await recordForm.commit(async () => {
    const saved = isEdit.value
      ? await salesApiService.updateComboChoice(id.value!, payload)
      : await salesApiService.createComboChoice(payload);
    savedName.value = saved.name;
    return { id: saved.id, title: saved.name };
  });
}
</script>

<template>
  <div class="wp-page pa-4 pa-md-6">
    <LoadingState v-if="loading" :rows="3" :columns="3" />
    <EmptyState v-else-if="loadError" icon="mdi-alert-circle-outline" title="The combo choice could not be loaded" :description="loadError" />

    <template v-else>
      <RecordHeader
        :title="isEdit ? savedName : 'New combo choice'"
        :subtitle="isEdit ? undefined : 'Group alternative products that customers can choose from, with optional extra prices.'"
        :status="!form.isActive ? { label: 'Archived', color: 'var(--erp-text-secondary)', bg: 'var(--erp-surface-raised)' } : null"
        :actions="recordForm.actions.value"
      />

      <v-alert v-if="recordForm.error.value" type="error" variant="tonal" density="compact" class="mb-4" closable @click:close="recordForm.error.value = null">
        {{ recordForm.error.value }}
      </v-alert>

      <RecordFormBody :readonly="recordForm.readonly.value" @submit="save">
        <v-card variant="outlined">
          <div class="pa-4 pa-md-6">
            <h2 class="wp-section-title">Combo choice details</h2>
            <v-row>
              <v-col cols="12" md="6">
                <v-row>
                  <v-col cols="12">
                    <v-text-field
                      v-model="form.name"
                      label="Combo choice *"
                      placeholder="e.g. Desk Add-on Choice / Beverage Option"
                      variant="outlined"
                      density="comfortable"
                      maxlength="150"
                      hide-details="auto"
                      :error-messages="shown('name')"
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
                  <v-col cols="12" sm="6">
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
                  <v-col cols="12" sm="6">
                    <v-text-field
                      :model-value="formatMoney(basePricePreview)"
                      label="Combo price (min)"
                      variant="outlined"
                      density="comfortable"
                      readonly
                      hide-details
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
            <v-tab value="options">Options ({{ form.items.length }})</v-tab>
          </v-tabs>
          <v-divider />

          <v-window v-model="activeTab" class="pa-4 pa-md-6">
            <v-window-item value="options">
              <div class="wp-table-scroll">
                <v-table density="compact" class="wp-table editor">
                  <thead>
                    <tr>
                      <th v-if="!recordForm.readonly.value" style="width: 72px">Order</th>
                      <th>Options (Product)</th>
                      <th style="width: 170px">Original price</th>
                      <th style="width: 170px">Extra price</th>
                      <th v-if="!recordForm.readonly.value" style="width: 48px"></th>
                    </tr>
                  </thead>
                  <tbody>
                    <tr v-for="(item, idx) in form.items" :key="item.key">
                      <td v-if="!recordForm.readonly.value">
                        <div class="d-flex align-center">
                          <v-btn icon="mdi-arrow-up" size="x-small" variant="text" :disabled="idx === 0" @click="moveOption(idx, -1)" />
                          <v-btn icon="mdi-arrow-down" size="x-small" variant="text" :disabled="idx === form.items.length - 1" @click="moveOption(idx, 1)" />
                        </div>
                      </td>
                      <td>
                        <ProductSelect
                          :model-value="item.productId"
                          :label="item.productLabel"
                          placeholder="Select product option..."
                          density="compact"
                          hide-details="auto"
                          @update:model-value="pickProduct(item, $event)"
                          @update:product="applyProduct(item, $event)"
                        />
                      </td>
                      <td><span class="wp-num">{{ formatMoney(item.originalPrice) }}</span></td>
                      <td>
                        <NumberField v-model="item.extraPrice" nullable :min="0" :max="AMOUNT_MAX" density="compact" hide-details />
                      </td>
                      <td v-if="!recordForm.readonly.value">
                        <v-btn icon="mdi-close" size="small" variant="text" aria-label="Remove option" @click="removeOption(idx)" />
                      </td>
                    </tr>
                    <tr v-if="!form.items.length">
                      <td :colspan="recordForm.readonly.value ? 3 : 5" class="wp-muted">No product options added yet.</td>
                    </tr>
                  </tbody>
                </v-table>
              </div>

              <p v-if="showErrors && itemsProblem" class="text-body-2 text-error mt-3">{{ itemsProblem }}</p>

              <div v-if="!recordForm.readonly.value" class="mt-3">
                <v-btn variant="text" color="primary" size="small" class="text-none" prepend-icon="mdi-plus" @click="addOption">
                  Add an option
                </v-btn>
              </div>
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
      :delete-message="`Delete combo choice &quot;${savedName}&quot;?`"
      @confirm-discard="recordForm.confirmDiscard"
      @confirm-delete="recordForm.erase(() => salesApiService.deleteComboChoice(id!))"
    />
  </div>
</template>
