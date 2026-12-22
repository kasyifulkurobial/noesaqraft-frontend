<script setup lang="ts">
import { computed, onMounted, ref } from 'vue';
import { useRoute } from 'vue-router';
import type { CostingMethod, ProductCategoryDto, ValuationMode } from '@nusa-erp/core-manifest';
import { useProductsStore } from '@/stores/products';
import { useAuthStore } from '@/stores/auth';
import { useModuleRegistryStore } from '@/stores/moduleRegistry';
import { useRecordForm } from '@/composables/useRecordForm';
import { useRecordTitle } from '@/composables/useRecordTitle';
import RecordHeader from '@/components/common/RecordHeader.vue';
import RecordFormBody from '@/components/common/RecordFormBody.vue';
import RecordFormDialogs from '@/components/common/RecordFormDialogs.vue';
import LoadingState from '@/components/common/LoadingState.vue';
import EmptyState from '@/components/common/EmptyState.vue';

const LIST_PATH = '/products/categories';

const route = useRoute();
const auth = useAuthStore();
const productsStore = useProductsStore();
const moduleRegistry = useModuleRegistryStore();
const id = computed(() => route.params.id as string | undefined);
const isEdit = computed(() => Boolean(id.value));
const canManage = computed(() => auth.hasPermission('products.categories.manage'));

const showValuationTab = computed(
  () => moduleRegistry.isModuleInstalled('inventory') && moduleRegistry.isModuleInstalled('accounting'),
);

const costingMethodOptions = [
  { value: 'AVCO' as CostingMethod, title: 'Average Cost (AVCO) — Weighted average recalculated on goods receipt' },
  { value: 'FIFO' as CostingMethod, title: 'First-In, First-Out (FIFO) — Consumes earliest cost layers first' },
  { value: 'STANDARD' as CostingMethod, title: 'Standard Price — Fixed cost based on product cost price' },
];

const valuationModeOptions = [
  { value: 'AUTOMATED' as ValuationMode, title: 'Automated (Perpetual) — Posts STK journal entries automatically' },
  { value: 'MANUAL' as ValuationMode, title: 'Manual (Periodic) — Tracks cost layers without automatic GL entries' },
];

const form = ref({
  name: '',
  parentId: null as string | null,
  avataxCategoryId: null as string | null,
  costingMethod: 'AVCO' as CostingMethod,
  valuationMode: 'AUTOMATED' as ValuationMode,
});

const savedName = ref('');
const activeTab = ref<'valuation'>('valuation');
const loading = ref(true);
const loadError = ref<string | null>(null);
const showErrors = ref(false);

const avataxDialogOpen = ref(false);
const avataxSaving = ref(false);
const avataxError = ref<string | null>(null);
const avataxDraft = ref({ code: '', description: '' });

const parentOptions = computed(() =>
  productsStore.categories
    .filter((c) => c.id !== id.value)
    .map((c) => ({ id: c.id, title: c.completeName || c.name })),
);

const avataxOptions = computed(() =>
  productsStore.avataxCategories.map((a) => ({
    id: a.id,
    title: `[${a.code}] ${a.description}`,
  })),
);

const errors = computed(() => ({
  name: !form.value.name.trim() ? 'Enter the category name' : '',
}));
const shown = (key: keyof typeof errors.value) => (showErrors.value ? errors.value[key] : '');

const recordForm = useRecordForm(form, {
  listPath: LIST_PATH,
  recordPath: (rid) => `${LIST_PATH}/${rid}/edit`,
  canManage,
  isEdit,
  save,
});

useRecordTitle(() => savedName.value, true);

function applyCategory(cat: ProductCategoryDto) {
  savedName.value = cat.name;
  form.value = {
    name: cat.name,
    parentId: cat.parentId ?? null,
    avataxCategoryId: cat.avataxCategoryId ?? null,
    costingMethod: cat.costingMethod || 'AVCO',
    valuationMode: cat.valuationMode || 'AUTOMATED',
  };
}

