<script setup lang="ts">
import { computed, onMounted, ref } from 'vue';
import { useRoute } from 'vue-router';
import { commercialApi } from '@/features/commercial/api';
import { useAuthStore } from '@/stores/auth';
import { useRecordForm } from '@/composables/useRecordForm';
import { useRecordTitle } from '@/composables/useRecordTitle';
import RecordHeader from '@/components/common/RecordHeader.vue';
import RecordFormDialogs from '@/components/common/RecordFormDialogs.vue';
import RecordFormBody from '@/components/common/RecordFormBody.vue';
import LoadingState from '@/components/common/LoadingState.vue';
import EmptyState from '@/components/common/EmptyState.vue';

const DEFAULT_COLOR = '#1664C0';
const HEX_COLOR = /^#[0-9a-f]{6}$/i;
const COLOR_PALETTE = [
  { name: 'Azure', hex: '#1664C0' },
  { name: 'Light azure', hex: '#6FA3E6' },
  { name: 'Emerald', hex: '#10B981' },
  { name: 'Teal', hex: '#0D9488' },
  { name: 'Sky blue', hex: '#0284C7' },
  { name: 'Indigo', hex: '#6366F1' },
  { name: 'Violet', hex: '#8B5CF6' },
  { name: 'Purple', hex: '#A855F7' },
  { name: 'Rose', hex: '#F43F5E' },
  { name: 'Pink', hex: '#EC4899' },
  { name: 'Amber', hex: '#F59E0B' },
  { name: 'Orange', hex: '#F97316' },
  { name: 'Charcoal', hex: '#334155' },
  { name: 'Slate', hex: '#64748B' },
];

const route = useRoute();
const auth = useAuthStore();
const base = route.path.startsWith('/crm') ? '/crm/tags' : '/sales/tags';
const id = computed(() => route.params.id as string | undefined);
const isEdit = computed(() => Boolean(id.value));
const canManage = computed(() => auth.hasPermission('sales.manage') || auth.hasPermission('crm.manage'));

const form = ref({ name: '', colorHex: DEFAULT_COLOR });
const savedName = ref('');
const loading = ref(true);
const loadError = ref<string | null>(null);
const showErrors = ref(false);

const errors = computed(() => {
  const name = form.value.name.trim();
  return {
    name: !name ? 'Enter the tag name' : name.length > 100 ? 'The name can have at most 100 characters' : '',
    colorHex: HEX_COLOR.test(form.value.colorHex) ? '' : 'Choose a color',
  };
});
const nameError = computed(() => (showErrors.value ? errors.value.name : ''));
const isSelected = (hex: string) => form.value.colorHex.toLowerCase() === hex.toLowerCase();

const recordForm = useRecordForm(form, {
  listPath: base,
  recordPath: (rid) => `${base}/${rid}`,
  canManage,
  isEdit,
  save,
});

useRecordTitle(() => savedName.value, true);

onMounted(async () => {
  try {
    if (id.value) {
      // The API has no single-tag read; the list is small and already company-scoped
      const tag = (await commercialApi.listTags()).find((t) => t.id === id.value);
      if (!tag) throw new Error('This tag does not exist or was deleted.');
      savedName.value = tag.name;
      form.value = { name: tag.name, colorHex: tag.colorHex && HEX_COLOR.test(tag.colorHex) ? tag.colorHex : DEFAULT_COLOR };
      recordForm.markClean();
    }
  } catch (err) {
    loadError.value = err instanceof Error ? err.message : 'The tag could not be loaded';
  } finally {
    loading.value = false;
  }
});

async function save() {
  showErrors.value = true;
  if (Object.values(errors.value).some(Boolean)) return;
  const payload = { name: form.value.name.trim(), colorHex: form.value.colorHex };
  await recordForm.commit(async () => {
    const saved = isEdit.value ? await commercialApi.updateTag(id.value!, payload) : await commercialApi.createTag(payload);
    savedName.value = saved.name;
    return { id: saved.id, title: saved.name };
  });
}
</script>

