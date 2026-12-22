<script setup lang="ts">
import { computed, onMounted, ref, watch } from 'vue';
import { useRoute } from 'vue-router';
import { CORETAX_UNIT_CODES, type UomDto } from '@nusa-erp/core-manifest';
import { useProductsStore } from '@/stores/products';
import { useAuthStore } from '@/stores/auth';
import { useRecordForm } from '@/composables/useRecordForm';
import { useRecordTitle } from '@/composables/useRecordTitle';
import RecordHeader from '@/components/common/RecordHeader.vue';
import RecordFormBody from '@/components/common/RecordFormBody.vue';
import RecordFormDialogs from '@/components/common/RecordFormDialogs.vue';
import LoadingState from '@/components/common/LoadingState.vue';
import EmptyState from '@/components/common/EmptyState.vue';

const LIST_PATH = '/products/uom';

const route = useRoute();
const auth = useAuthStore();
const productsStore = useProductsStore();
const id = computed(() => route.params.id as string | undefined);
const isEdit = computed(() => Boolean(id.value));
const canManage = computed(() => auth.hasPermission('products.uom.manage'));

const coretaxOptions = CORETAX_UNIT_CODES.map((u) => ({ code: u.code, title: `${u.code} — ${u.name}` }));

const form = ref({
  categoryId: '',
  name: '',
  symbol: '',
  conversionFactor: '1.0',
  roundingPrecision: '0.001',
  isBaseUnit: false,
  isActive: true,
  coretaxUnitCode: null as string | null,
});

const savedName = ref('');
const loading = ref(true);
const loadError = ref<string | null>(null);
const showErrors = ref(false);

const categoryOptions = computed(() => productsStore.uomCategories.map((c) => ({ id: c.id, title: c.name })));

watch(
  () => form.value.isBaseUnit,
  (base) => {
    if (base && !isEdit.value) form.value.conversionFactor = '1.0';
  },
);

const errors = computed(() => {
  const f = form.value;
  const factorNum = parseFloat(f.conversionFactor);
  return {
    categoryId: !f.categoryId ? 'Select the unit category' : '',
    name: !f.name.trim() ? 'Enter the unit name' : '',
    symbol: !f.symbol.trim() ? 'Enter the unit symbol' : '',
    conversionFactor: isNaN(factorNum) || factorNum <= 0 ? 'The conversion factor must be a number greater than zero' : '',
  };
});
const shown = (key: keyof typeof errors.value) => (showErrors.value ? errors.value[key] : '');

const recordForm = useRecordForm(form, {
  listPath: LIST_PATH,
  recordPath: (rid) => `${LIST_PATH}/${rid}/edit`,
  canManage,
  isEdit,
  save,
});

useRecordTitle(() => savedName.value, true);

function onPositiveDecimalKeydown(e: KeyboardEvent) {
  if (['Backspace', 'Delete', 'ArrowLeft', 'ArrowRight', 'Tab', 'Home', 'End', 'Enter'].includes(e.key)) return;
  if (e.ctrlKey || e.metaKey) return;
  if (!/^[0-9.]$/.test(e.key)) e.preventDefault();
}

const decimalOnly = (v: string) => (v ?? '').replace(/[^0-9.]/g, '');

function applyUom(u: UomDto) {
  savedName.value = u.name;
  form.value = {
    categoryId: u.categoryId,
    name: u.name,
    symbol: u.symbol,
    conversionFactor: u.conversionFactor,
    roundingPrecision: u.roundingPrecision,
    isBaseUnit: u.isBaseUnit,
    isActive: u.isActive,
    coretaxUnitCode: u.coretaxUnitCode,
  };
}

onMounted(async () => {
  try {
    await Promise.all([productsStore.fetchUomCategories(), productsStore.fetchUoms()]);
    if (isEdit.value) {
      const u = productsStore.uoms.find((x) => x.id === id.value);
      if (!u) throw new Error('This unit was not found or was deleted.');
      applyUom(u);
      recordForm.markClean();
    } else {
      form.value.categoryId = productsStore.uomCategories[0]?.id || '';
    }
  } catch (err) {
    loadError.value = err instanceof Error ? err.message : 'Could not load the unit';
  } finally {
    loading.value = false;
  }
});

