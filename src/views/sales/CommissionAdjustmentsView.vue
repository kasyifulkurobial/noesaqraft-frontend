<script setup lang="ts">
import { computed, onMounted, ref } from 'vue';
import type { CommissionAdjustmentDto, CommissionPlanDto } from '@nusa-erp/core-manifest';
import { salesApiService } from '@/features/sales/api/sales.service';
import { useAuthStore } from '@/stores/auth';
import { useRequest } from '@/composables/useRequest';
import { useClientPage } from '@/composables/useClientPage';
import { exportRowsToCsv, useListBulkActions } from '@/composables/useListBulkActions';
import PageHeader from '@/components/common/PageHeader.vue';
import DataTable, { type DataTableColumn } from '@/components/common/DataTable.vue';
import BulkSelectionBar from '@/components/common/BulkSelectionBar.vue';
import SearchField from '@/components/fragments/SearchField.vue';
import FilterToolbar, { type FilterOption } from '@/components/fragments/FilterToolbar.vue';
import AppDatePicker from '@/components/common/AppDatePicker.vue';

const auth = useAuthStore();
const canManage = computed(() => auth.hasPermission('sales.manage'));

const list = useRequest(() => salesApiService.getCommissionAdjustments());
const plans = ref<CommissionPlanDto[]>([]);

onMounted(async () => {
  await list.run();
  plans.value = await salesApiService.getCommissionPlans().catch(() => []);
});

interface PlanUserOption {
  key: string; // `${planId}::${userId}`
  label: string;
  planId: string;
  userId: string;
}

const planUserOptions = computed<PlanUserOption[]>(() => {
  const out: PlanUserOption[] = [];
  for (const p of plans.value) {
    if (!p.isActive) continue;
    for (const u of p.users ?? []) {
      out.push({
        key: `${p.id}::${u.userId}`,
        label: `${u.userName || u.userEmail || 'Salesperson'} (${p.name})`,
        planId: p.id,
        userId: u.userId,
      });
    }
  }
  return out;
});

const preset = ref('all');
const filterOptions: FilterOption[] = [
  { id: 'all', label: 'All' },
  { id: 'add', label: 'Additions (+)' },
  { id: 'reduce', label: 'Reductions (-)' },
];
const search = ref('');
const selected = ref<string[]>([]);
const bulk = useListBulkActions();

const dialog = ref(false);
const editingId = ref<string | null>(null);
const saving = ref(false);
const dialogError = ref<string | null>(null);
const form = ref({
  addKey: null as string | null,
  reduceKey: null as string | null,
  date: new Date().toISOString().slice(0, 10),
  achieved: 0 as number,
  note: '',
});

const filtered = computed(() => {
  const q = search.value.trim().toLowerCase();
  return (list.data.value ?? []).filter((a) => {
    if (preset.value === 'add' && a.achieved < 0) return false;
    if (preset.value === 'reduce' && a.achieved >= 0) return false;
    return (
      !q ||
      (a.planName ?? '').toLowerCase().includes(q) ||
      (a.userName ?? '').toLowerCase().includes(q) ||
      (a.companyName ?? '').toLowerCase().includes(q) ||
      (a.note ?? '').toLowerCase().includes(q)
    );
  });
});

const { page, limit, rows, total } = useClientPage(filtered);
const selectedRows = computed(() => (list.data.value ?? []).filter((a) => selected.value.includes(a.id)));

// Odoo 19 sale.commission.achievement columns: Add to | Reduce From | Company | Date | Achieved | Currency | Note
const columns: DataTableColumn[] = [
  { key: 'addTo', label: 'Add to', width: '230px' },
  { key: 'reduceFrom', label: 'Reduce From', width: '230px' },
  { key: 'companyName', label: 'Company', width: '180px' },
  { key: 'date', label: 'Date', width: '120px' },
  { key: 'achieved', label: 'Achieved', width: '160px' },
  { key: 'currencyCode', label: 'Currency', width: '100px' },
  { key: 'note', label: 'Note' },
];

