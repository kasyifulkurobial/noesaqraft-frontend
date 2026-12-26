<script setup lang="ts">
import { computed, useSlots, watch } from 'vue';
import { rememberList } from '@/composables/useRecordPager';
import LoadingState from './LoadingState.vue';
import EmptyState from './EmptyState.vue';
import PaginationControl from '../fragments/PaginationControl.vue';

export interface DataTableColumn {
  key: string;
  label: string;
  width?: string;
  minWidth?: string;
  sticky?: boolean;
  /** Ignored: every table cell is left-aligned (docs/ui-overhaul-design-system.md). Kept for compatibility. */
  align?: 'left' | 'center' | 'right';
  sortable?: boolean;
}

const props = withDefaults(
  defineProps<{
    columns: DataTableColumn[];
    rows: any[];
    loading?: boolean;
    total?: number;
    page?: number;
    limit?: number;
    sortBy?: string;
    sortOrder?: 'asc' | 'desc';
    emptyIcon?: string;
    emptyTitle?: string;
    emptyDescription?: string;
    emptyActionLabel?: string;
    hidePagination?: boolean;
    clickableRows?: boolean;
    /** Adds a checkbox column; ids of the checked rows are two-way bound via `v-model:selected` (mass actions) */
    selectable?: boolean;
    selected?: string[];
  }>(),
  {
    loading: false,
    total: 0,
    page: 1,
    limit: 20,
    sortBy: '',
    sortOrder: 'asc',
    emptyIcon: 'mdi-file-search-outline',
    emptyTitle: 'No records',
    emptyDescription: 'No records match the current filters.',
    emptyActionLabel: undefined,
    hidePagination: false,
    clickableRows: true,
    selectable: false,
    selected: () => [],
  },
);

const slots = useSlots();
const emit = defineEmits<{
  (e: 'update:page', page: number): void;
  (e: 'update:limit', limit: number): void;
  (e: 'sort', columnKey: string): void;
  (e: 'row-click', item: any): void;
  (e: 'update:selected', ids: string[]): void;
  (e: 'empty-action'): void;
}>();

// The record pager of a row's page steps through what this table shows
watch(() => props.rows, rememberList, { immediate: true });

const rowIds = computed(() => props.rows.map((r) => r.id as string).filter(Boolean));
const allSelected = computed(() => rowIds.value.length > 0 && rowIds.value.every((id) => props.selected.includes(id)));
const someSelected = computed(() => !allSelected.value && rowIds.value.some((id) => props.selected.includes(id)));
const extraCols = computed(() => (props.selectable ? 1 : 0) + (slots.actions ? 1 : 0));

function toggleAll(checked: boolean) {
  const others = props.selected.filter((id) => !rowIds.value.includes(id));
  emit('update:selected', checked ? [...others, ...rowIds.value] : others);
}

function toggleRow(id: string, checked: boolean) {
  emit('update:selected', checked ? [...props.selected, id] : props.selected.filter((x) => x !== id));
}

function ariaSort(col: DataTableColumn) {
  if (!col.sortable) return undefined;
  if (props.sortBy !== col.key) return 'none';
  return props.sortOrder === 'asc' ? 'ascending' : 'descending';
}

function onRowClick(item: any) {
  if (props.clickableRows) emit('row-click', item);
}

/** Enter on a focused row opens it, like a click; keys inside row controls are left alone. */
function onRowKey(e: KeyboardEvent, item: any) {
  if (e.target !== e.currentTarget) return;
  if (e.key === 'Enter' || e.key === ' ') {
    e.preventDefault();
    onRowClick(item);
  }
}
</script>

