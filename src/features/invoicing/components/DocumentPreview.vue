<script setup lang="ts">
import type { BillDocumentView } from '../composables/useBillDocument';

/** A bill on paper, beside its data: the vendor's own file when there is one, else the document made from the bill */
defineProps<{ view: BillDocumentView | null; removable?: boolean; loading?: boolean }>();
const emit = defineEmits<{ remove: []; hide: [] }>();
</script>

<template>
  <aside v-if="!view" class="preview blank" aria-label="Document preview">
    <v-progress-circular v-if="loading" indeterminate size="24" color="primary" aria-label="Loading the document" />
    <p v-else class="blank-text">The preview could not be loaded.</p>
  </aside>
  <aside v-else class="preview" aria-label="Document preview">
    <header class="preview-head">
      <v-icon :icon="view.isPdf ? 'mdi-file-pdf-box' : 'mdi-file-image-outline'" size="18" />
      <span class="preview-name" :title="view.name">{{ view.name }}</span>
      <v-btn :href="view.url" target="_blank" rel="noopener" icon="mdi-open-in-new" size="small" variant="text" aria-label="Open the document in a new browser tab" />
      <v-btn v-if="removable" icon="mdi-close" size="small" variant="text" aria-label="Remove the document" @click="emit('remove')" />
      <v-btn v-else icon="mdi-chevron-double-right" size="small" variant="text" aria-label="Hide the document" @click="emit('hide')" />
    </header>
    <iframe v-if="view.isPdf" :src="`${view.url}#navpanes=0&view=FitH`" :title="view.name" class="preview-body" />
    <div v-else class="preview-body image"><img :src="view.url" :alt="view.name" /></div>
  </aside>
</template>

<style scoped>
.preview {
  display: flex;
  flex-direction: column;
  height: calc(100vh - 140px);
  min-height: 420px;
  overflow: hidden;
  border: 1px solid var(--erp-border);
  border-radius: var(--erp-radius-lg);
  background-color: var(--erp-surface);
}

.preview.blank {
  align-items: center;
  justify-content: center;
  gap: 12px;
  height: auto;
  min-height: 260px;
  padding: 16px;
  text-align: center;
}

.blank-text {
  margin: 0;
  font-size: 13px;
  color: var(--erp-text-secondary);
}

.preview-head {
  display: flex;
  align-items: center;
  gap: 8px;
  padding: 4px 4px 4px 12px;
  border-bottom: 1px solid var(--erp-divider);
  color: var(--erp-text-secondary);
}

.preview-name {
  flex: 1;
  min-width: 0;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
  font-size: 13px;
  font-weight: 500;
}

.preview-body {
  flex: 1;
  width: 100%;
  min-height: 0;
  border: 0;
  background-color: var(--erp-surface-raised);
}

.image {
  overflow: auto;
}

.image img {
  display: block;
  width: 100%;
  height: auto;
}
</style>
