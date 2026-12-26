<script setup lang="ts">
import { computed } from 'vue';
import type { VendorDocumentsSummaryDto } from '@nusa-erp/core-manifest';
import type { DueFilter } from '../api/invoicing.service';
import { formatIdr } from '../invoicing.meta';

/**
 * What is open on the vendor side, by when it is due. The bar shows the share of each part in the whole; every part is also
 * the filter of the list below it.
 */
const props = defineProps<{ summary: VendorDocumentsSummaryDto; title: string; due: DueFilter | null; status: string }>();
const emit = defineEmits<{ due: [value: DueFilter]; status: [value: 'DRAFT' | 'REVIEW'] }>();

const parts = computed(() => [
  { id: 'OVERDUE' as const, label: 'Overdue', tone: 'var(--erp-status-error)', ...props.summary.overdue },
  { id: 'WEEK' as const, label: 'Due in 7 days', tone: 'var(--erp-status-warning)', ...props.summary.dueThisWeek },
  { id: 'LATER' as const, label: 'Later', tone: 'var(--erp-action)', ...props.summary.dueLater },
]);
const total = computed(() => parts.value.reduce((sum, p) => sum + Number(p.amount), 0));
const todo = computed(() => [
  { id: 'DRAFT' as const, label: 'Drafts to finish', ...props.summary.drafts },
  { id: 'REVIEW' as const, label: 'To review', ...props.summary.toReview },
]);
</script>

<template>
  <section class="strip" aria-label="Open amounts">
    <div class="open">
      <div class="open-head">
        <span class="label">{{ title }}</span>
        <strong class="total">{{ formatIdr(total) }}</strong>
      </div>
      <div class="bar" aria-hidden="true">
        <template v-for="p in parts" :key="p.id">
          <span v-if="Number(p.amount) > 0" :style="{ flexGrow: Number(p.amount), backgroundColor: p.tone }" :class="{ dim: due && due !== p.id }" />
        </template>
      </div>
      <div class="parts">
        <button v-for="p in parts" :key="p.id" type="button" class="part" :class="{ on: due === p.id }" :aria-pressed="due === p.id" :disabled="p.count === 0 && due !== p.id" @click="emit('due', p.id)">
          <span class="dot" :style="{ backgroundColor: p.tone }" />
          <span class="part-label">{{ p.label }} <span class="count">{{ p.count }}</span></span>
          <span class="part-amount">{{ formatIdr(p.amount) }}</span>
        </button>
      </div>
    </div>
    <button v-for="t in todo" :key="t.id" type="button" class="todo" :class="{ on: status === t.id }" :aria-pressed="status === t.id" :disabled="t.count === 0 && status !== t.id" @click="emit('status', t.id)">
      <span class="label">{{ t.label }}</span>
      <strong class="todo-count">{{ t.count }}</strong>
      <span class="part-amount">{{ formatIdr(t.amount) }}</span>
    </button>
  </section>
</template>

<style scoped>
.strip {
  display: flex;
  flex-wrap: wrap;
  overflow: hidden;
  border: 1px solid var(--erp-border);
  border-radius: var(--erp-radius-lg);
  background-color: var(--erp-surface);
}

.open {
  flex: 1 1 520px;
  min-width: 0;
  padding: 14px 16px 8px;
}

.open-head {
  display: flex;
  align-items: baseline;
  gap: 12px;
}

.label {
  font-size: 13px;
  font-weight: 500;
  color: var(--erp-text-secondary);
}

.total {
  font-size: 20px;
  font-weight: 600;
  color: var(--erp-text-primary);
  font-variant-numeric: tabular-nums;
}

.bar {
  display: flex;
  gap: 2px;
  height: 8px;
  margin: 10px 0 6px;
  overflow: hidden;
  border-radius: 4px;
  background-color: var(--erp-surface-raised);
}

.bar span {
  min-width: 4px;
  transition: opacity 0.15s ease;
}

.bar .dim {
  opacity: 0.25;
}

.parts {
  display: flex;
  flex-wrap: wrap;
  gap: 4px 8px;
  margin-left: -8px;
}

.part {
  display: inline-flex;
  align-items: center;
  gap: 8px;
  padding: 6px 8px;
  border-radius: var(--erp-radius-sm);
  font-size: 13px;
  color: var(--erp-text-primary);
}

.dot {
  width: 8px;
  height: 8px;
  border-radius: 50%;
}

.count {
  margin-left: 2px;
  font-weight: 600;
  font-variant-numeric: tabular-nums;
}

.part-amount {
  font-size: 12px;
  color: var(--erp-text-secondary);
  font-variant-numeric: tabular-nums;
}

.todo {
  display: flex;
  flex: 0 1 170px;
  flex-direction: column;
  gap: 2px;
  padding: 14px 16px;
  border-left: 1px solid var(--erp-divider);
  text-align: left;
}

.todo-count {
  font-size: 20px;
  font-weight: 600;
  color: var(--erp-text-primary);
  font-variant-numeric: tabular-nums;
}

.part:not(:disabled):hover,
.todo:not(:disabled):hover {
  background-color: var(--erp-hover);
}

.part.on,
.todo.on {
  background-color: var(--erp-primary-soft);
}

.part:disabled,
.todo:disabled {
  cursor: default;
  opacity: 0.6;
}

.part:focus-visible,
.todo:focus-visible {
  outline: 2px solid var(--erp-focus-ring);
  outline-offset: -2px;
}

@media (max-width: 600px) {
  .todo {
    flex: 1 1 50%;
    border-top: 1px solid var(--erp-divider);
  }
}
</style>