<template>
  <div class="erp-data-table-wrapper">
    <v-table class="erp-data-table" density="comfortable">
      <colgroup>
        <col v-if="selectable" style="width: 44px" />
        <col
          v-for="col in columns"
          :key="col.key"
          :style="{
            width: col.width || undefined,
            minWidth: col.minWidth || undefined,
          }"
        />
        <col v-if="$slots.actions" style="width: 88px" />
      </colgroup>
      <thead>
        <tr>
          <th
            v-if="selectable"
            scope="col"
            class="select-cell"
            :class="{ 'sticky-select': columns.some((c) => c.sticky) }"
          >
            <v-checkbox-btn
              aria-label="Select all rows"
              density="compact"
              color="primary"
              :model-value="allSelected"
              :indeterminate="someSelected"
              @update:model-value="toggleAll(Boolean($event))"
            />
          </th>
          <th
            v-for="col in columns"
            :key="col.key"
            scope="col"
            :class="{
              'sticky-col': col.sticky,
              'sticky-col-after-select': col.sticky && selectable,
            }"
            :style="col.minWidth || col.width ? { minWidth: col.minWidth || col.width } : undefined"
            :aria-sort="ariaSort(col)"
          >
            <v-btn
              v-if="col.sortable"
              variant="text"
              density="compact"
              class="sort-btn text-none"
              :class="{ sorted: sortBy === col.key }"
              :ripple="false"
              @click="emit('sort', col.key)"
            >
              <span><slot :name="`header:${col.key}`" :column="col">{{ col.label }}</slot></span>
              <template #append>
                <v-icon
                  :icon="sortBy === col.key ? (sortOrder === 'asc' ? 'mdi-arrow-up' : 'mdi-arrow-down') : 'mdi-unfold-more-horizontal'"
                  size="14"
                  class="sort-icon"
                />
              </template>
            </v-btn>
            <slot v-else :name="`header:${col.key}`" :column="col">
              {{ col.label }}
            </slot>
          </th>
          <th v-if="$slots.actions" scope="col">Actions</th>
        </tr>
      </thead>

      <tbody v-if="loading && rows.length === 0">
        <tr>
          <td :colspan="columns.length + extraCols" class="state-cell">
            <div class="state-sticky">
              <LoadingState :rows="5" :columns="columns.length" />
            </div>
          </td>
        </tr>
      </tbody>

      <tbody v-else-if="rows.length === 0">
        <tr>
          <td :colspan="columns.length + extraCols" class="state-cell">
            <div class="state-sticky">
              <slot name="empty">
                <EmptyState
                  :icon="emptyIcon"
                  :title="emptyTitle"
                  :description="emptyDescription"
                  :action-label="emptyActionLabel"
                  @action="emit('empty-action')"
                />
              </slot>
            </div>
          </td>
        </tr>
      </tbody>

      <tbody v-else :class="{ refreshing: loading }" :aria-busy="loading">
        <tr
          v-for="(item, index) in rows"
          :key="item.id || index"
          :class="{ 'clickable-row': clickableRows }"
          :tabindex="clickableRows ? 0 : undefined"
          @click="onRowClick(item)"
          @keydown="onRowKey($event, item)"
        >
          <td
            v-if="selectable"
            class="select-cell"
            :class="{ 'sticky-select': columns.some((c) => c.sticky) }"
            @click.stop
          >
            <v-checkbox-btn
              :aria-label="`Select row ${index + 1}`"
              density="compact"
              color="primary"
              :model-value="selected.includes(item.id)"
              @update:model-value="toggleRow(item.id, Boolean($event))"
            />
          </td>
          <td
            v-for="col in columns"
            :key="col.key"
            :class="{
              'sticky-col': col.sticky,
              'sticky-col-after-select': col.sticky && selectable,
            }"
            :style="col.minWidth || col.width ? { minWidth: col.minWidth || col.width } : undefined"
          >
            <slot :name="`cell:${col.key}`" :item="item" :value="item[col.key]">
              {{ item[col.key] !== null && item[col.key] !== undefined && item[col.key] !== '' ? item[col.key] : '—' }}
            </slot>
          </td>
          <td v-if="$slots.actions" class="actions-cell" @click.stop @keydown.stop>
            <slot name="actions" :item="item" />
          </td>
        </tr>
      </tbody>

      <tfoot v-if="$slots.footer && rows.length"><slot name="footer" /></tfoot>
    </v-table>

    <PaginationControl
      v-if="!hidePagination && total > 0"
      :total="total"
      :page="page"
      :limit="limit"
      :disabled="loading"
      @update:page="emit('update:page', $event)"
      @update:limit="emit('update:limit', $event)"
    />
  </div>
</template>

