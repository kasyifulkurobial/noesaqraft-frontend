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
/* Read-only record: values cannot be clicked, focused or opened until Edit is pressed */
.record-form-body.is-readonly .v-input,
.record-form-body.is-readonly .v-selection-control,
.record-form-body.is-readonly .v-window .v-btn {
  pointer-events: none;
}
.record-form-body.is-readonly .v-window {
  overflow: visible;
}
.record-form-body.is-readonly .v-field {
  --v-field-border-opacity: 0.22;
  background: transparent;
}
.record-form-body.is-readonly .v-field__clearable,
.record-form-body.is-readonly .v-select__menu-icon,
.record-form-body.is-readonly .v-autocomplete__menu-icon {
  display: none;
}
.record-form-body.is-readonly .v-field__input,
.record-form-body.is-readonly .v-field__input input {
  cursor: default;
}
</style>
