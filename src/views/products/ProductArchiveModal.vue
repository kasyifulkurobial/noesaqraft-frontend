<script setup lang="ts">
import { computed } from 'vue';
import type { ProductListItemDto, ProductDetailDto } from '@nusa-erp/core-manifest';
import { useProductsStore } from '@/stores/products';
import ConfirmDialog from '@/components/common/ConfirmDialog.vue';

const props = defineProps<{
  modelValue: boolean;
  product: ProductListItemDto | ProductDetailDto | null;
  actionType: 'archive' | 'restore';
}>();

const emit = defineEmits<{
  (e: 'update:modelValue', value: boolean): void;
  (e: 'confirmed'): void;
}>();

const productsStore = useProductsStore();

const isArchive = computed(() => props.actionType === 'archive');

const message = computed(() => {
  const label = `"${props.product?.name ?? ''}" (${props.product?.internalReference || 'no SKU'})`;
  return isArchive.value
    ? `${label} is removed from the active catalog. Its history is kept.`
    : `${label} becomes active again and can be selected in sales and purchase documents.`;
});

async function handleConfirm() {
  if (!props.product) return;

  let success = false;
  if (isArchive.value) {
    success = await productsStore.archiveProduct(props.product.id);
  } else {
    success = await productsStore.restoreProduct(props.product.id);
  }

  if (success) {
    emit('confirmed');
    emit('update:modelValue', false);
  }
}
</script>

<template>
  <ConfirmDialog
    :model-value="modelValue"
    :title="isArchive ? 'Archive this product?' : 'Restore this product?'"
    :message="message"
    :confirm-text="isArchive ? 'Archive' : 'Restore'"
    :color="isArchive ? 'warning' : 'primary'"
    :icon="isArchive ? 'mdi-archive-arrow-down-outline' : 'mdi-restore'"
    :loading="productsStore.isSaving"
    @update:model-value="$emit('update:modelValue', $event)"
    @confirm="handleConfirm"
  />
</template>
