<script setup lang="ts">
/** The original document of a bill, beside the data typed from it */
defineProps<{ view: { url: string; name: string; isPdf: boolean }; removable?: boolean }>();
const emit = defineEmits<{ remove: []; hide: [] }>();
</script>

<template>
  <aside class="preview" aria-label="Original document">
    <header class="preview-head">
      <v-icon :icon="view.isPdf ? 'mdi-file-pdf-box' : 'mdi-file-image-outline'" size="18" />
      <span class="preview-name" :title="view.name">{{ view.name }}</span>
      <v-btn :href="view.url" target="_blank" rel="noopener" icon="mdi-open-in-new" size="small" variant="text" aria-label="Open the document in a new browser tab" />
      <v-btn v-if="removable" icon="mdi-close" size="small" variant="text" aria-label="Remove the document" @click="emit('remove')" />
      <v-btn v-else icon="mdi-chevron-double-right" size="small" variant="text" aria-label="Hide the document" @click="emit('hide')" />
    </header>
    <iframe v-if="view.isPdf" :src="view.url" :title="view.name" class="preview-body" />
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
