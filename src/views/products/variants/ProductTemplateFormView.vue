<script setup lang="ts">
import { computed, onMounted, ref } from 'vue';
import type { ProductAttributeDto, UomDto } from '@nusa-erp/core-manifest';
import EmptyState from '@/components/common/EmptyState.vue';
import LoadingState from '@/components/common/LoadingState.vue';
import RecordFormBody from '@/components/common/RecordFormBody.vue';
import RecordFormDialogs from '@/components/common/RecordFormDialogs.vue';
import RecordHeader from '@/components/common/RecordHeader.vue';
import { useRecordForm } from '@/composables/useRecordForm';
import { productsApiService } from '@/features/products/products.service';
import { variantsApi } from '@/features/products/variants.service';
import { useAuthStore } from '@/stores/auth';
import ProductTemplateFields, { type TemplateForm } from './ProductTemplateFields.vue';

const auth = useAuthStore();
const attributes = ref<ProductAttributeDto[]>([]);
const uoms = ref<UomDto[]>([]);
const categories = ref<Array<{ id: string; name: string; completeName?: string }>>([]);
const loading = ref(true);
const loadError = ref<string | null>(null);

const form = ref<TemplateForm & { attributeIds: string[] }>({
  name: '',
  skuPrefix: '',
  productType: 'GOODS',
  baseUomId: null,
  categoryId: null,
  salePrice: 0,
  purchasePrice: 0,
  salesInvoicePolicy: 'ORDERED',
  purchasePolicy: 'ORDERED',
  trackingMethod: 'NONE',
  attributeIds: [],
});

const problem = computed(() => {
  const f = form.value;
  if (f.name.trim().length < 2) return 'Enter the template name';
  if (!/^[A-Za-z0-9]{2,20}$/.test(f.skuPrefix)) return 'SKU prefix: 2–20 letters or digits';
  if (!f.baseUomId) return 'Select the base unit';
  if (f.attributeIds.length < 1 || f.attributeIds.length > 3) return 'Select 1–3 variant attributes';
  return null;
});

const recordForm = useRecordForm(form, {
  listPath: '/products/templates',
  recordPath: (id) => `/products/templates/${id}`,
  canManage: computed(() => auth.hasPermission('products.create')),
  isEdit: computed(() => false),
  save,
});

onMounted(async () => {
  try {
    const [a, u, c] = await Promise.all([variantsApi.getAttributes(), productsApiService.getUoms(), productsApiService.getCategories().catch(() => [])]);
    attributes.value = a;
    uoms.value = u;
    categories.value = c as Array<{ id: string; name: string }>;
    form.value.baseUomId = u.find((x) => x.symbol === 'pcs')?.id ?? u[0]?.id ?? null;
    recordForm.markClean();
  } catch (err) {
    loadError.value = err instanceof Error ? err.message : 'Could not load the form data';
  } finally {
    loading.value = false;
  }
});

async function save() {
  recordForm.error.value = problem.value;
  if (problem.value) return;
  const f = form.value;
  await recordForm.commit(async () => {
    const t = await variantsApi.createTemplate({
      name: f.name.trim(),
      skuPrefix: f.skuPrefix.toUpperCase(),
      productType: f.productType,
      baseUomId: f.baseUomId!,
      categoryId: f.categoryId,
      salePrice: f.salePrice ?? 0,
      purchasePrice: f.purchasePrice ?? 0,
      salesInvoicePolicy: f.salesInvoicePolicy,
      purchasePolicy: f.purchasePolicy,
      trackingMethod: f.productType === 'GOODS' ? f.trackingMethod : 'NONE',
      attributeIds: f.attributeIds,
    });
    return { id: t.id, title: t.name };
  });
}
</script>

<template>
  <div class="wp-page pa-4 pa-md-6">
    <LoadingState v-if="loading" :rows="3" :columns="3" />
    <EmptyState v-else-if="loadError" icon="mdi-alert-circle-outline" title="The form could not be loaded" :description="loadError" />
    <template v-else>
      <RecordHeader
        title="New variant template"
        subtitle="A template holds the name, unit, category and base prices. Variants are created afterwards by selecting attribute values explicitly."
        :actions="recordForm.actions.value"
      />
      <v-alert v-if="recordForm.error.value" type="error" variant="tonal" density="compact" class="mb-4" closable @click:close="recordForm.error.value = null">
        {{ recordForm.error.value }}
      </v-alert>

      <RecordFormBody :readonly="recordForm.readonly.value" @submit="save">
        <section class="wp-card mb-4" aria-label="Template">
          <ProductTemplateFields v-model="form" :uoms="uoms" :categories="categories" />
        </section>
        <section class="wp-card" aria-label="Variant attributes">
          <h2 class="wp-section-title">Variant attributes (1–3)</h2>
          <p v-if="attributes.length === 0" class="wp-hint">No attributes yet. Create them first on the Variant Attributes page.</p>
          <v-checkbox
            v-for="a in attributes"
            :key="a.id"
            v-model="form.attributeIds"
            :value="a.id"
            :label="`${a.name} — ${a.values.map((v) => v.name).join(', ')}`"
            density="compact"
            hide-details
            color="primary"
            :disabled="!form.attributeIds.includes(a.id) && form.attributeIds.length >= 3"
          />
        </section>
      </RecordFormBody>
    </template>

    <RecordFormDialogs
      v-model:discard-open="recordForm.discardOpen.value"
      v-model:notice="recordForm.notice.value"
      @confirm-discard="recordForm.confirmDiscard"
    />
  </div>
</template>
