<script setup lang="ts">
import { computed, nextTick, ref } from 'vue';
import { readPastedNumber } from './number-input';

/**
 * The one input for every quantity, price, percentage and count. It never holds anything but a number: whatever arrives
 * (typing, paste, drop, autofill, a mobile keyboard, undo) is reduced to digits, one decimal separator and, only when `min`
 * is negative, a leading minus. While it has focus it shows what is being typed, so emptying the field does not turn into a
 * value; when it loses focus it shows the stored number with thousands separators ("1.500.000"). The model is a number or
 * null, never a string or NaN. `emptyValue` is what an emptied field means (0 for a price); without it an empty field is
 * invalid and the last valid number stays in the model. Other attributes (label, density, prefix, suffix, hint,
 * error-messages, disabled...) go to the underlying `v-text-field`.
 */
const props = withDefaults(
  defineProps<{
    modelValue: number | string | null | undefined;
    min?: number;
    max?: number;
    /** Most decimals kept; 0 for whole numbers */
    decimals?: number;
    /** Whole numbers only (same as `:decimals="0"`) */
    integer?: boolean;
    /** What the arrow keys add or subtract */
    step?: number;
    /** What an emptied field stores; leave out to require a number */
    emptyValue?: number;
    /** An emptied field stores null (a value that is left to its default) */
    nullable?: boolean;
  }>(),
  { min: 0, max: 9_999_999_999_999, decimals: 2, integer: false, step: 1, emptyValue: undefined, nullable: false },
);

const emit = defineEmits<{ 'update:modelValue': [value: number | null] }>();

const focused = ref(false);
const draft = ref('');

const places = computed(() => (props.integer ? 0 : props.decimals));
const allowNegative = computed(() => props.min < 0);

const asNumber = (n: number | string | null | undefined): number | null => {
  if (n === null || n === undefined || n === '') return null;
  const v = Number(n);
  return Number.isFinite(v) ? v : null;
};
const text = (n: number | string | null | undefined) => {
  const v = asNumber(n);
  return v === null ? '' : String(v);
};
const shown = computed(() => {
  if (focused.value) return draft.value;
  const v = asNumber(props.modelValue);
  return v === null ? '' : v.toLocaleString('id-ID', { maximumFractionDigits: places.value });
});

type Parsed = { ok: true; value: number | null } | { ok: false };

function parse(raw: string): Parsed {
  if (raw === '' || raw === '.' || raw === '-' || raw === '-.') {
    if (props.nullable) return { ok: true, value: null };
    return props.emptyValue === undefined ? { ok: false } : { ok: true, value: props.emptyValue };
  }
  const n = Number(raw);
  if (!Number.isFinite(n) || n < props.min || n > props.max) return { ok: false };
  return { ok: true, value: n };
}

const invalid = computed(() => focused.value && !parse(draft.value).ok);

/** Keeps digits, the first decimal separator ("," counts as ".") and a leading minus where negatives are valid */
function sanitize(raw: string): string {
  const flat = raw.replace(/,/g, '.');
  const negative = allowNegative.value && flat.trimStart().startsWith('-');
  const dot = flat.indexOf('.');
  const whole = (dot < 0 ? flat : flat.slice(0, dot)).replace(/\D/g, '');
  const fraction = dot < 0 || places.value === 0 ? null : flat.slice(dot + 1).replace(/\D/g, '').slice(0, places.value);
  return `${negative ? '-' : ''}${whole}${fraction === null ? '' : `.${fraction}`}`;
}

/** Puts `raw` through the filters, writes the result into the input itself (so no rejected character stays visible) and emits it */
function apply(el: HTMLInputElement, raw: string, caret: number) {
  let cleaned = sanitize(raw);
  let position = sanitize(raw.slice(0, caret)).length;
  if (Number(cleaned) > props.max) {
    cleaned = draft.value;
    position = cleaned.length;
  }
  if (el.value !== cleaned) {
    el.value = cleaned;
    el.setSelectionRange(Math.min(position, cleaned.length), Math.min(position, cleaned.length));
  }
  draft.value = cleaned;
  const next = parse(cleaned);
  if (next.ok) emit('update:modelValue', next.value);
}

function onInput(event: Event) {
  if ((event as InputEvent).isComposing) return;
  const el = event.target as HTMLInputElement;
  apply(el, el.value, el.selectionStart ?? el.value.length);
}

function insertText(event: Event, inserted: string | undefined) {
  event.preventDefault();
  const el = event.target as HTMLInputElement;
  const piece = readPastedNumber(inserted ?? '');
  if (!piece || el.readOnly || el.disabled) return;
  const from = el.selectionStart ?? el.value.length;
  const to = el.selectionEnd ?? from;
  apply(el, el.value.slice(0, from) + piece + el.value.slice(to), from + piece.length);
}

function onKeydown(event: KeyboardEvent) {
  if (event.key !== 'ArrowUp' && event.key !== 'ArrowDown') return;
  const el = event.target as HTMLInputElement;
  event.preventDefault();
  if (el.readOnly || el.disabled || props.step <= 0) return;
  const current = draft.value === '' || draft.value === '.' || draft.value === '-' ? 0 : Number(draft.value);
  const moved = Math.min(props.max, Math.max(props.min, current + (event.key === 'ArrowUp' ? props.step : -props.step)));
  const next = String(Number(moved.toFixed(places.value)));
  apply(el, next, next.length);
}

function onFocus(event: FocusEvent) {
  draft.value = text(props.modelValue);
  focused.value = true;
  const el = event.target as HTMLInputElement | null;
  nextTick(() => el?.select());
}
</script>

<template>
  <v-text-field
    :model-value="shown"
    :inputmode="places > 0 ? 'decimal' : 'numeric'"
    autocomplete="off"
    class="number-field"
    :error="invalid"
    :aria-invalid="invalid || undefined"
    @focus="onFocus"
    @blur="focused = false"
    @input="onInput"
    @compositionend="onInput"
    @keydown="onKeydown"
    @paste="insertText($event, ($event as ClipboardEvent).clipboardData?.getData('text'))"
    @drop="insertText($event, ($event as DragEvent).dataTransfer?.getData('text'))"
  />
</template>

<style scoped>
.number-field :deep(input) {
  font-variant-numeric: tabular-nums;
}
</style>
