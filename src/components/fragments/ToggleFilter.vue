<script setup lang="ts">
/** One on/off quick filter next to the segmented presets ("My quotations"). */
defineProps<{ modelValue: boolean; label: string; icon?: string }>();
const emit = defineEmits<{ (e: 'update:modelValue', value: boolean): void }>();
</script>

<template>
  <v-btn-toggle
    class="toggle-filter"
    :model-value="modelValue ? 'on' : undefined"
    density="compact"
    variant="text"
    color="primary"
    rounded="md"
    @update:model-value="emit('update:modelValue', $event === 'on')"
  >
    <v-btn value="on" class="toggle-btn text-none" :prepend-icon="icon" :aria-pressed="modelValue">{{ label }}</v-btn>
  </v-btn-toggle>
</template>

<style scoped>
.toggle-filter {
  flex-shrink: 0;
  height: 38px;
  border: 1px solid var(--erp-border-control);
  background-color: var(--erp-surface);
  overflow: hidden;
}

.toggle-filter .toggle-btn.v-btn {
  height: auto;
  align-self: stretch;
  padding: 0 14px;
  border-radius: 0;
  font-size: 13px;
  font-weight: 500;
  color: var(--erp-text-secondary);
}

.toggle-filter .toggle-btn.v-btn:hover {
  background-color: var(--erp-hover);
  color: var(--erp-text-primary);
}

.toggle-filter .toggle-btn.v-btn--active {
  background-color: var(--erp-primary-soft);
  color: var(--erp-text-primary);
  font-weight: 600;
}
</style>
