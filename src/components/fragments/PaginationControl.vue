<script setup lang="ts">
import { computed } from 'vue';

const props = withDefaults(
  defineProps<{
    total: number;
    page: number;
    limit: number;
    pageSizeOptions?: number[];
    disabled?: boolean;
  }>(),
  {
    pageSizeOptions: () => [10, 20, 50],
    disabled: false,
  },
);

const emit = defineEmits<{
  (e: 'update:page', page: number): void;
  (e: 'update:limit', limit: number): void;
  (e: 'change', payload: { page: number; limit: number }): void;
}>();

const totalPages = computed(() => Math.max(1, Math.ceil(props.total / props.limit)));

const startItem = computed(() => {
  if (props.total === 0) return 0;
  return (props.page - 1) * props.limit + 1;
});

const endItem = computed(() => {
  return Math.min(props.page * props.limit, props.total);
});

function onPageChange(newPage: number) {
  if (newPage < 1 || newPage > totalPages.value || props.disabled) return;
  emit('update:page', newPage);
  emit('change', { page: newPage, limit: props.limit });
}

function onPageSizeChange(value: number | string | null) {
  const newLimit = Number(value);
  if (!Number.isFinite(newLimit) || newLimit <= 0 || newLimit === props.limit) return;
  emit('update:limit', newLimit);
  emit('update:page', 1);
  emit('change', { page: 1, limit: newLimit });
}
</script>

<template>
  <div class="erp-pagination">
    <div class="pagination-info">
      Showing <strong>{{ startItem }}</strong> - <strong>{{ endItem }}</strong> of <strong>{{ total }}</strong> records
    </div>

    <div class="pagination-controls">
      <div class="page-size-selector">
        <span class="size-label" aria-hidden="true">Per page:</span>
        <v-select
          class="size-select"
          :model-value="limit"
          :items="pageSizeOptions"
          :disabled="disabled"
          :menu-props="{ location: 'top' }"
          aria-label="Per page"
          density="compact"
          hide-details
          single-line
          @update:model-value="onPageSizeChange"
        />
      </div>

      <div class="page-nav">
        <v-btn
          class="nav-btn"
          icon="mdi-chevron-left"
          size="small"
          variant="outlined"
          :disabled="page <= 1 || disabled"
          title="Previous page"
          aria-label="Previous page"
          @click="onPageChange(page - 1)"
        />

        <span class="page-indicator">
          {{ page }} / {{ totalPages }}
        </span>

        <v-btn
          class="nav-btn"
          icon="mdi-chevron-right"
          size="small"
          variant="outlined"
          :disabled="page >= totalPages || disabled"
          title="Next page"
          aria-label="Next page"
          @click="onPageChange(page + 1)"
        />
      </div>
    </div>
  </div>
</template>

<style scoped>
.erp-pagination {
  display: flex;
  align-items: center;
  justify-content: space-between;
  flex-wrap: wrap;
  gap: 8px 16px;
  padding: 10px 16px;
  background-color: var(--erp-surface);
  border-top: 1px solid var(--erp-border);
  font-size: 13px;
  color: var(--erp-text-secondary);
}

.pagination-controls {
  display: flex;
  align-items: center;
  gap: 18px;
}

.page-size-selector {
  display: flex;
  align-items: center;
  gap: 6px;
}

.size-label {
  font-size: 12px;
  white-space: nowrap;
}

.size-select {
  --v-input-control-height: 30px;
  flex: 0 0 auto;
  width: 84px;
  font-size: 12px;
}

.size-select :deep(.v-field) {
  --v-field-input-padding-top: 4px;
  --v-field-input-padding-bottom: 4px;
  background-color: var(--erp-surface);
}

.size-select :deep(.v-field__input) {
  min-height: 30px;
  font-size: 12px;
}

.page-nav {
  display: flex;
  align-items: center;
  gap: 8px;
}

.nav-btn.v-btn {
  width: 28px;
  height: 28px;
  border-radius: 6px;
}

.page-indicator {
  font-size: 12px;
  font-weight: 500;
  min-width: 44px;
  text-align: center;
}
</style>