const formatIdr = (v: number) =>
  new Intl.NumberFormat('id-ID', { style: 'currency', currency: 'IDR', maximumFractionDigits: 0 }).format(v || 0);

function labelFor(row: CommissionAdjustmentDto) {
  return `${row.userName || 'Salesperson'} (${row.planName || 'Plan'})`;
}

function openCreate() {
  editingId.value = null;
  dialogError.value = null;
  form.value = {
    addKey: planUserOptions.value[0]?.key ?? null,
    reduceKey: null,
    date: new Date().toISOString().slice(0, 10),
    achieved: 0,
    note: '',
  };
  dialog.value = true;
}

function openEdit(row: CommissionAdjustmentDto) {
  if (!canManage.value) return;
  editingId.value = row.id;
  dialogError.value = null;
  const key = `${row.planId}::${row.userId}`;
  form.value = {
    addKey: row.achieved >= 0 ? key : null,
    reduceKey: row.achieved < 0 ? key : null,
    date: row.date.slice(0, 10),
    achieved: Math.abs(row.achieved),
    note: row.note ?? '',
  };
  dialog.value = true;
}

function parseKey(key: string | null) {
  if (!key) return null;
  const [planId, userId] = key.split('::');
  if (!planId || !userId) return null;
  return { planId, userId };
}

async function saveAdjustment() {
  dialogError.value = null;
  const addTarget = parseKey(form.value.addKey);
  const reduceTarget = parseKey(form.value.reduceKey);
  if (!addTarget && !reduceTarget) {
    dialogError.value = 'Select a salesperson in "Add to" or "Reduce From".';
    return;
  }

  const mag = Math.abs(Number(form.value.achieved || 0));
  if (!Number.isFinite(mag) || mag <= 0) {
    dialogError.value = 'Enter an achieved amount greater than 0.';
    return;
  }
  saving.value = true;
  try {
    if (editingId.value) {
      const target = addTarget ?? reduceTarget!;
      const signed = addTarget ? mag : -mag;
      await salesApiService.updateCommissionAdjustment(editingId.value, {
        planId: target.planId,
        userId: target.userId,
        date: form.value.date,
        achieved: signed,
        note: form.value.note.trim() || null,
      });
    } else {
      if (addTarget) {
        await salesApiService.createCommissionAdjustment({
          planId: addTarget.planId,
          userId: addTarget.userId,
          date: form.value.date,
          achieved: mag,
          note: form.value.note.trim() || null,
        });
      }
      if (reduceTarget) {
        await salesApiService.createCommissionAdjustment({
          planId: reduceTarget.planId,
          userId: reduceTarget.userId,
          date: form.value.date,
          achieved: -mag,
          note: form.value.note.trim() || null,
        });
      }
    }
    dialog.value = false;
    await list.run();
  } catch (err) {
    dialogError.value = err instanceof Error ? err.message : 'Adjustment could not be saved.';
  } finally {
    saving.value = false;
  }
}

function exportSelected() {
  exportRowsToCsv(
    'commission-adjustments.csv',
    [
      { label: 'Add to', value: (a) => (a.achieved >= 0 ? labelFor(a) : '') },
      { label: 'Reduce From', value: (a) => (a.achieved < 0 ? labelFor(a) : '') },
      { label: 'Company', value: (a) => a.companyName || '' },
      { label: 'Date', value: (a) => a.date.slice(0, 10) },
      { label: 'Achieved', value: (a) => a.achieved },
      { label: 'Currency', value: (a) => a.currencyCode || 'IDR' },
      { label: 'Note', value: (a) => a.note || '' },
    ],
    selectedRows.value,
  );
}

async function bulkDelete() {
  await bulk.run(
    selectedRows.value,
    'Deleted',
    (a) => a.userName || a.id,
    (a) => salesApiService.deleteCommissionAdjustment(a.id),
  );
  bulk.deleteDialogOpen.value = false;
  selected.value = [];
  await list.run();
}
</script>

