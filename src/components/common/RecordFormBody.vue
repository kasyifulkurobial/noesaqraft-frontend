<script setup lang="ts">
/**
 * The fields of a configuration record page. In read-only mode (`readonly`, from `useRecordForm`) every form input
 * is locked, non-clickable, and shown quietly until the user clicks Edit; Enter in a field saves while editing.
 */
const props = defineProps<{ readonly: boolean }>();
const emit = defineEmits<{ submit: [] }>();

function onFocusIn(event: FocusEvent) {
  if (!props.readonly) return;
  const target = event.target as HTMLElement | null;
  // [data-live]: a try-it-out control that is not part of the record (e.g. a preview's example) stays usable
  if (target?.closest('[data-live]')) return;
  if (target && target.closest('.v-input, .v-selection-control')) {
    target.blur();
  }
}
</script>

<template>
  <v-form
    :readonly="readonly"
    :class="['record-form-body', { 'is-readonly': readonly }]"
    @focusin.capture="onFocusIn"
    @submit.prevent="!readonly && emit('submit')"
  >
    <slot />
  </v-form>
</template>

<style>
/* Read-only record: values cannot be clicked, focused or opened until Edit is pressed;
   input boxes are hidden (Odoo-style flat display) and appear only when editing or creating. */
.record-form-body.is-readonly .v-input,
.record-form-body.is-readonly .v-selection-control,
.record-form-body.is-readonly .v-window .v-btn {
  pointer-events: none;
}
.record-form-body.is-readonly .v-window {
  overflow: visible;
}
.record-form-body.is-readonly .v-field {
  --v-field-border-opacity: 0;
  background: transparent !important;
  box-shadow: none !important;
}
.record-form-body.is-readonly .v-field--variant-outlined {
  border-bottom: 1px solid rgba(var(--v-border-color), 0.1);
  border-radius: 0;
}
.record-form-body.is-readonly .v-field--variant-underlined {
  --v-field-border-opacity: 0.12;
}
.record-form-body.is-readonly .v-field__outline__start,
.record-form-body.is-readonly .v-field__outline__end,
.record-form-body.is-readonly .v-field__outline__notch::before,
.record-form-body.is-readonly .v-field__outline__notch::after {
  border-color: transparent !important;
}
.record-form-body.is-readonly .v-field__clearable,
.record-form-body.is-readonly .v-select__menu-icon,
.record-form-body.is-readonly .v-autocomplete__menu-icon,
.record-form-body.is-readonly .v-chip__close {
  display: none;
}
.record-form-body.is-readonly .v-field:not(.v-field--active):not(.v-field--variant-underlined) .v-label.v-field-label:not(.v-field-label--floating) {
  visibility: hidden;
}
.record-form-body.is-readonly .v-field:not(.v-field--active) .v-label.v-field-label--floating {
  visibility: unset;
  opacity: 0.78;
}
.record-form-body.is-readonly .v-field:not(.v-field--active) input::placeholder,
.record-form-body.is-readonly .v-field:not(.v-field--active) textarea::placeholder {
  color: transparent !important;
  opacity: 0 !important;
}
.record-form-body.is-readonly .v-field:not(.v-field--active):not(:has(.v-chip)):not(:has(.v-select__selection)):not(:has(.v-autocomplete__selection)) .v-field__field {
  position: relative;
}
.record-form-body.is-readonly .v-field:not(.v-field--active):not(:has(.v-chip)):not(:has(.v-select__selection)):not(:has(.v-autocomplete__selection)) .v-field__field::before {
  content: '—';
  position: absolute;
  left: var(--v-field-padding-start, 16px);
  top: 50%;
  transform: translateY(-42%);
  color: var(--erp-text-muted, #94a3b8);
  font-weight: 400;
  line-height: 1;
  pointer-events: none;
}
.record-form-body.is-readonly .v-field--variant-underlined:not(.v-field--active) .v-field__field::before {
  left: 0;
  transform: translateY(-20%);
}
.record-form-body.is-readonly .v-field--app-date-empty .v-field__field::before,
.record-form-body.is-readonly input[type='date']:not(:valid)::-webkit-datetime-edit {
  color: transparent;
}
.record-form-body.is-readonly .v-field__prepend-inner .v-icon,
.record-form-body.is-readonly .v-field__append-inner .v-icon {
  opacity: 0.45;
}
.record-form-body.is-readonly .v-selection-control {
  opacity: 0.88;
}
.record-form-body.is-readonly .v-field__input,
.record-form-body.is-readonly .v-field__input input,
.record-form-body.is-readonly .v-field__input textarea {
  cursor: default;
}
.record-form-body.is-readonly [data-live] .v-input {
  pointer-events: auto;
}
.record-form-body.is-readonly [data-live] .v-field__input input {
  cursor: text;
}
</style>
