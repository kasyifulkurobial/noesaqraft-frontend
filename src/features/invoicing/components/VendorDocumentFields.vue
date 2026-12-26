<script setup lang="ts">
import { computed, onMounted, ref } from 'vue';
import { INCOTERMS, type FiscalPositionDto, type VendorDocumentFields } from '@nusa-erp/core-manifest';
import AppDatePicker from '@/components/common/AppDatePicker.vue';
import { taxesApi } from '@/features/taxes/taxes.service';
import { invoicingApi } from '../api/invoicing.service';
import { AUTO_POST_OPTIONS } from '../invoicing.meta';

/** The rarely needed fields of a bill or refund: closed until one of them holds something or the user opens them */
const props = defineProps<{
  modelValue: VendorDocumentFields;
  detectedPosition: string | null;
  refund: boolean;
}>();
const emit = defineEmits<{ 'update:modelValue': [value: VendorDocumentFields]; 'fiscal-position': [] }>();

const set = (patch: Partial<VendorDocumentFields>) => emit('update:modelValue', { ...props.modelValue, ...patch });

const positions = ref<FiscalPositionDto[]>([]);
const methods = ref<string[]>([]);
onMounted(async () => {
  const [fiscal, journals] = await Promise.all([taxesApi.listFiscalPositions().catch(() => []), invoicingApi.getJournals().catch(() => [])]);
  positions.value = fiscal.filter((p) => p.isActive || p.id === props.modelValue.fiscalPositionId);
  methods.value = [...new Set(journals.filter((j) => j.isActive).flatMap((j) => (props.refund ? j.inboundMethods : j.outboundMethods) ?? []))];
});

const incoterms = INCOTERMS.map((i) => ({ value: i.code, title: `${i.code} — ${i.name}` }));
const repeats = computed(() => ['monthly', 'quarterly', 'yearly'].includes(props.modelValue.autoPost ?? 'no'));
const filled = computed(() => {
  const v = props.modelValue;
  return [v.preferredMethod, v.fiscalPositionId, v.incoterm, v.autoPost !== 'no'].filter(Boolean).length;
});
</script>

<template>
  <details class="more" :open="filled > 0">
    <summary><v-icon icon="mdi-chevron-right" size="18" class="chevron" />Payment, tax and delivery details</summary>
    <div class="grid">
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
        :placeholder="detectedPosition ?? 'Detected from the vendor'"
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
        label="Posting"
        variant="outlined"
        density="comfortable"
        :hint="repeats ? 'Posts itself, then prepares the next one' : ''"
        persistent-hint
        @update:model-value="set({ autoPost: $event })"
      />
      <AppDatePicker v-if="repeats" :model-value="modelValue.autoPostUntil" label="Repeat until" hide-details @update:model-value="set({ autoPostUntil: $event })" />
      <slot />
    </div>
  </details>
</template>

<style scoped>
.more {
  margin-top: 12px;
  border-top: 1px solid var(--erp-divider);
}

.more summary {
  display: flex;
  align-items: center;
  gap: 4px;
  width: fit-content;
  padding: 12px 4px 0 0;
  font-size: 13px;
  font-weight: 500;
  color: var(--erp-link);
  cursor: pointer;
  list-style: none;
}

.more summary::-webkit-details-marker {
  display: none;
}

.more summary:focus-visible {
  outline: 2px solid var(--erp-focus-ring);
  outline-offset: 2px;
  border-radius: var(--erp-radius-sm);
}

.chevron {
  transition: transform 0.15s ease;
}

.more[open] .chevron {
  transform: rotate(90deg);
}

.grid {
  /* Chrome's ::details-content resets the inherited box-sizing, which made the fields taller */
  box-sizing: border-box;
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(240px, 1fr));
  align-items: start;
  gap: 12px 16px;
  margin-top: 16px;
}
</style>