<template>
  <div class="wp-page wp-list-page pa-4 pa-md-6">
    <PageHeader
      title="Adjustments"
      subtitle="Allows you to manually adjust a salesperson's achievements for a specific period and commission plan."
    >
      <template #actions>
        <v-btn v-if="canManage" color="primary" variant="flat" class="text-none" prepend-icon="mdi-plus" @click="openCreate">
          New
        </v-btn>
      </template>
    </PageHeader>

    <v-alert v-if="list.error.value" type="error" variant="tonal" density="compact" class="mb-4" closable @click:close="list.error.value = null">
      {{ list.error.value }}
    </v-alert>

    <FilterToolbar v-model="preset" :options="filterOptions" class="mb-4">
      <template #append>
        <SearchField v-model="search" placeholder="Search salesperson or note..." :loading="list.loading.value" />
      </template>
    </FilterToolbar>

    <BulkSelectionBar
      v-model:delete-open="bulk.deleteDialogOpen.value"
      :selected-count="selected.length"
      :busy="bulk.busy.value"
      :result="bulk.result.value"
      :can-delete="canManage"
      @export="exportSelected"
      @delete="bulkDelete"
      @clear="selected = []"
      @dismiss-result="bulk.dismiss"
    />

    <DataTable
      v-model:page="page"
      v-model:limit="limit"
      v-model:selected="selected"
      selectable
      :columns="columns"
      :rows="rows"
      :loading="list.loading.value"
      :total="total"
      empty-icon="mdi-tune-variant"
      empty-title="Create an adjustment"
      empty-description="Allows you to manually adjust a salesperson's achievements for a specific period and commission plan."
      @row-click="openEdit"
    >
      <template #cell:addTo="{ item }">
        <span>{{ item.achieved >= 0 ? labelFor(item) : '—' }}</span>
      </template>
      <template #cell:reduceFrom="{ item }">
        <span>{{ item.achieved < 0 ? labelFor(item) : '—' }}</span>
      </template>
      <template #cell:companyName="{ item }">{{ item.companyName || auth.activeCompany?.name || '—' }}</template>
      <template #cell:date="{ item }">{{ item.date.slice(0, 10) }}</template>
      <template #cell:achieved="{ item }">
        <span :class="item.achieved >= 0 ? 'text-success font-weight-medium' : 'text-error font-weight-medium'">
          {{ formatIdr(item.achieved) }}
        </span>
      </template>
      <template #cell:currencyCode="{ item }">{{ item.currencyCode || 'IDR' }}</template>
    </DataTable>

    <v-dialog v-model="dialog" max-width="540">
      <v-card>
        <v-card-title>{{ editingId ? 'Edit Adjustment' : 'Create an adjustment' }}</v-card-title>
        <v-card-text class="pt-3">
          <v-alert v-if="dialogError" type="error" variant="tonal" density="compact" class="mb-3">{{ dialogError }}</v-alert>
          <v-autocomplete
            v-model="form.addKey"
            :items="planUserOptions"
            item-title="label"
            item-value="key"
            label="Add to"
            clearable
            variant="outlined"
            density="compact"
            class="mb-3"
            @update:model-value="editingId && $event && (form.reduceKey = null)"
          />
          <v-autocomplete
            v-model="form.reduceKey"
            :items="planUserOptions"
            item-title="label"
            item-value="key"
            label="Reduce From"
            clearable
            variant="outlined"
            density="compact"
            class="mb-3"
            @update:model-value="editingId && $event && (form.addKey = null)"
          />
          <AppDatePicker v-model="form.date" label="Date" class="mb-3" />
          <v-text-field
            v-model.number="form.achieved"
            type="number"
            min="0"
            label="Achieved (IDR)"
            variant="outlined"
            density="compact"
            class="mb-3"
          />
          <v-text-field v-model="form.note" label="Note" variant="outlined" density="compact" />
        </v-card-text>
        <v-card-actions>
          <v-spacer />
          <v-btn variant="text" class="text-none" @click="dialog = false">Cancel</v-btn>
          <v-btn color="primary" variant="flat" class="text-none" :loading="saving" @click="saveAdjustment">Save</v-btn>
        </v-card-actions>
      </v-card>
    </v-dialog>
  </div>
</template>
