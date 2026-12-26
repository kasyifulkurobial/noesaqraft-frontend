<script setup lang="ts">
import { ref, watch } from 'vue';
import AppDatePicker from '@/components/common/AppDatePicker.vue';
import { formatDate } from '../invoicing.meta';

/** The days an expense is spread over (both dates or none) */
const props = defineProps<{ start: string | null; end: string | null; disabled?: boolean }>();
const emit = defineEmits<{ change: [start: string | null, end: string | null] }>();

const open = ref(false);
const from = ref<string | null>(null);
const until = ref<string | null>(null);
watch(open, (isOpen) => {
  if (!isOpen) return;
  from.value = props.start;
  until.value = props.end;
});

function apply(start: string | null, end: string | null) {
  emit('change', start, end);
  open.value = false;
}
</script>

<template>
  <v-menu v-model="open" :close-on-content-click="false" location="bottom start">
    <template #activator="{ props: menu }">
      <v-btn v-bind="menu" :disabled="disabled" variant="outlined" class="text-none period" :aria-label="start ? `Deferred ${formatDate(start)} to ${formatDate(end)}, change` : 'Set the deferred dates'">
        <template v-if="start">{{ formatDate(start) }} –<br />{{ formatDate(end) }}</template>
        <span v-else class="empty">Not deferred</span>
      </v-btn>
    </template>
    <v-card class="card" rounded="lg">
      <p class="text">The expense is booked month by month over this period.</p>
      <div class="dates">
        <AppDatePicker v-model="from" label="Start" density="compact" hide-details />
        <AppDatePicker v-model="until" label="End" density="compact" hide-details />
      </div>
      <p v-if="from && until && until < from" class="text problem" role="alert">The end is before the start.</p>
      <div class="buttons">
        <v-btn color="primary" elevation="0" class="text-none" :disabled="!from || !until || until < from" @click="apply(from, until)">Apply</v-btn>
        <v-btn v-if="start" variant="text" class="text-none" @click="apply(null, null)">Do not defer</v-btn>
      </div>
    </v-card>
  </v-menu>
</template>

<style scoped>
.period {
  width: 100%;
  min-height: 40px;
  height: auto;
  padding: 4px 10px;
  justify-content: flex-start;
  border-color: var(--erp-border-control);
  font-size: 13px;
  font-weight: 400;
  line-height: 1.35;
  text-align: left;
}

.empty {
  color: var(--erp-text-muted);
}

.card {
  width: 380px;
  max-width: 90vw;
  margin-top: 4px;
  padding: 16px;
  border: 1px solid var(--erp-border);
}

.text {
  margin: 0 0 12px;
  font-size: 13px;
  color: var(--erp-text-secondary);
}

.problem {
  margin: 8px 0 0;
  color: var(--erp-status-error);
}

.dates,
.buttons {
  display: flex;
  gap: 8px;
}

.buttons {
  margin-top: 12px;
}
</style>
