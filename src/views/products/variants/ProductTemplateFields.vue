<script setup lang="ts">
import { computed } from 'vue';
import type { UomDto } from '@nusa-erp/core-manifest';
import { useModuleRegistryStore } from '@/stores/moduleRegistry';
import MoneyField from '@/components/common/MoneyField.vue';

export interface TemplateForm {
  name: string;
  skuPrefix: string;
  productType: 'GOODS' | 'SERVICE' | 'COMBO';
  baseUomId: string | null;
  categoryId: string | null;
  salePrice: number | null;
  purchasePrice: number | null;
  salesInvoicePolicy: 'ORDERED' | 'DELIVERED';
  purchasePolicy: 'ORDERED' | 'RECEIVED';
  trackingMethod: 'NONE' | 'LOT' | 'SERIAL';
  description?: string | null;
  quotationDescription?: string | null;
  saleWarning?: string | null;
  optionalProductIds?: string[];
  comboIds?: string[];
  variantSelection?: 'CONFIGURATOR' | 'GRID';
  isFavorite?: boolean;
  canBeSold?: boolean;
  canBePurchased?: boolean;
  weight?: number | null;
  volume?: number | null;
  saleTaxCodeId?: string | null;
  purchaseTaxCodeId?: string | null;
  avataxCategoryId?: string | null;
  invoiceMailTemplateId?: string | null;
  tagIds?: string[];
}

/** The template fields shared by the create page and the record page; the type and the base unit are fixed once the template exists. */
const props = defineProps<{
  uoms: UomDto[];
  categories: Array<{ id: string; name: string; completeName?: string }>;
  existing?: boolean;
}>();
const form = defineModel<TemplateForm>({ required: true });
const registry = useModuleRegistryStore();
const hasInventory = computed(() => registry.isModuleInstalled('inventory'));
const hasPurchase = computed(() => registry.isModuleInstalled('purchase'));

const uomItems = computed(() => props.uoms.filter((u) => u.isActive || u.id === form.value.baseUomId).map((u) => ({ value: u.id, title: `${u.name} (${u.symbol})` })));
const categoryItems = computed(() => props.categories.map((c) => ({ value: c.id, title: c.completeName || c.name })));
const isGoods = computed(() => form.value.productType === 'GOODS');
</script>

<template>
  <div class="wp-form-grid">
    <v-text-field v-model="form.name" label="Name *" placeholder="Polo shirt" density="comfortable" variant="outlined" maxlength="200" />
    <v-text-field
      v-model="form.skuPrefix"
      label="SKU prefix *"
      placeholder="POLO"
      hint="Variant SKU: PREFIX-CODE-CODE"
      persistent-hint
      density="comfortable"
      variant="outlined"
      maxlength="20"
    />
    <v-autocomplete
      v-model="form.productType"
      :items="[
        { value: 'GOODS', title: 'Goods (stocked)' },
        { value: 'SERVICE', title: 'Service' },
        { value: 'COMBO', title: 'Combo' },
      ]"
      label="Type *"
      density="comfortable"
      variant="outlined"
      :readonly="existing"
    />
    <v-autocomplete v-model="form.baseUomId" :items="uomItems" label="Base unit *" density="comfortable" variant="outlined" :readonly="existing" />
    <v-autocomplete v-model="form.categoryId" :items="categoryItems" label="Category" clearable density="comfortable" variant="outlined" />
    <MoneyField v-model="form.salePrice" label="Sales Price" density="comfortable" variant="outlined" />
    <MoneyField v-model="form.purchasePrice" label="Cost" density="comfortable" variant="outlined" />
    <v-autocomplete
      v-if="form.canBeSold !== false"
      v-model="form.salesInvoicePolicy"
      :items="[{ value: 'ORDERED', title: 'Ordered quantities' }, { value: 'DELIVERED', title: 'Delivered quantities' }]"
      label="Invoicing policy"
      density="comfortable"
      variant="outlined"
    />
    <v-autocomplete
      v-if="isGoods && hasPurchase"
      v-model="form.purchasePolicy"
      :items="[{ value: 'ORDERED', title: 'Ordered quantities' }, { value: 'RECEIVED', title: 'Received quantities' }]"
      label="Purchase billing policy"
      density="comfortable"
      variant="outlined"
    />
    <v-autocomplete
      v-if="isGoods && hasInventory"
      v-model="form.trackingMethod"
      :items="[{ value: 'NONE', title: 'No tracking' }, { value: 'LOT', title: 'By unique lots' }, { value: 'SERIAL', title: 'By unique serial number' }]"
      :label="existing ? 'Inventory tracking (for new variants)' : 'Inventory tracking'"
      density="comfortable"
      variant="outlined"
    />
  </div>
</template>