<template>
  <div class="wp-page pa-4 pa-md-6">
    <LoadingState v-if="loading" :rows="3" :columns="3" />
    <EmptyState v-else-if="loadError" icon="mdi-alert-circle-outline" title="The tag could not be loaded" :description="loadError" />

    <template v-else>
      <RecordHeader
        :title="isEdit ? savedName : 'New tag'"
        :subtitle="isEdit ? undefined : 'A label with a color, shared by CRM leads, opportunities and sales orders.'"
        :actions="recordForm.actions.value"
      />

      <v-alert v-if="recordForm.error.value" type="error" variant="tonal" density="compact" class="mb-4" closable @click:close="recordForm.error.value = null">
        {{ recordForm.error.value }}
      </v-alert>

      <RecordFormBody :readonly="recordForm.readonly.value" @submit="save">
        <v-card variant="outlined" class="pa-4 mb-4">
          <h2 class="wp-section-title">Tag details</h2>
          <v-text-field
            v-model="form.name"
            label="Tag name *"
            placeholder="e.g. VIP, Retail, Prospect 2026"
            variant="outlined"
            density="comfortable"
            maxlength="100"
            class="name-field"
            :error-messages="nameError"
          />

          <div class="mb-4">
            <div id="tag-color-label" class="color-label">Tag color *</div>
            <div class="color-palette" role="group" aria-labelledby="tag-color-label">
              <button
                v-for="color in COLOR_PALETTE"
                :key="color.hex"
                type="button"
                class="swatch"
                :class="{ 'is-selected': isSelected(color.hex) }"
                :style="{ backgroundColor: color.hex }"
                :title="color.name"
                :aria-label="color.name"
                :aria-pressed="isSelected(color.hex)"
                :disabled="recordForm.readonly.value"
                @click="form.colorHex = color.hex"
              >
                <v-icon v-if="isSelected(color.hex)" icon="mdi-check" size="16" color="white" />
              </button>
              <label class="swatch swatch-custom" title="Pick a custom color">
                <input v-model="form.colorHex" type="color" class="sr-only" aria-label="Custom color" :disabled="recordForm.readonly.value" />
                <v-icon icon="mdi-palette" size="18" />
              </label>
            </div>
          </div>

          <div class="preview-row d-flex align-center gap-2">
            <span class="wp-muted">Preview</span>
            <v-chip size="small" variant="flat" :style="{ backgroundColor: form.colorHex + '22', color: form.colorHex, border: `1px solid ${form.colorHex}` }">
              {{ form.name.trim() || 'Tag name' }}
            </v-chip>
            <span class="wp-muted wp-num">{{ form.colorHex }}</span>
          </div>
        </v-card>
      </RecordFormBody>
    </template>

    <RecordFormDialogs
      v-model:discard-open="recordForm.discardOpen.value"
      v-model:delete-open="recordForm.deleteOpen.value"
      v-model:notice="recordForm.notice.value"
      :deleting="recordForm.deleting.value"
      :delete-message="`Delete the tag &quot;${savedName}&quot;? This cannot be undone.`"
      @confirm-discard="recordForm.confirmDiscard"
      @confirm-delete="recordForm.erase(() => commercialApi.deleteTag(id!))"
    />
  </div>
</template>

<style scoped>
.name-field {
  max-width: 480px;
  margin-bottom: 8px;
}
.color-label {
  margin-bottom: 8px;
  font-size: var(--erp-fs-label, 13px);
  font-weight: 500;
  color: var(--erp-text-secondary);
}
.color-palette {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 10px;
}
.swatch {
  display: flex;
  align-items: center;
  justify-content: center;
  width: 32px;
  height: 32px;
  border: 2px solid transparent;
  border-radius: 50%;
  cursor: pointer;
}
.swatch:disabled {
  cursor: default;
  opacity: 0.6;
}
.swatch:focus-visible,
.swatch-custom:focus-within {
  outline: 2px solid var(--erp-focus-ring);
  outline-offset: 2px;
}
.swatch.is-selected {
  border-color: var(--erp-surface);
  box-shadow: 0 0 0 2px var(--erp-action);
}
.swatch-custom {
  position: relative;
  overflow: hidden;
  border: 1px dashed var(--erp-border-control);
  background-color: var(--erp-surface-raised);
  color: var(--erp-text-secondary);
}
.preview-row {
  padding: 8px 12px;
  background-color: var(--erp-surface-raised);
  border-radius: var(--erp-radius-md);
}
.sr-only {
  position: absolute;
  width: 1px;
  height: 1px;
  margin: -1px;
  padding: 0;
  overflow: hidden;
  clip: rect(0, 0, 0, 0);
  border: 0;
}
</style>
