<script setup lang="ts">
/**
 * The fields of a configuration record page. In read-only mode (`readonly`, from `useRecordForm`) every field inside is
 * locked and shown quietly; Enter in a field saves while the form is being edited.
 */
defineProps<{ readonly: boolean }>();
const emit = defineEmits<{ submit: [] }>();
</script>

<template>
  <v-form :readonly="readonly" :class="['record-form-body', { 'is-readonly': readonly }]" @submit.prevent="!readonly && emit('submit')">
    <slot />
  </v-form>
</template>

<style>
/* Read-only record: values read as text, without the edit affordances (clear button, dropdown arrow, outline) */
.record-form-body.is-readonly .v-field {
  --v-field-border-opacity: 0.18;
  background: transparent;
}
.record-form-body.is-readonly .v-field__clearable,
.record-form-body.is-readonly .v-select__menu-icon {
  display: none;
}
.record-form-body.is-readonly .v-field__input,
.record-form-body.is-readonly .v-field__input input {
  cursor: default;
}
</style>
