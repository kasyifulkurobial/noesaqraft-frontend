<script setup lang="ts">
import { computed, onMounted, ref } from 'vue';
import { useRoute } from 'vue-router';
import type {
  CreateProductTagInput,
  ProductListItemDto,
  ProductTemplateListItemDto,
} from '@nusa-erp/core-manifest';
import { salesApiService } from '@/features/sales/api/sales.service';
import { productsApiService } from '@/features/products/products.service';
import { variantsApi } from '@/features/products/variants.service';
import { useAuthStore } from '@/stores/auth';
import { useRecordForm } from '@/composables/useRecordForm';
import { useRecordTitle } from '@/composables/useRecordTitle';
import RecordHeader from '@/components/common/RecordHeader.vue';
import RecordFormDialogs from '@/components/common/RecordFormDialogs.vue';
import RecordFormBody from '@/components/common/RecordFormBody.vue';
import NumberField from '@/components/common/NumberField.vue';
import { INT_MAX } from '@/components/common/number-limits';
import LoadingState from '@/components/common/LoadingState.vue';
import EmptyState from '@/components/common/EmptyState.vue';

const LIST_PATH = '/sales/product-tags';
const COLOR_PALETTE = [
  '#1664C0',
  '#0E7490',
  '#047857',
  '#65A30D',
  '#D97706',
  '#EA580C',
  '#DC2626',
  '#BE185D',
  '#7C3AED',
  '#475569',
];

const route = useRoute();
const auth = useAuthStore();
const id = computed(() => (route.params.id && route.params.id !== 'new' ? String(route.params.id) : undefined));
const isEdit = computed(() => Boolean(id.value));
const canManage = computed(() => auth.hasPermission('sales.manage'));

const form = ref({
  name: '',
  sequence: 10 as number | null,
  color: COLOR_PALETTE[0]!,
  visibleToCustomers: true,
  productTemplateIds: [] as string[],
  productIds: [] as string[],
});

const savedName = ref('');
const templates = ref<ProductTemplateListItemDto[]>([]);
const products = ref<ProductListItemDto[]>([]);
const activeTab = ref<'products'>('products');
const loading = ref(true);
const loadError = ref<string | null>(null);
const showErrors = ref(false);

const errors = computed(() => ({
  name: form.value.name.trim() ? '' : 'Enter the tag name',
  sequence: form.value.sequence === null || !Number.isInteger(form.value.sequence) || form.value.sequence < 0 ? 'Enter a whole number, 0 or more' : '',
}));
const shown = (key: keyof typeof errors.value) => (showErrors.value ? errors.value[key] : '');

const recordForm = useRecordForm(form, {
  listPath: LIST_PATH,
  recordPath: (rid) => `${LIST_PATH}/${rid}`,
  canManage,
  isEdit,
  save,
});

useRecordTitle(() => savedName.value, true);

onMounted(async () => {
  try {
    const [tplList, prodRes, existing] = await Promise.all([
      variantsApi.getTemplates().catch(() => [] as ProductTemplateListItemDto[]),
      productsApiService.getProducts({ limit: 100 }).catch(() => ({ data: [] as ProductListItemDto[] })),
      id.value ? salesApiService.getProductTagById(id.value) : Promise.resolve(null),
    ]);
    templates.value = tplList;
    products.value = Array.isArray((prodRes as any).data) ? (prodRes as any).data : [];
    if (existing) {
      savedName.value = existing.name;
      form.value = {
        name: existing.name,
        sequence: existing.sequence,
        color: existing.color || COLOR_PALETTE[0]!,
        visibleToCustomers: existing.visibleToCustomers,
        productTemplateIds: [...existing.productTemplateIds],
        productIds: [...existing.productIds],
      };
      recordForm.markClean();
    }
  } catch (err) {
    loadError.value = err instanceof Error ? err.message : 'The product tag could not be loaded';
  } finally {
    loading.value = false;
  }
});

async function save() {
  showErrors.value = true;
  if (Object.values(errors.value).some(Boolean)) return;

  const f = form.value;
  const payload: CreateProductTagInput = {
    name: f.name.trim(),
    sequence: f.sequence ?? 10,
    color: f.color,
    visibleToCustomers: f.visibleToCustomers,
    productTemplateIds: f.productTemplateIds,
    productIds: f.productIds,
  };

  await recordForm.commit(async () => {
    const saved = isEdit.value
      ? await salesApiService.updateProductTag(id.value!, payload)
      : await salesApiService.createProductTag(payload);
    savedName.value = saved.name;
    return { id: saved.id, title: saved.name };
  });
}
</script>

