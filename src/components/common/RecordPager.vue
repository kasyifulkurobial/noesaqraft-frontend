<script setup lang="ts">
import { useRecordPager } from '@/composables/useRecordPager';

const { pager, step } = useRecordPager(['sales', 'invoicing']);
</script>

<template>
  <nav v-if="pager" class="pager" aria-label="Records">
    <button type="button" class="pager-btn" aria-label="Previous record" title="Previous record" :disabled="pager.list.length < 2" @click="step(-1)">
      <v-icon icon="mdi-chevron-left" size="18" />
    </button>
    <span class="pager-count">{{ pager.index + 1 }} / {{ pager.list.length }}</span>
    <button type="button" class="pager-btn" aria-label="Next record" title="Next record" :disabled="pager.list.length < 2" @click="step(1)">
      <v-icon icon="mdi-chevron-right" size="18" />
    </button>
  </nav>
</template>

<style scoped>
.pager {
  display: inline-flex;
  align-items: stretch;
  height: 30px;
  margin-left: auto;
  border: 1px solid var(--erp-border-control);
  border-radius: var(--erp-radius-md, 6px);
  background-color: var(--erp-surface, #fff);
  overflow: hidden;
}

.pager-btn {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 32px;
  color: var(--erp-text-primary);
  cursor: pointer;
}

.pager-btn:hover:not(:disabled) {
  background-color: var(--erp-primary-soft, #e4eefa);
  color: var(--erp-link);
}

.pager-btn:focus-visible {
  outline: 2px solid var(--erp-focus-ring);
  outline-offset: -2px;
}

.pager-btn:disabled {
  opacity: 0.4;
  cursor: default;
}

.pager-count {
  display: inline-flex;
  align-items: center;
  padding: 0 10px;
  border-left: 1px solid var(--erp-border-control);
  border-right: 1px solid var(--erp-border-control);
  font-size: 13px;
  font-variant-numeric: tabular-nums;
  color: var(--erp-text-secondary);
  white-space: nowrap;
}
</style>
