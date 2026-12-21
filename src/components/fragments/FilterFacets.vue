<script setup lang="ts">
export interface FilterFacet {
  key: string;
  /** "Customer: PT Maju Bersama" */
  label: string;
}

defineProps<{ facets: FilterFacet[] }>();
const emit = defineEmits<{ (e: 'remove', key: string): void }>();
</script>

<template>
  <div v-if="facets.length" class="facets" role="group" aria-label="Active filters">
    <v-chip
      v-for="facet in facets"
      :key="facet.key"
      size="small"
      variant="outlined"
      closable
      close-label="Remove filter"
      class="facet"
      @click:close="emit('remove', facet.key)"
    >
      {{ facet.label }}
    </v-chip>
  </div>
</template>

<style scoped>
.facets {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 6px;
  margin-bottom: 12px;
}

.facet {
  max-width: 100%;
  color: var(--erp-text-primary);
  border-color: var(--erp-border-control);
  background-color: var(--erp-primary-soft);
}
</style>