<style scoped>
.erp-data-table-wrapper {
  display: flex;
  flex-direction: column;
  background-color: var(--erp-surface);
  border: 1px solid var(--erp-border);
  border-radius: var(--erp-radius-lg);
  overflow: hidden;
}

/* v-table brings its own scroll wrapper; the rules below beat its default cell metrics (same selector chain plus the wrapper class) */
.erp-data-table.v-table {
  --v-table-header-height: var(--erp-table-head-h);
  --v-table-row-height: var(--erp-table-row-h);
  width: 100%;
  background: transparent;
  color: var(--erp-text-primary);
  font-size: var(--erp-fs-table);
  font-variant-numeric: tabular-nums;
}

.erp-data-table.v-table :deep(table) {
  width: 100%;
  border-collapse: collapse;
}

.erp-data-table.v-table :deep(table > thead > tr > th) {
  height: var(--erp-table-head-h);
  padding: 0 var(--erp-table-pad-x);
  background-color: var(--erp-surface-raised);
  border-bottom: 1px solid var(--erp-border);
  color: var(--erp-text-secondary);
  font-size: var(--erp-fs-meta);
  font-weight: 600;
  white-space: nowrap;
  vertical-align: middle;
  user-select: none;
}

.erp-data-table.v-table :deep(table > tbody > tr > td) {
  height: var(--erp-table-row-h);
  padding: var(--erp-table-pad-y) var(--erp-table-pad-x);
  border-bottom: 1px solid var(--erp-divider);
  color: var(--erp-text-primary);
  vertical-align: middle;
}

.erp-data-table.v-table :deep(table > tfoot > tr > td) {
  height: var(--erp-table-row-h);
  padding: var(--erp-table-pad-y) var(--erp-table-pad-x);
  border-top: 1px solid var(--erp-border);
  background-color: var(--erp-surface-raised);
  font-weight: 600;
}

.erp-data-table.v-table :deep(table > tbody > tr:last-child > td) {
  border-bottom: none;
}

.select-cell {
  width: 44px;
  min-width: 44px;
  max-width: 44px;
  padding: 0 4px !important;
  text-align: center;
}

.state-sticky {
  position: sticky;
  left: 0;
  max-width: calc(100vw - 96px);
}

.sticky-select {
  position: sticky;
  left: 0;
  z-index: 3;
  background-color: var(--erp-surface);
}

.erp-data-table.v-table :deep(table > thead > tr > th.sticky-select),
.erp-data-table.v-table :deep(table > thead > tr > th.sticky-col) {
  background-color: var(--erp-surface-raised);
  z-index: 4;
}

.sticky-col {
  position: sticky;
  left: 0;
  z-index: 2;
  background-color: var(--erp-surface);
  box-shadow: 2px 0 6px -2px rgba(15, 23, 42, 0.12);
}

.sticky-col-after-select {
  left: 44px;
}

.clickable-row:hover .sticky-select,
.clickable-row:hover .sticky-col {
  background-color: var(--erp-hover);
}

.erp-data-table.v-table :deep(a.link) {
  text-decoration: none;
}

.select-cell :deep(.v-selection-control) {
  min-height: 0;
}

.sort-btn.v-btn {
  height: 26px;
  min-width: 0;
  padding: 0;
  color: inherit;
  font: inherit;
  letter-spacing: 0;
}

.sort-btn.v-btn :deep(.v-btn__overlay) {
  display: none;
}

.sort-btn:hover,
.sort-btn.sorted {
  color: var(--erp-text-primary);
}

.sort-icon {
  opacity: 0.45;
}

.sort-btn:hover .sort-icon,
.sort-btn.sorted .sort-icon {
  opacity: 1;
}

.clickable-row {
  cursor: pointer;
}

.clickable-row:hover {
  background-color: var(--erp-hover);
}

.clickable-row:focus-visible {
  outline: 2px solid var(--erp-focus-ring);
  outline-offset: -2px;
  background-color: var(--erp-hover);
}

.refreshing {
  opacity: 0.6;
}

.actions-cell {
  white-space: nowrap;
}

.erp-data-table.v-table :deep(table > tbody > tr > td.state-cell) {
  height: auto;
  padding: 0;
}
</style>
