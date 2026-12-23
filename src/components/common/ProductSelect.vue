<script setup lang="ts">
import { computed, onBeforeUnmount, ref, watch } from 'vue';
import type { ProductListItemDto } from '@nusa-erp/core-manifest';
import { productsApiService } from '@/features/products/products.service';

/**
 * Product picker with server-side search: typing asks the API (debounced) instead of filtering a list loaded earlier,
 * so every product can be found. The selected product is read by id, so its name shows even when it is not on the
 * first page of results; `label` is what a saved record already knows of it and saves that request. Other attributes
 * (placeholder, density, error messages, …) go to the underlying v-autocomplete.
 */
const props = withDefaults(
  defineProps<{
    modelValue: string | null | undefined;
    /** Only products that can be sold / bought; leave out for every active product */
    usage?: 'sale' | 'purchase';
    /** Display name of the selected product when the record already carries it */
    label?: string | null;
    /** Visible field label forwarded to the underlying v-autocomplete */
    fieldLabel?: string;
    clearable?: boolean;
    disabled?: boolean;
  }>(),
  { usage: undefined, label: null, fieldLabel: undefined, clearable: true, disabled: false },
);

const emit = defineEmits<{
  'update:modelValue': [value: string | null];
  /** The full record of the picked product (null when cleared), for forms that copy defaults from it */
  'update:product': [product: ProductListItemDto | null];
}>();

const LIMIT = 30;
const SEARCH_MAX = 100;
const found = ref<ProductListItemDto[]>([]);
const selected = ref<ProductListItemDto | null>(null);
const loading = ref(false);
const loaded = ref(false);
let timer: ReturnType<typeof setTimeout> | null = null;
let requestSeq = 0;

const titleOf = (p: Pick<ProductListItemDto, 'name' | 'internalReference'>) => (p.internalReference ? `[${p.internalReference}] ${p.name}` : p.name);
const items = computed(() => {
  const chosen = selected.value;
  const list = chosen ? [chosen, ...found.value.filter((p) => p.id !== chosen.id)] : found.value;
  return list.map((p) => ({ id: p.id, title: titleOf(p), subtitle: p.baseUomName, product: p }));
});

async function fetchProducts(term: string) {
  const seq = ++requestSeq;
  loading.value = true;
  try {
    const res = await productsApiService.getProducts({
      search: term || undefined,
      isActive: true,
      limit: LIMIT,
      ...(props.usage === 'sale' ? { canBeSold: true } : props.usage === 'purchase' ? { canBePurchased: true } : {}),
    });
    if (seq === requestSeq) found.value = res.data;
  } catch {
    if (seq === requestSeq) found.value = [];
  } finally {
    if (seq === requestSeq) {
      loading.value = false;
      loaded.value = true;
    }
  }
}

/** The text of the field equals the chosen name after a pick: that is not a search */
function onSearch(term: string | null) {
  const text = (term ?? '').trim().slice(0, SEARCH_MAX);
  if (selected.value && text === titleOf(selected.value).slice(0, SEARCH_MAX)) return;
  if (timer) clearTimeout(timer);
  timer = setTimeout(() => void fetchProducts(text), 250);
}

function onFocus(focused: boolean) {
  if (focused && !loaded.value) void fetchProducts('');
}

async function resolveSelected(id: string | null | undefined) {
  if (!id) {
    selected.value = null;
    return;
  }
  const known = found.value.find((p) => p.id === id);
  if (known) {
    selected.value = known;
    return;
  }
  if (selected.value?.id === id) return;
  // Until the record arrives the field shows what the record knows, else a neutral label, never the id
  selected.value = { id, name: props.label || 'Loading…', internalReference: null, baseUomName: '' } as ProductListItemDto;
  if (props.label) return;
  try {
    const detail = await productsApiService.getProductById(id);
    if (props.modelValue === id) selected.value = detail;
  } catch {
    if (props.modelValue === id) selected.value = { id, name: 'Unavailable product', internalReference: null, baseUomName: '' } as ProductListItemDto;
  }
}

watch(() => props.modelValue, resolveSelected, { immediate: true });
watch(() => props.usage, () => {
  loaded.value = false;
  found.value = [];
});

function onPick(id: string | null) {
  emit('update:modelValue', id);
  emit('update:product', id ? (found.value.find((p) => p.id === id) ?? null) : null);
}

onBeforeUnmount(() => {
  if (timer) clearTimeout(timer);
});
</script>

<template>
  <v-autocomplete
    :model-value="modelValue || null"
    :items="items"
    item-title="title"
    item-value="id"
    :label="fieldLabel"
    :loading="loading"
    :clearable="clearable"
    :disabled="disabled"
    no-filter
    no-data-text="No product found"
    @update:model-value="onPick"
    @update:search="onSearch"
    @update:focused="onFocus"
  >
    <template #item="{ props: itemProps, item }">
      <v-list-item v-bind="itemProps" :title="item.raw.title" :subtitle="item.raw.subtitle" />
    </template>
    <template v-for="(_, slotName) in $slots" :key="slotName" #[slotName]="slotProps">
      <slot :name="slotName" v-bind="slotProps ?? {}" />
    </template>
  </v-autocomplete>
</template>
