<script setup lang="ts">
import { computed, ref } from 'vue';

/**
 * Number input for line editors. While it has focus it shows what is being typed, so emptying the field does not
 * turn into a value; when it loses focus it shows the stored number with thousands separators ("1.500.000").
 * `emptyValue` is what an emptied field means (0 for a price); without it an empty field is invalid and the
 * last valid number stays in the model.
 */
const props = withDefaults(
  defineProps<{
    modelValue: number | null | undefined;
    min?: number;
    max?: number;
    /** Most decimals kept */
    decimals?: number;
    /** What an emptied field stores; leave out to require a number */
    emptyValue?: number;
    /** An emptied field stores null (a value that is left to its default) */
    nullable?: boolean;
    placeholder?: string;
    ariaLabel?: string;
  }>(),
  { min: 0, max: 9_999_999_999_999, decimals: 2, emptyValue: undefined, nullable: false, placeholder: undefined, ariaLabel: undefined },
);

const emit = defineEmits<{ 'update:modelValue': [value: number | null] }>();

const focused = ref(false);
const draft = ref('');

const text = (n: number | null | undefined) => (n === null || n === undefined || Number.isNaN(Number(n)) ? '' : String(Number(n)));
const shown = computed(() => {
  if (focused.value) return draft.value;
  const n = props.modelValue;
  return n === null || n === undefined ? '' : Number(n).toLocaleString('id-ID', { maximumFractionDigits: props.decimals });
});

type Parsed = { ok: true; value: number | null } | { ok: false };

function parse(raw: string): Parsed {
  if (raw === '' || raw === '.') {
    if (props.nullable) return { ok: true, value: null };
    return props.emptyValue === undefined ? { ok: false } : { ok: true, value: props.emptyValue };
  }
  const n = Number(raw);
  if (!Number.isFinite(n) || n < props.min || n > props.max) return { ok: false };
  return { ok: true, value: n };
}

const invalid = computed(() => focused.value && !parse(draft.value).ok);

function onInput(value: string) {
  let cleaned = value.replace(',', '.').replace(/[^\d.]/g, '');
  const dot = cleaned.indexOf('.');
  if (dot >= 0) cleaned = cleaned.slice(0, dot + 1) + cleaned.slice(dot + 1).replace(/\./g, '').slice(0, props.decimals);
  if (props.decimals === 0) cleaned = cleaned.replace('.', '');
  if (Number(cleaned) > props.max) cleaned = text(props.max);
  draft.value = cleaned;
  const next = parse(cleaned);
  if (next.ok) emit('update:modelValue', next.value);
}

function onFocus(event: FocusEvent) {
  draft.value = text(props.modelValue);
  focused.value = true;
  (event.target as HTMLInputElement | null)?.select();
}
</script>

<template>
  <v-text-field
    :model-value="shown"
    inputmode="decimal"
    variant="outlined"
    density="compact"
    hide-details
    class="number-field"
    :error="invalid"
    :placeholder="placeholder"
    :aria-label="ariaLabel"
    :aria-invalid="invalid || undefined"
    @focus="onFocus"
    @blur="focused = false"
    @update:model-value="onInput"
  />
</template>

<style scoped>
.number-field :deep(input) {
  font-variant-numeric: tabular-nums;
}
</style>
