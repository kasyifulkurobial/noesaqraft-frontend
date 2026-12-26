<script setup lang="ts">
import { computed, onMounted, ref } from 'vue';
import type { FinancialJournalDto } from '@nusa-erp/core-manifest';
import { invoicingApi } from '../api/invoicing.service';

/** The sales or purchase journal of a document; null = the default one, which is shown as chosen */
const props = defineProps<{ modelValue: string | null | undefined; vendor: boolean; label?: string }>();
const emit = defineEmits<{ 'update:modelValue': [value: string] }>();

const journals = ref<FinancialJournalDto[]>([]);
onMounted(async () => (journals.value = await invoicingApi.getJournals().catch(() => [])));
const items = computed(() =>
  journals.value
    .filter((j) => j.type === (props.vendor ? 'PURCHASE' : 'SALES') && (j.isActive || j.id === props.modelValue))
    .map((j) => ({ value: j.id, title: `${j.code} · ${j.name}` })),
);
const chosen = computed(() => props.modelValue ?? journals.value.find((j) => j.code === (props.vendor ? 'BILL' : 'INV'))?.id ?? null);
</script>

<template>
  <v-select
    :model-value="chosen"
    :items="items"
    :label="label ?? 'Journal'"
    variant="outlined"
    density="comfortable"
    hint="Decides the number and where it is booked"
    persistent-hint
    @update:model-value="emit('update:modelValue', $event)"
  />
</template>
