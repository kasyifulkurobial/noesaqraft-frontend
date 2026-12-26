<script setup lang="ts">
import { computed } from 'vue';
import { formatCalendarDate, todayIso } from '@/lib/date';

/** A due date with how far away it is, while there is still something to pay */
const props = defineProps<{ date: string | null; open: boolean }>();
const days = computed(() => (props.date ? Math.round((Date.parse(props.date.slice(0, 10)) - Date.parse(todayIso())) / 86_400_000) : 0));
const label = computed(() => {
  const n = Math.abs(days.value);
  if (n === 0) return 'today';
  const unit = `${n} day${n === 1 ? '' : 's'}`;
  return days.value < 0 ? `${unit} late` : `in ${unit}`;
});
</script>

<template>
  <span v-if="!date" class="wp-muted">—</span>
  <span v-else class="due" :class="{ late: open && days < 0, soon: open && days >= 0 && days < 7 }">
    {{ formatCalendarDate(date) }}<small v-if="open">{{ label }}</small>
  </span>
</template>

<style scoped>
.due small {
  display: block;
  font-size: 12px;
  color: var(--erp-text-secondary);
}

.late small {
  font-weight: 600;
  color: var(--erp-status-error);
}

.soon small {
  font-weight: 600;
  color: var(--erp-status-warning);
}
</style>
