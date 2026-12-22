<script setup lang="ts">
import { ref, computed, onMounted, watch } from 'vue';
import type { UomDto, UomConversionResultDto } from '@nusa-erp/core-manifest';
import { useProductsStore } from '@/stores/products';
import { useAuthStore } from '@/stores/auth';
import { useTabNavigation } from '@/composables/useTabNavigation';
import { exportRowsToCsv, useListBulkActions } from '@/composables/useListBulkActions';
import PageHeader from '@/components/common/PageHeader.vue';
import DataTable, { type DataTableColumn } from '@/components/common/DataTable.vue';
import BulkSelectionBar from '@/components/common/BulkSelectionBar.vue';
import ErpStatusChip from '@/components/erp/ErpStatusChip.vue';
import SearchField from '@/components/fragments/SearchField.vue';
import FilterToolbar, { type FilterOption } from '@/components/fragments/FilterToolbar.vue';

const productsStore = useProductsStore();
const authStore = useAuthStore();
const open = useTabNavigation('products');

const canManage = computed(() => authStore.hasPermission('products.uom.manage'));

const loading = ref(false);
const categoryFilter = ref('all');
const search = ref('');
const page = ref(1);
const limit = ref(20);
const selected = ref<string[]>([]);
const bulk = useListBulkActions();

// New UoM Category dialog
const isNewCategoryOpen = ref(false);
const newCategoryName = ref('');
const newCategoryError = ref<string | null>(null);

async function submitNewCategory() {
  newCategoryError.value = null;
  if (!newCategoryName.value.trim()) {
    newCategoryError.value = 'Enter a category name';
    return;
  }
  const created = await productsStore.createUomCategory(newCategoryName.value.trim());
  if (!created) {
    newCategoryError.value = productsStore.error || 'Could not create unit category';
    return;
  }
  newCategoryName.value = '';
  isNewCategoryOpen.value = false;
}

const filterOptions = computed<FilterOption[]>(() => [
  { id: 'all', label: 'All', badge: productsStore.uoms.length },
  ...productsStore.uomCategories.map((c) => ({
    id: c.id,
    label: c.name,
    badge: productsStore.uoms.filter((u) => u.categoryId === c.id).length,
  })),
]);

const columns: DataTableColumn[] = [
  { key: 'name', label: 'Unit name' },
  { key: 'symbol', label: 'Symbol', width: '100px' },
  { key: 'categoryName', label: 'Category', width: '150px' },
  { key: 'isBaseUnit', label: 'Role', width: '140px' },
  { key: 'conversionFactor', label: 'Factor to the base unit' },
  { key: 'roundingPrecision', label: 'Precision', width: '110px' },
  { key: 'isActive', label: 'Status', width: '110px' },
];

const baseSymbolByCategory = computed(() => {
  const map: Record<string, string> = {};
  for (const u of productsStore.uoms) if (u.isBaseUnit) map[u.categoryId] = u.symbol;
  return map;
});

const filtered = computed(() => {
  const term = search.value.trim().toLowerCase();
  return productsStore.uoms.filter((u) => {
    if (categoryFilter.value !== 'all' && u.categoryId !== categoryFilter.value) return false;
    return !term || u.name.toLowerCase().includes(term) || u.symbol.toLowerCase().includes(term);
  });
});
const pageRows = computed(() => filtered.value.slice((page.value - 1) * limit.value, page.value * limit.value));
const selectedRows = computed(() => productsStore.uoms.filter((u) => selected.value.includes(u.id)));
watch([categoryFilter, search], () => (page.value = 1));

function openNew() {
  open('/products/uom/new', 'New Unit', 'mdi-ruler-square', 'uom-new');
}

function openEdit(u: UomDto) {
  open(`/products/uom/${u.id}/edit`, u.name, 'mdi-pencil-outline', 'uom-edit', u.id);
}

function exportSelected() {
  exportRowsToCsv(
    'units-of-measure.csv',
    [
      { label: 'Unit name', value: (u) => u.name },
      { label: 'Symbol', value: (u) => u.symbol },
      { label: 'Category', value: (u) => u.categoryName || '' },
      { label: 'Role', value: (u) => (u.isBaseUnit ? 'Base unit' : 'Derived unit') },
      { label: 'Conversion factor', value: (u) => u.conversionFactor },
      { label: 'Rounding precision', value: (u) => u.roundingPrecision },
      { label: 'Status', value: (u) => (u.isActive ? 'Active' : 'Archived') },
    ],
    selectedRows.value,
  );
}

async function bulkArchive(isActive: boolean) {
  const targets = selectedRows.value.filter((u) => !u.isBaseUnit);
  if (!targets.length) return;
  await bulk.run(
    targets,
    isActive ? 'Unarchived' : 'Archived',
    (u) => u.name,
    async (u) => {
      const updated = await productsStore.updateUom(u.id, { isActive });
      if (!updated) throw new Error(productsStore.error || 'Could not update unit');
    },
  );
  selected.value = [];
}

