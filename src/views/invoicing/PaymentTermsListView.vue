<script setup lang="ts">
import { computed, onMounted, ref } from 'vue';
import type { PaymentTermDto } from '@nusa-erp/core-manifest';
import { paymentTermsApi } from '@/features/invoicing/payment-terms.api';
import { useAuthStore } from '@/stores/auth';
import { useRequest } from '@/composables/useRequest';
import { useClientPage } from '@/composables/useClientPage';
import { useRouteTab } from '@/composables/useRouteTab';
import PageHeader from '@/components/common/PageHeader.vue';
import LoadingState from '@/components/common/LoadingState.vue';
import EmptyState from '@/components/common/EmptyState.vue';
import SearchField from '@/components/fragments/SearchField.vue';
import FilterToolbar, { type FilterOption } from '@/components/fragments/FilterToolbar.vue';
import PaginationControl from '@/components/fragments/PaginationControl.vue';
import ViewSwitcher, { type ViewMode } from '@/components/common/ViewSwitcher.vue';

const auth = useAuthStore();
const openRoute = useRouteTab();
const canManage = computed(() => auth.hasPermission('invoicing.manage') || auth.hasPermission('sales.manage'));

const currentViewMode = ref<ViewMode>('list');
const list = useRequest(() => paymentTermsApi.list(true));
onMounted(() => list.run());

const preset = ref('active');
const filterOptions: FilterOption[] = [
  { id: 'active', label: 'Active' },
  { id: 'archived', label: 'Archived' },
  { id: 'all', label: 'All' },
];
const search = ref('');

const filtered = computed(() => {
  const q = search.value.trim().toLowerCase();
  return (list.data.value ?? []).filter((t) => {
    if (preset.value === 'active' && !t.isActive) return false;
    if (preset.value === 'archived' && t.isActive) return false;
    return !q || t.name.toLowerCase().includes(q) || (t.note ?? '').toLowerCase().includes(q);
  });
});
const { page, limit, rows, total } = useClientPage(filtered);

// Odoo's drag handle: the order of this list is the order terms are offered in
const sortable = computed(() => canManage.value && !search.value.trim());
const dragged = ref<string | null>(null);
const reorderError = ref<string | null>(null);

async function move(id: string, to: number) {
  const next = [...filtered.value];
  const from = next.findIndex((t) => t.id === id);
  if (from < 0 || to < 0 || to >= next.length || from === to) return;
  next.splice(to, 0, ...next.splice(from, 1));
  const changed = next.flatMap((t, i) => (t.sequence === (i + 1) * 10 ? [] : [{ term: t, sequence: (i + 1) * 10 }]));
  reorderError.value = null;
  try {
    for (const c of changed) await paymentTermsApi.update(c.term.id, { sequence: c.sequence });
  } catch (err) {
    reorderError.value = err instanceof Error ? err.message : 'The order could not be saved';
  }
  const shown = page.value;
  await list.run();
  page.value = shown;
}

const indexOf = (id: string) => filtered.value.findIndex((t) => t.id === id);
function drop(target: PaymentTermDto) {
  if (dragged.value) void move(dragged.value, indexOf(target.id));
  dragged.value = null;
}

const termPath = (t: PaymentTermDto) => `/invoicing/payment-terms/${t.id}`;
const openTerm = (t: PaymentTermDto) => openRoute(termPath(t), t.name);
</script>

<template>
  <div class="wp-page wp-list-page pa-4 pa-md-6">
    <PageHeader title="Payment Terms" subtitle="Due dates, installments and early payment discounts of invoices and orders.">
      <template #actions>
        <v-btn v-if="canManage" color="primary" variant="flat" class="text-none" prepend-icon="mdi-plus" @click="openRoute('/invoicing/payment-terms/new')">New payment term</v-btn>
      </template>
    </PageHeader>

    <FilterToolbar v-model="preset" :options="filterOptions" class="mb-4">
      <template #append>
        <SearchField v-model="search" placeholder="Search payment terms…" :loading="list.loading.value" />
        <ViewSwitcher v-model="currentViewMode" :available-views="['list', 'grid']" />
      </template>
    </FilterToolbar>

    <v-alert v-if="list.error.value || reorderError" type="error" variant="tonal" density="compact" class="mb-4">{{ list.error.value || reorderError }}</v-alert>

    <LoadingState v-if="list.loading.value && !list.data.value" :rows="5" :columns="2" />
    <EmptyState v-else-if="!total" icon="mdi-calendar-clock-outline" title="No payment terms" description="Nothing matches the filter or search." />
    <template v-else>
      <div v-if="currentViewMode === 'list'" class="terms">
        <v-table class="wp-table">
          <thead>
            <tr>
              <th v-if="sortable" class="handle"><span class="sr-only">Order</span></th>
              <th>Payment terms</th>
              <th class="company">Company</th>
            </tr>
          </thead>
          <tbody>
            <tr v-for="t in rows" :key="t.id" class="row" :class="{ dragging: dragged === t.id }" @click="openTerm(t)" @dragover.prevent @drop.prevent="drop(t)">
              <td v-if="sortable" class="handle" @click.stop>
                <button
                  type="button"
                  class="grip"
                  draggable="true"
                  :aria-label="`Move ${t.name}: drag, or press the up and down arrow keys`"
                  @dragstart="dragged = t.id"
                  @dragend="dragged = null"
                  @keydown.up.prevent="move(t.id, indexOf(t.id) - 1)"
                  @keydown.down.prevent="move(t.id, indexOf(t.id) + 1)"
                >
                  <v-icon icon="mdi-drag-vertical" size="18" />
                </button>
              </td>
              <td><a :href="termPath(t)" class="link" @click.prevent.stop="openTerm(t)">{{ t.name }}</a></td>
              <td class="company">{{ auth.activeCompany?.name }}</td>
            </tr>
          </tbody>
        </v-table>
      </div>
      <div v-else class="wp-card-grid">
        <div v-for="t in rows" :key="t.id" class="wp-record">
          <div class="wp-record-top">
            <v-icon icon="mdi-calendar-clock-outline" size="24" />
            <span v-if="!t.isActive" class="wp-muted text-caption">Archived</span>
          </div>
          <a :href="termPath(t)" class="wp-record-title link" :title="t.name" @click.prevent="openTerm(t)">{{ t.name }}</a>
          <div class="wp-record-meta">{{ t.note || '—' }}</div>
        </div>
      </div>
      <PaginationControl class="mt-4" :total="total" :page="page" :limit="limit" @update:page="page = $event" @update:limit="limit = $event" />
    </template>
  </div>
</template>

<style scoped>
.terms {
  border: 1px solid var(--erp-border);
  border-radius: var(--erp-radius-md);
  overflow-x: auto;
}
.row {
  cursor: pointer;
}
.dragging {
  opacity: 0.5;
}
.handle {
  width: 48px;
}
.company {
  width: 40%;
}
.grip {
  cursor: grab;
  color: var(--erp-text-muted);
  padding: 2px 4px;
}
.sr-only {
  position: absolute;
  width: 1px;
  height: 1px;
  overflow: hidden;
  clip: rect(0 0 0 0);
}
</style>