onMounted(async () => {
  try {
    await Promise.all([productsStore.fetchCategories(), productsStore.fetchAvataxCategories()]);
    if (isEdit.value) {
      const cat = productsStore.categories.find((c) => c.id === id.value);
      if (!cat) throw new Error('This category was not found or was deleted.');
      applyCategory(cat);
      recordForm.markClean();
    }
  } catch (err) {
    loadError.value = err instanceof Error ? err.message : 'Could not load the category';
  } finally {
    loading.value = false;
  }
});

function openCreateAvatax() {
  avataxError.value = null;
  avataxDraft.value = { code: '', description: '' };
  avataxDialogOpen.value = true;
}

async function submitAvatax() {
  avataxError.value = null;
  if (!avataxDraft.value.code.trim() || !avataxDraft.value.description.trim()) {
    avataxError.value = 'Enter both Avatax code and description';
    return;
  }
  avataxSaving.value = true;
  const created = await productsStore.createAvataxCategory({
    code: avataxDraft.value.code.trim().toUpperCase(),
    description: avataxDraft.value.description.trim(),
  });
  avataxSaving.value = false;
  if (!created) {
    avataxError.value = productsStore.error || 'Could not create Avatax category';
    return;
  }
  form.value.avataxCategoryId = created.id;
  avataxDialogOpen.value = false;
}

async function save() {
  showErrors.value = true;
  if (Object.values(errors.value).some(Boolean)) return;

  const f = form.value;
  await recordForm.commit(async () => {
    const saved = isEdit.value
      ? await productsStore.updateCategory(id.value!, {
          name: f.name.trim(),
          parentId: f.parentId || null,
          avataxCategoryId: f.avataxCategoryId || null,
          ...(showValuationTab.value ? { costingMethod: f.costingMethod, valuationMode: f.valuationMode } : {}),
        })
      : await productsStore.createCategory({
          name: f.name.trim(),
          parentId: f.parentId || undefined,
          avataxCategoryId: f.avataxCategoryId || null,
          ...(showValuationTab.value ? { costingMethod: f.costingMethod, valuationMode: f.valuationMode } : {}),
        });
    if (!saved) {
      throw new Error(productsStore.error || 'Could not save the category');
    }
    applyCategory(saved);
    return { id: saved.id, title: saved.name };
  });
}

async function eraseCategory() {
  if (!id.value) return;
  const ok = await productsStore.deleteCategory(id.value);
  if (!ok) throw new Error(productsStore.error || 'Could not delete the category');
}
</script>

