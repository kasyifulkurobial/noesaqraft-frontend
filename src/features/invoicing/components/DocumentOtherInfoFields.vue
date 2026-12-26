<script setup lang="ts">
import { computed, onMounted, ref } from 'vue';
import { INCOTERMS, type FiscalPositionDto, type DocumentOtherInfo } from '@nusa-erp/core-manifest';
import AppDatePicker from '@/components/common/AppDatePicker.vue';
import { taxesApi } from '@/features/taxes/taxes.service';
import { invoicingApi } from '../api/invoicing.service';
import { AUTO_POST_OPTIONS } from '../invoicing.meta';
import DocumentJournalSelect from './DocumentJournalSelect.vue';

/** The fields of a document besides who, when and what */
const props = defineProps<{
  modelValue: DocumentOtherInfo;
  detectedPosition: string | null;
  partner: 'customer' | 'vendor';
  /** Money leaves when it is settled: decides which payment methods fit */
  outbound: boolean;
  companyName: string;
  canReview: boolean;
  salespeople: Array<{ value: string; title: string }>;
}>();
const emit = defineEmits<{ 'update:modelValue': [value: DocumentOtherInfo]; 'fiscal-position': [] }>();

const set = (patch: Partial<DocumentOtherInfo>) => emit('update:modelValue', { ...props.modelValue, ...patch });

const positions = ref<FiscalPositionDto[]>([]);
const methods = ref<string[]>([]);
onMounted(async () => {
  const [fiscal, journals] = await Promise.all([taxesApi.listFiscalPositions().catch(() => []), invoicingApi.getJournals().catch(() => [])]);
  positions.value = fiscal.filter((p) => p.isActive || p.id === props.modelValue.fiscalPositionId);
  methods.value = [...new Set(journals.filter((j) => j.isActive).flatMap((j) => (props.outbound ? j.outboundMethods : j.inboundMethods) ?? []))];
});

const incoterms = INCOTERMS.map((i) => ({ value: i.code, title: `${i.code} — ${i.name}` }));
const repeats = computed(() => ['monthly', 'quarterly', 'yearly'].includes(props.modelValue.autoPost ?? 'no'));
</script>

<template>
  <div class="grid">
    <v-autocomplete
      v-if="partner === 'customer'"
      :model-value="modelValue.salespersonId"
      :items="salespeople"
      label="Salesperson"
      clearable
      variant="outlined"
      density="comfortable"
      hide-details
      @update:model-value="set({ salespersonId: $event ?? null })"
    />
    <DocumentJournalSelect :model-value="modelValue.journalId" :vendor="partner === 'vendor'" @update:model-value="set({ journalId: $event })" />
    <v-text-field :model-value="companyName" label="Company" readonly variant="outlined" density="comfortable" hide-details />
    <v-combobox
      :model-value="modelValue.preferredMethod"
      :items="methods"
      label="Payment method"
      clearable
      variant="outlined"
      density="comfortable"
      hide-details
      @update:model-value="set({ preferredMethod: $event || null })"
    />
    <v-select
      :model-value="modelValue.fiscalPositionId"
      :items="positions"
      item-title="name"
      item-value="id"
      label="Fiscal position"
      :placeholder="detectedPosition ?? `Detected from the ${partner}`"
      persistent-placeholder
      clearable
      variant="outlined"
      density="comfortable"
      hide-details
      @update:model-value="set({ fiscalPositionId: $event ?? null }); emit('fiscal-position')"
    />
    <v-autocomplete :model-value="modelValue.incoterm" :items="incoterms" label="Incoterm" clearable variant="outlined" density="comfortable" hide-details @update:model-value="set({ incoterm: $event ?? null })" />
    <v-text-field
      :model-value="modelValue.incotermLocation"
      label="Incoterm location"
      placeholder="Port or place, e.g. Tanjung Priok"
      maxlength="100"
      variant="outlined"
      density="comfortable"
      hide-details
      @update:model-value="set({ incotermLocation: $event })"
    />
    <v-select
      :model-value="modelValue.autoPost"
      :items="AUTO_POST_OPTIONS"
      label="Auto-post"
      variant="outlined"
      density="comfortable"
      :hint="repeats ? 'Posts itself, then prepares the next one' : ''"
      persistent-hint
      @update:model-value="set({ autoPost: $event })"
    />
    <AppDatePicker v-if="repeats" :model-value="modelValue.autoPostUntil" label="Repeat until" hide-details @update:model-value="set({ autoPostUntil: $event })" />
    <slot />
    <v-checkbox
      :model-value="modelValue.reviewed"
      label="Reviewed"
      :disabled="!canReview"
      :hint="canReview ? 'Someone checked this document' : 'Ticked by someone who may review'"
      persistent-hint
      density="comfortable"
      color="primary"
      @update:model-value="set({ reviewed: Boolean($event) })"
    />
  </div>
</template>

<style scoped>
.grid {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(240px, 1fr));
  align-items: start;
  gap: 12px 16px;
}
</style>
