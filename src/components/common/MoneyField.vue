<script setup lang="ts">
import { computed } from 'vue';
import { readPastedNumber } from './number-input';

/** Whole-rupiah amount input with thousands separators ("100.000.000"); the model is a number, or null when empty. */
const props = withDefaults(defineProps<{ modelValue: number | null; prefix?: string; max?: number }>(), { prefix: 'Rp', max: 9_999_999_999_999 });
const emit = defineEmits<{ 'update:modelValue': [value: number | null] }>();

const format = (n: number | null) => (n === null ? '' : n.toLocaleString('id-ID'));
const display = computed(() => format(props.modelValue));

function onInput(e: Event) {
  reformat(e.target as HTMLInputElement);
}

/** A pasted or dropped text counts by its whole rupiah ("1.500,50" is 1.500); letters are dropped */
function insertText(e: Event, inserted: string | undefined) {
  e.preventDefault();
  const el = e.target as HTMLInputElement;
  const whole = readPastedNumber(inserted ?? '').split('.')[0]!.replace(/\D/g, '');
  if (!whole || el.readOnly || el.disabled) return;
  el.setRangeText(whole, el.selectionStart ?? el.value.length, el.selectionEnd ?? el.value.length, 'end');
  reformat(el);
}

function reformat(el: HTMLInputElement) {
  const caret = el.selectionStart ?? el.value.length;
  const digitsBefore = el.value.slice(0, caret).replace(/\D/g, '').length;
  const digits = el.value.replace(/\D/g, '').slice(0, String(props.max).length);
  const value = digits ? Math.min(Number(digits), props.max) : null;
  emit('update:modelValue', value);
  const text = format(value);
  el.value = text;
  let pos = 0;
  let seen = 0;
  while (pos < text.length && seen < digitsBefore) {
    if (/\d/.test(text[pos]!)) seen++;
    pos++;
  }
  el.setSelectionRange(pos, pos);
}
</script>

<template>
  <v-text-field
    :model-value="display"
    :prefix="prefix"
    inputmode="numeric"
    autocomplete="off"
    @input="onInput"
    @paste="insertText($event, ($event as ClipboardEvent).clipboardData?.getData('text'))"
    @drop="insertText($event, ($event as DragEvent).dataTransfer?.getData('text'))"
  />
</template>
