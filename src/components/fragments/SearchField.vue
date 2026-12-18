<script setup lang="ts">
import { ref, watch } from 'vue';

const props = withDefaults(
  defineProps<{
    modelValue: string;
    placeholder?: string;
    delay?: number;
    loading?: boolean;
    disabled?: boolean;
  }>(),
  {
    placeholder: 'Search…',
    delay: 350,
    loading: false,
    disabled: false,
  },
);

const emit = defineEmits<{
  (e: 'update:modelValue', value: string): void;
  (e: 'search', value: string): void;
  (e: 'clear'): void;
  /** Enter pressed (e.g. a barcode scanner finishing a code); emitted immediately, without the debounce. */
  (e: 'submit', value: string): void;
}>();

const fieldEl = ref<{ focus: () => void } | null>(null);
defineExpose({ focus: () => fieldEl.value?.focus() });

const localValue = ref(props.modelValue);
let timer: ReturnType<typeof setTimeout> | null = null;

watch(
  () => props.modelValue,
  (val) => {
    if (val !== localValue.value) {
      localValue.value = val;
    }
  },
);

function onInput(value: string | null) {
  const text = value ?? '';
  localValue.value = text;
  emit('update:modelValue', text);

  if (timer) clearTimeout(timer);
  timer = setTimeout(() => {
    emit('search', text);
  }, props.delay);
}

function onClear() {
  if (timer) clearTimeout(timer);
  localValue.value = '';
  emit('update:modelValue', '');
  emit('search', '');
  emit('clear');
}
</script>

<template>
  <v-text-field
    ref="fieldEl"
    class="erp-search-field"
    :class="{ 'is-active': localValue.length > 0 }"
    :model-value="localValue"
    :placeholder="placeholder"
    :aria-label="placeholder"
    :disabled="disabled"
    :clearable="!loading"
    clear-icon="mdi-close-circle"
    prepend-inner-icon="mdi-magnify"
    density="compact"
    hide-details
    single-line
    spellcheck="false"
    autocomplete="off"
    @update:model-value="onInput"
    @click:clear="onClear"
    @keydown.enter.prevent="emit('submit', localValue)"
  >
    <template v-if="loading" #append-inner>
      <v-progress-circular indeterminate size="16" width="2" color="primary" />
    </template>
  </v-text-field>
</template>

<style scoped>
.erp-search-field {
  --v-input-control-height: 38px;
  flex: 0 1 240px;
  min-width: 220px;
  max-width: 100%;
  font-size: 13px;
}

.erp-search-field :deep(.v-field) {
  background-color: var(--erp-surface);
  --v-field-padding-bottom: 0;
  --v-field-input-padding-top: 8px;
  --v-field-input-padding-bottom: 8px;
}

.erp-search-field :deep(.v-field__input) {
  min-height: 38px;
  font-size: 13px;
}

.erp-search-field :deep(.v-field__prepend-inner > .v-icon) {
  color: var(--erp-text-secondary);
  opacity: 1;
}

@media (max-width: 768px) {
  .erp-search-field {
    min-width: 0;
    flex: 1 1 auto;
  }
}
</style>