async function bulkDelete() {
  const targets = selectedRows.value.filter((u) => !u.isBaseUnit);
  await bulk.run(
    targets,
    'Deleted',
    (u) => u.name,
    async (u) => {
      const ok = await productsStore.deleteUom(u.id);
      if (!ok) throw new Error(productsStore.error || 'Could not delete unit');
    },
  );
  bulk.deleteDialogOpen.value = false;
  selected.value = [];
}

// Conversion check
const calcCategoryId = ref('');
const calcFromUomId = ref('');
const calcToUomId = ref('');
const calcQuantity = ref(10);
const calcResult = ref<UomConversionResultDto | null>(null);
const calcError = ref<string | null>(null);
const isConverting = ref(false);

const calcCategories = computed(() => productsStore.uomCategories.map((c) => ({ id: c.id, title: c.name })));
const calculatorUoms = computed(() => {
  const rows = calcCategoryId.value ? productsStore.uoms.filter((u) => u.categoryId === calcCategoryId.value) : productsStore.uoms;
  return rows.map((u) => ({ id: u.id, title: `${u.name} (${u.symbol})` }));
});

function onCalcCategoryChange() {
  const matching = productsStore.uoms.filter((u) => u.categoryId === calcCategoryId.value);
  calcFromUomId.value = matching[0]?.id || '';
  calcToUomId.value = matching[1]?.id || matching[0]?.id || '';
  calcResult.value = null;
}

function onPositiveNumberKeydown(e: KeyboardEvent) {
  if (['Backspace', 'Delete', 'ArrowLeft', 'ArrowRight', 'Tab', 'Home', 'End', 'Enter'].includes(e.key)) return;
  if (e.ctrlKey || e.metaKey) return;
  if (!/^[0-9.]$/.test(e.key)) e.preventDefault();
}

async function runConversion() {
  calcError.value = null;
  calcResult.value = null;
  if (!calcFromUomId.value || !calcToUomId.value || !calcQuantity.value) return;
  isConverting.value = true;
  const res = await productsStore.convertUom({
    fromUomId: calcFromUomId.value,
    toUomId: calcToUomId.value,
    quantity: calcQuantity.value,
  });
  isConverting.value = false;
  if (res) calcResult.value = res;
  else calcError.value = productsStore.error || 'Conversion failed';
}

onMounted(async () => {
  loading.value = true;
  await Promise.all([productsStore.fetchUomCategories(), productsStore.fetchUoms()]);
  if (productsStore.uomCategories.length) {
    calcCategoryId.value = productsStore.uomCategories[0]!.id;
    onCalcCategoryChange();
  }
  loading.value = false;
});
</script>