<template>
  <div class="wp-page pa-4 pa-md-6">
    <LoadingState v-if="loading" :rows="3" :columns="3" />
    <EmptyState v-else-if="loadError" icon="mdi-alert-circle-outline" title="The product tag could not be loaded" :description="loadError" />

    <template v-else>
      <RecordHeader
        :title="isEdit ? savedName : 'New product tag'"
        :subtitle="isEdit ? undefined : 'Group and highlight products for catalog search and carrier rules.'"
        :actions="recordForm.actions.value"
      />

      <v-alert v-if="recordForm.error.value" type="error" variant="tonal" density="compact" class="mb-4" closable @click:close="recordForm.error.value = null">
        {{ recordForm.error.value }}
      </v-alert>

      <RecordFormBody :readonly="recordForm.readonly.value" @submit="save">
        <v-card variant="outlined">
          <div class="pa-4 pa-md-6">
            <h2 class="wp-section-title">Tag details</h2>
            <v-row>
              <v-col cols="12" md="6">
                <v-row>
                  <v-col cols="12">
                    <v-text-field
                      v-model="form.name"
                      label="Tag name *"
                      placeholder="e.g. Fragile, Best Seller, Heavy"
                      variant="outlined"
                      density="comfortable"
                      maxlength="120"
                      hide-details="auto"
                      :error-messages="shown('name')"
                    />
                  </v-col>
                  <v-col cols="12">
                    <NumberField
                      v-model="form.sequence"
                      label="Sequence"
                      integer
                      nullable
                      :min="0"
                      :max="INT_MAX"
                      variant="outlined"
                      density="comfortable"
                      hide-details="auto"
                      :error-messages="shown('sequence')"
                    />
                  </v-col>
                  <v-col cols="12" class="py-1">
                    <v-switch v-model="form.visibleToCustomers" label="Visible to customers" color="primary" density="comfortable" hide-details />
                  </v-col>
                </v-row>
              </v-col>

              <v-col cols="12" md="6">
                <div class="text-caption text-medium-emphasis mb-2">Color</div>
                <div class="d-flex flex-wrap ga-2 mb-3">
                  <button
                    v-for="hex in COLOR_PALETTE"
                    :key="hex"
                    type="button"
                    class="color-swatch d-inline-flex align-center justify-center"
                    :class="{ 'is-selected': form.color.toLowerCase() === hex.toLowerCase() }"
                    :style="{ backgroundColor: hex }"
                    :aria-label="`Select color ${hex}`"
                    :aria-pressed="form.color.toLowerCase() === hex.toLowerCase()"
                    :title="hex"
                    :disabled="recordForm.readonly.value"
                    @click="form.color = hex"
                  >
                    <v-icon
                      v-if="form.color.toLowerCase() === hex.toLowerCase()"
                      icon="mdi-check"
                      size="14"
                      color="white"
                    />
                  </button>
                </div>
                <div class="d-flex align-center ga-3">
                  <span class="tag-pill" :style="{ backgroundColor: form.color }">{{ form.name.trim() || 'Tag preview' }}</span>
                </div>
              </v-col>
            </v-row>
          </div>

          <v-divider />

          <v-tabs v-model="activeTab" density="comfortable" color="primary" class="px-4">
            <v-tab value="products">Products ({{ form.productTemplateIds.length + form.productIds.length }})</v-tab>
          </v-tabs>
          <v-divider />

          <v-window v-model="activeTab" class="pa-4 pa-md-6">
            <v-window-item value="products">
              <v-row>
                <v-col cols="12" md="6">
                  <v-autocomplete
                    v-model="form.productTemplateIds"
                    :items="templates"
                    item-title="name"
                    item-value="id"
                    label="Product templates"
                    placeholder="Select product templates..."
                    multiple
                    chips
                    closable-chips
                    variant="outlined"
                    density="comfortable"
                    hide-details="auto"
                  />
                </v-col>
                <v-col cols="12" md="6">
                  <v-autocomplete
                    v-model="form.productIds"
                    :items="products"
                    item-title="name"
                    item-value="id"
                    label="Product variants"
                    placeholder="Select specific products..."
                    multiple
                    chips
                    closable-chips
                    variant="outlined"
                    density="comfortable"
                    hide-details="auto"
                  />
                </v-col>
              </v-row>
            </v-window-item>
          </v-window>
        </v-card>
      </RecordFormBody>
    </template>

    <RecordFormDialogs
      v-model:discard-open="recordForm.discardOpen.value"
      v-model:delete-open="recordForm.deleteOpen.value"
      v-model:notice="recordForm.notice.value"
      :deleting="recordForm.deleting.value"
      :delete-message="`Delete product tag &quot;${savedName}&quot;?`"
      @confirm-discard="recordForm.confirmDiscard"
      @confirm-delete="recordForm.erase(() => salesApiService.deleteProductTag(id!))"
    />
  </div>
</template>

<style scoped>
.color-swatch {
  width: 26px;
  height: 26px;
  border-radius: 6px;
  border: 2px solid transparent;
  cursor: pointer;
}
.color-swatch.is-selected {
  outline: 2px solid var(--erp-text-primary);
  outline-offset: 2px;
}
.color-swatch:disabled {
  cursor: default;
}
.tag-pill {
  display: inline-flex;
  align-items: center;
  padding: 4px 12px;
  border-radius: 999px;
  color: #FFFFFF;
  font-size: 12px;
  font-weight: 600;
}
</style>