<template>
  <div class="wp-page pa-4 pa-md-6">
    <LoadingState v-if="loading" :rows="3" :columns="2" />
    <EmptyState
      v-else-if="loadError"
      icon="mdi-alert-circle-outline"
      title="The category could not be loaded"
      :description="loadError"
    />

    <template v-else>
      <RecordHeader
        :title="isEdit ? savedName : 'New product category'"
        :subtitle="isEdit ? undefined : 'Group products hierarchically and assign shared tax & valuation defaults.'"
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
            <h2 class="wp-section-title">Category details</h2>
            <v-row>
              <v-col cols="12" md="6">
                <v-text-field
                  v-model="form.name"
                  label="Category name *"
                  placeholder="e.g. All / Saleable / Office Furniture"
                  variant="outlined"
                  density="comfortable"
                  maxlength="120"
                  hide-details="auto"
                  :error-messages="shown('name')"
                />
              </v-col>
              <v-col cols="12" md="6">
                <v-autocomplete
                  v-model="form.parentId"
                  :items="parentOptions"
                  item-title="title"
                  item-value="id"
                  label="Parent category"
                  placeholder="Leave empty for a top-level category"
                  clearable
                  variant="outlined"
                  density="comfortable"
                  hide-details="auto"
                />
              </v-col>
              <v-col cols="12" md="6">
                <div class="d-flex align-start ga-2">
                  <v-autocomplete
                    v-model="form.avataxCategoryId"
                    :items="avataxOptions"
                    item-title="title"
                    item-value="id"
                    label="Avatax Category"
                    placeholder="Select an Avatax tax category template..."
                    clearable
                    variant="outlined"
                    density="comfortable"
                    hide-details="auto"
                    class="flex-grow-1"
                  />
                  <v-btn
                    v-if="!recordForm.readonly.value"
                    variant="outlined"
                    color="primary"
                    size="large"
                    class="text-none mt-1"
                    prepend-icon="mdi-plus"
                    @click="openCreateAvatax"
                  >
                    New
                  </v-btn>
                </div>
              </v-col>
            </v-row>
          </div>

          <template v-if="showValuationTab">
            <v-divider />

            <v-tabs v-model="activeTab" density="comfortable" color="primary" class="px-4">
              <v-tab value="valuation" class="text-none">Inventory Valuation</v-tab>
            </v-tabs>

            <v-divider />

            <v-window v-model="activeTab" class="pa-4 pa-md-6">
              <v-window-item value="valuation">
                <v-row>
                  <v-col cols="12" md="6">
                    <v-autocomplete
                      v-model="form.costingMethod"
                      :items="costingMethodOptions"
                      item-title="title"
                      item-value="value"
                      label="Costing method"
                      variant="outlined"
                      density="comfortable"
                      hide-details="auto"
                    />
                  </v-col>
                  <v-col cols="12" md="6">
                    <v-autocomplete
                      v-model="form.valuationMode"
                      :items="valuationModeOptions"
                      item-title="title"
                      item-value="value"
                      label="Inventory valuation"
                      variant="outlined"
                      density="comfortable"
                      hide-details="auto"
                    />
                  </v-col>
                </v-row>
              </v-window-item>
            </v-window>
          </template>
        </v-card>
      </RecordFormBody>
    </template>

    <v-dialog v-model="avataxDialogOpen" max-width="480" persistent>
      <v-card>
        <v-card-title class="d-flex align-center justify-space-between pt-4 px-6">
          <span class="text-h6">New Avatax Category</span>
          <v-btn icon="mdi-close" variant="text" density="compact" @click="avataxDialogOpen = false" />
        </v-card-title>
        <v-card-text class="px-6 py-2">
          <v-alert v-if="avataxError" type="error" variant="tonal" density="compact" class="mb-3">{{ avataxError }}</v-alert>
          <v-text-field
            v-model="avataxDraft.code"
            label="Tax Code *"
            placeholder="e.g. P0000000, SW050000"
            variant="outlined"
            density="comfortable"
            maxlength="40"
            class="mb-3"
          />
          <v-text-field
            v-model="avataxDraft.description"
            label="Description *"
            placeholder="e.g. Tangible Personal Property"
            variant="outlined"
            density="comfortable"
            maxlength="255"
          />
        </v-card-text>
        <v-card-actions class="px-6 pb-4">
          <v-spacer />
          <v-btn variant="text" class="text-none" :disabled="avataxSaving" @click="avataxDialogOpen = false">Cancel</v-btn>
          <v-btn color="primary" variant="flat" class="text-none" :loading="avataxSaving" @click="submitAvatax">Save</v-btn>
        </v-card-actions>
      </v-card>
    </v-dialog>

    <RecordFormDialogs
      v-model:discard-open="recordForm.discardOpen.value"
      v-model:delete-open="recordForm.deleteOpen.value"
      v-model:notice="recordForm.notice.value"
      :deleting="recordForm.deleting.value"
      :delete-message="`Delete category &quot;${savedName}&quot;? Categories with products or child categories cannot be deleted.`"
      @confirm-discard="recordForm.confirmDiscard"
      @confirm-delete="recordForm.erase(eraseCategory)"
    />
  </div>
</template>