<template>
  <div class="wp-page wp-list-page pa-4 pa-md-6">
    <PageHeader title="Units of Measure" subtitle="Base and derived units per category, with the conversion factors used in documents.">
      <template #actions>
        <v-btn v-if="canManage" variant="outlined" class="text-none" prepend-icon="mdi-folder-plus-outline" @click="isNewCategoryOpen = true">
          New category
        </v-btn>
        <v-btn v-if="canManage" color="primary" variant="flat" class="text-none" prepend-icon="mdi-plus" @click="openNew">
          New unit
        </v-btn>
      </template>
    </PageHeader>

    <FilterToolbar v-model="categoryFilter" :options="filterOptions" class="mb-4">
      <template #append>
        <SearchField v-model="search" placeholder="Search name or symbol…" />
      </template>
    </FilterToolbar>

    <BulkSelectionBar
      v-model:delete-open="bulk.deleteDialogOpen.value"
      :selected-count="selected.length"
      :busy="bulk.busy.value"
      :result="bulk.result.value"
      :can-archive="canManage && selectedRows.some((u) => !u.isBaseUnit && u.isActive)"
      :can-unarchive="canManage && selectedRows.some((u) => !u.isBaseUnit && !u.isActive)"
      :can-delete="canManage && selectedRows.some((u) => !u.isBaseUnit)"
      @export="exportSelected"
      @archive="bulkArchive(false)"
      @unarchive="bulkArchive(true)"
      @delete="bulkDelete"
      @clear="selected = []"
      @dismiss-result="bulk.dismiss"
    />

    <DataTable
      v-model:selected="selected"
      selectable
      :columns="columns"
      :rows="pageRows"
      :loading="loading"
      :total="filtered.length"
      :page="page"
      :limit="limit"
      :clickable-rows="true"
      empty-icon="mdi-scale-balance"
      :empty-title="search || categoryFilter !== 'all' ? 'No matching units' : 'No units of measure yet'"
      :empty-description="search || categoryFilter !== 'all' ? 'Change the filter or search.' : 'Add a base unit for each unit category.'"
      :empty-action-label="canManage && !search && categoryFilter === 'all' ? 'New unit' : undefined"
      @empty-action="openNew"
      @update:page="page = $event"
      @update:limit="limit = $event; page = 1"
      @row-click="openEdit"
    >
      <template #cell:name="{ item }">
        <a :href="`/products/uom/${item.id}/edit`" class="link" @click.prevent.stop="openEdit(item)">{{ item.name }}</a>
      </template>
      <template #cell:symbol="{ item }"><span class="wp-code">{{ item.symbol }}</span></template>
      <template #cell:isBaseUnit="{ item }">
        <span :class="item.isBaseUnit ? 'wp-strong' : 'wp-muted'">{{ item.isBaseUnit ? 'Base unit' : 'Derived unit' }}</span>
      </template>
      <template #cell:conversionFactor="{ item }">
        <span class="wp-num">{{ item.conversionFactor }}</span>
        <span class="wp-muted ml-2">1 {{ item.symbol }} = {{ item.conversionFactor }} {{ baseSymbolByCategory[item.categoryId] || 'base unit' }}</span>
      </template>
      <template #cell:roundingPrecision="{ item }"><span class="wp-num">{{ item.roundingPrecision }}</span></template>
      <template #cell:isActive="{ item }"><ErpStatusChip :status="item.isActive ? 'active' : 'inactive'" /></template>
    </DataTable>

    <v-card variant="outlined" class="mt-6 pa-4 pa-md-6">
      <h2 class="wp-section-title">Test a conversion</h2>
      <p class="text-body-2 text-medium-emphasis mb-4">Calculated with the same decimal engine the server uses for documents.</p>
      <v-row>
        <v-col cols="12" sm="6" md="3">
          <v-autocomplete
            v-model="calcCategoryId"
            :items="calcCategories"
            item-title="title"
            item-value="id"
            label="Unit category"
            variant="outlined"
            density="comfortable"
            hide-details="auto"
            @update:model-value="onCalcCategoryChange"
          />
        </v-col>
        <v-col cols="12" sm="6" md="3">
          <v-text-field
            v-model.number="calcQuantity"
            type="number"
            min="0.0001"
            step="any"
            label="Quantity"
            variant="outlined"
            density="comfortable"
            hide-details="auto"
            @keydown="onPositiveNumberKeydown"
          />
        </v-col>
        <v-col cols="12" sm="6" md="3">
          <v-autocomplete
            v-model="calcFromUomId"
            :items="calculatorUoms"
            item-title="title"
            item-value="id"
            label="From unit"
            variant="outlined"
            density="comfortable"
            hide-details="auto"
          />
        </v-col>
        <v-col cols="12" sm="6" md="3">
          <v-autocomplete
            v-model="calcToUomId"
            :items="calculatorUoms"
            item-title="title"
            item-value="id"
            label="To unit"
            variant="outlined"
            density="comfortable"
            hide-details="auto"
          />
        </v-col>
      </v-row>
      <div class="d-flex flex-wrap align-center ga-4 mt-4">
        <v-btn
          variant="outlined"
          color="primary"
          class="text-none"
          prepend-icon="mdi-calculator-variant-outline"
          :loading="isConverting"
          :disabled="!calcFromUomId || !calcToUomId"
          @click="runConversion"
        >
          Convert
        </v-btn>
        <p v-if="calcResult" class="mb-0 text-body-2" role="status">
          <strong class="wp-num">{{ calcResult.originalQuantity }} {{ calcResult.fromSymbol }} = {{ calcResult.convertedQuantity }} {{ calcResult.toSymbol }}</strong>
          <span class="text-medium-emphasis ml-2">
            (1 {{ calcResult.fromSymbol }} = {{ calcResult.conversionFactor }} {{ calcResult.toSymbol }}, {{ calcResult.categoryName }})
          </span>
        </p>
        <p v-else-if="calcError" class="mb-0 text-body-2 text-error" role="alert">{{ calcError }}</p>
      </div>
    </v-card>

    <v-dialog v-model="isNewCategoryOpen" max-width="440" persistent>
      <v-card class="pa-2">
        <v-card-title class="d-flex align-center justify-space-between pt-4 px-4">
          <span class="text-h6">New unit category</span>
          <v-btn icon="mdi-close" variant="text" density="compact" aria-label="Close" @click="isNewCategoryOpen = false" />
        </v-card-title>
        <v-card-text class="px-4 py-2">
          <v-alert v-if="newCategoryError" type="error" variant="tonal" density="compact" class="mb-3">{{ newCategoryError }}</v-alert>
          <v-text-field
            v-model="newCategoryName"
            label="Category name *"
            placeholder="e.g. Area, Temperature, Packaging"
            variant="outlined"
            density="comfortable"
            @keydown.enter.prevent="submitNewCategory"
          />
        </v-card-text>
        <v-card-actions class="px-4 pb-4">
          <v-spacer />
          <v-btn variant="text" class="text-none" :disabled="productsStore.isSaving" @click="isNewCategoryOpen = false">Cancel</v-btn>
          <v-btn color="primary" variant="flat" class="text-none" :loading="productsStore.isSaving" @click="submitNewCategory">Save</v-btn>
        </v-card-actions>
      </v-card>
    </v-dialog>
  </div>
</template>