async function save() {
  showErrors.value = true;
  if (Object.values(errors.value).some(Boolean)) return;

  const f = form.value;
  await recordForm.commit(async () => {
    const saved = isEdit.value
      ? await productsStore.updateUom(id.value!, {
          name: f.name.trim(),
          symbol: f.symbol.trim(),
          conversionFactor: f.isBaseUnit ? '1.0' : f.conversionFactor,
          roundingPrecision: f.roundingPrecision,
          isActive: f.isBaseUnit ? true : f.isActive,
          coretaxUnitCode: f.coretaxUnitCode,
        })
      : await productsStore.createUom({
          categoryId: f.categoryId,
          name: f.name.trim(),
          symbol: f.symbol.trim(),
          conversionFactor: f.conversionFactor,
          roundingPrecision: f.roundingPrecision,
          isBaseUnit: f.isBaseUnit,
          coretaxUnitCode: f.coretaxUnitCode,
        });
    if (!saved) throw new Error(productsStore.error || 'Could not save the unit');
    applyUom(saved);
    return { id: saved.id, title: saved.name };
  });
}

async function eraseUom() {
  if (!id.value) return;
  const ok = await productsStore.deleteUom(id.value);
  if (!ok) throw new Error(productsStore.error || 'Could not delete this unit');
}
</script>

<template>
  <div class="wp-page pa-4 pa-md-6">
    <LoadingState v-if="loading" :rows="4" :columns="2" />
    <EmptyState
      v-else-if="loadError"
      icon="mdi-alert-circle-outline"
      title="The unit could not be loaded"
      :description="loadError"
    />

    <template v-else>
      <RecordHeader
        :title="isEdit ? savedName : 'New unit of measure'"
        :subtitle="isEdit ? undefined : 'The conversion factor says how many base units one of this unit holds.'"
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
          <h2 class="wp-section-title">Unit details</h2>
          <v-row>
            <v-col cols="12" md="6">
              <v-row>
                <v-col cols="12">
                  <v-text-field
                    v-model="form.name"
                    label="Unit name *"
                    placeholder="e.g. Box of 12, Kilogram"
                    variant="outlined"
                    density="comfortable"
                    hide-details="auto"
                    :error-messages="shown('name')"
                  />
                </v-col>
                <v-col cols="12">
                  <v-text-field
                    v-model="form.symbol"
                    label="Symbol *"
                    placeholder="e.g. box, kg, pcs"
                    variant="outlined"
                    density="comfortable"
                    hide-details="auto"
                    :error-messages="shown('symbol')"
                  />
                </v-col>
                <v-col cols="12">
                  <v-autocomplete
                    v-model="form.categoryId"
                    :items="categoryOptions"
                    item-title="title"
                    item-value="id"
                    label="Unit category *"
                    :disabled="isEdit"
                    variant="outlined"
                    density="comfortable"
                    hide-details="auto"
                    :error-messages="shown('categoryId')"
                  />
                </v-col>
              </v-row>
            </v-col>

            <v-col cols="12" md="6">
              <v-row>
                <v-col cols="12">
                  <v-text-field
                    :model-value="form.conversionFactor"
                    label="Factor to the base unit *"
                    inputmode="decimal"
                    :disabled="isEdit && form.isBaseUnit"
                    :hint="isEdit && form.isBaseUnit ? 'Base unit factor is always 1.0' : `1 ${form.symbol || 'unit'} = ${form.conversionFactor || 'X'} base units`"
                    persistent-hint
                    variant="outlined"
                    density="comfortable"
                    hide-details="auto"
                    :error-messages="shown('conversionFactor')"
                    @keydown="onPositiveDecimalKeydown"
                    @update:model-value="(v: string) => (form.conversionFactor = decimalOnly(v))"
                  />
                </v-col>
                <v-col cols="12">
                  <v-text-field
                    :model-value="form.roundingPrecision"
                    label="Rounding precision"
                    inputmode="decimal"
                    variant="outlined"
                    density="comfortable"
                    hide-details="auto"
                    @keydown="onPositiveDecimalKeydown"
                    @update:model-value="(v: string) => (form.roundingPrecision = decimalOnly(v))"
                  />
                </v-col>
                <v-col cols="12">
                  <v-autocomplete
                    v-model="form.coretaxUnitCode"
                    :items="coretaxOptions"
                    item-title="title"
                    item-value="code"
                    label="Coretax unit code (e-Faktur)"
                    clearable
                    variant="outlined"
                    density="comfortable"
                    hide-details="auto"
                  />
                </v-col>
                <v-col cols="12" class="py-1">
                  <v-checkbox
                    v-if="!isEdit"
                    v-model="form.isBaseUnit"
                    label="Make this the base unit of the category"
                    color="primary"
                    density="compact"
                    hide-details
                  />
                  <v-switch
                    v-else-if="!form.isBaseUnit"
                    v-model="form.isActive"
                    label="Active unit of measure"
                    color="primary"
                    density="comfortable"
                    hide-details
                  />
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
      :delete-message="`Delete unit '${savedName}'? Units referenced by products or documents cannot be deleted.`"
      @confirm-discard="recordForm.confirmDiscard"
      @confirm-delete="recordForm.erase(eraseUom)"
    />
  </div>
</template>
