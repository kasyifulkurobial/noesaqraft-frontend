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
.record-form-body.is-readonly .v-field:not(.v-field--active) .v-label.v-field-label:not(.v-field-label--floating) {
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
.record-form-body.is-readonly .v-field:not(.v-field--active):not(:has(.v-chip)) .v-field__input::before {
  content: '—';
  color: var(--erp-text-muted, #94a3b8);
  font-weight: 400;
  line-height: inherit;
  pointer-events: none;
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
</style>
