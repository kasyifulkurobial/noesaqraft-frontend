<script setup lang="ts">
import { computed, onBeforeUnmount, ref } from 'vue';
import { UPLOAD_LIMIT, uploadSizeError } from '@/lib/upload';
import { contactsApiService } from '../contacts.service';

/** The photo or logo of a contact. It is kept here until the form is saved: `commit` sends it for the saved contact. */
const props = defineProps<{ contactId: string; imageUpdatedAt: string | null; person: boolean }>();
const emit = defineEmits<{ (e: 'changed'): void }>();

const input = ref<HTMLInputElement | null>(null);
const file = ref<File | null>(null);
const preview = ref<string | null>(null);
const removed = ref(false);
const error = ref('');

const src = computed(() => preview.value ?? (props.imageUpdatedAt && !removed.value ? contactsApiService.imageUrl(props.contactId, props.imageUpdatedAt) : null));
const noun = computed(() => (props.person ? 'photo' : 'logo'));

function clearPreview() {
  if (preview.value) URL.revokeObjectURL(preview.value);
  preview.value = null;
  file.value = null;
}
onBeforeUnmount(clearPreview);

function choose(e: Event) {
  const target = e.target as HTMLInputElement;
  const picked = target.files?.[0];
  target.value = '';
  if (!picked) return;
  error.value = '';
  if (!['image/png', 'image/jpeg'].includes(picked.type)) return void (error.value = 'Use a PNG or JPEG file');
  error.value = uploadSizeError(picked) ?? '';
  if (error.value) return;
  clearPreview();
  file.value = picked;
  preview.value = URL.createObjectURL(picked);
  removed.value = false;
  emit('changed');
}
function remove() {
  clearPreview();
  removed.value = true;
  error.value = '';
  emit('changed');
}

async function commit(contactId: string) {
  if (file.value) await contactsApiService.uploadImage(contactId, file.value);
  else if (removed.value && props.imageUpdatedAt) await contactsApiService.removeImage(contactId);
}
defineExpose({ commit });
</script>

<template>
  <div class="image-field">
    <input ref="input" type="file" accept="image/png,image/jpeg" class="d-none" @change="choose" />
    <button type="button" class="box" :class="{ person }" :aria-label="src ? `Change the ${noun}` : `Add a ${noun}`" @click="input?.click()">
      <img v-if="src" :src="src" alt="" />
      <template v-else>
        <v-icon icon="mdi-camera-plus-outline" size="26" />
        <span>Add {{ noun }}</span>
      </template>
    </button>
    <v-btn v-if="src" variant="text" size="x-small" class="text-none" @click="remove">Remove</v-btn>
    <span v-else class="hint">PNG or JPEG, {{ UPLOAD_LIMIT }}</span>
    <span v-if="error" class="error" role="alert">{{ error }}</span>
  </div>
</template>

<style scoped>
.image-field {
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 4px;
  width: 120px;
}

.box {
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  gap: 4px;
  width: 104px;
  height: 104px;
  overflow: hidden;
  border: 1px dashed var(--erp-border);
  border-radius: var(--erp-radius-lg);
  background-color: var(--erp-background);
  color: var(--erp-text-secondary);
  font-size: 12px;
  cursor: pointer;
}

.box.person {
  border-radius: 50%;
}

.box:hover {
  border-color: var(--erp-action);
  color: var(--erp-link);
}

.box:focus-visible {
  outline: 2px solid var(--erp-focus-ring);
  outline-offset: 2px;
}

.box img {
  width: 100%;
  height: 100%;
  object-fit: contain;
}

.box.person img {
  object-fit: cover;
}

.hint {
  font-size: 11px;
  color: var(--erp-text-secondary);
}

.error {
  font-size: 12px;
  text-align: center;
  color: var(--erp-status-error);
}
</style>
