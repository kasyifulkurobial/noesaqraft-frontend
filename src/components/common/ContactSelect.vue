<script setup lang="ts">
import { computed, onBeforeUnmount, ref, watch } from 'vue';
import type { ContactListItemDto } from '@nusa-erp/core-manifest';
import { contactsApiService } from '@/features/contacts/contacts.service';

/**
 * Contact picker with server-side search: typing asks the API (debounced) instead of filtering a list loaded earlier,
 * so every contact can be found. The selected contact is read by id, so its name shows even when it is not on the
 * first page of results. Other attributes (label, density, rules, …) go to the underlying v-autocomplete.
 */
const props = withDefaults(
  defineProps<{
    modelValue: string | null | undefined;
    /** Only customers or only vendors; `all` lists every active contact */
    role?: 'customer' | 'vendor' | 'all';
    clearable?: boolean;
    disabled?: boolean;
  }>(),
  { role: 'all', clearable: true, disabled: false },
);

const emit = defineEmits<{
  'update:modelValue': [value: string | null];
  /** The full record of the picked contact (null when cleared), for forms that copy defaults from it */
  'update:contact': [contact: ContactListItemDto | null];
}>();

const LIMIT = 30;
const found = ref<ContactListItemDto[]>([]);
const selected = ref<ContactListItemDto | null>(null);
const loading = ref(false);
const loaded = ref(false);
let timer: ReturnType<typeof setTimeout> | null = null;
let requestSeq = 0;

const items = computed(() => {
  const chosen = selected.value;
  if (!chosen) return found.value;
  return [chosen, ...found.value.filter((c) => c.id !== chosen.id)];
});

async function fetchContacts(term: string) {
  const seq = ++requestSeq;
  loading.value = true;
  try {
    const res = await contactsApiService.getContacts({
      search: term || undefined,
      isActive: true,
      limit: LIMIT,
      sortBy: 'name',
      sortOrder: 'asc',
      ...(props.role === 'customer' ? { isCustomer: true } : props.role === 'vendor' ? { isVendor: true } : {}),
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
  const text = (term ?? '').trim();
  if (selected.value && text === selected.value.name) return;
  if (timer) clearTimeout(timer);
  timer = setTimeout(() => void fetchContacts(text), 250);
}

function onFocus(focused: boolean) {
  if (focused && !loaded.value) void fetchContacts('');
}

async function resolveSelected(id: string | null | undefined) {
  if (!id) {
    selected.value = null;
    return;
  }
  const known = found.value.find((c) => c.id === id);
  if (known) {
    selected.value = known;
    return;
  }
  if (selected.value?.id === id) return;
  // Until the record arrives the field shows a neutral label, never the id
  selected.value = { id, name: 'Loading…' } as ContactListItemDto;
  try {
    const detail = await contactsApiService.getContactById(id);
    if (props.modelValue === id) selected.value = detail;
  } catch {
    if (props.modelValue === id) selected.value = { id, name: 'Unavailable contact' } as ContactListItemDto;
  }
}

watch(() => props.modelValue, resolveSelected, { immediate: true });
watch(() => props.role, () => {
  loaded.value = false;
  found.value = [];
});

function onPick(id: string | null) {
  emit('update:modelValue', id);
  const contact = id ? (found.value.find((c) => c.id === id) ?? (selected.value?.id === id ? selected.value : null)) : null;
  emit('update:contact', contact);
}

function subtitle(contact: ContactListItemDto): string {
  return [contact.email, contact.phone || contact.mobile].filter(Boolean).join(' · ');
}

onBeforeUnmount(() => {
  if (timer) clearTimeout(timer);
});
</script>

<template>
  <v-autocomplete
    :model-value="modelValue || null"
    :items="items"
    item-title="name"
    item-value="id"
    :loading="loading"
    :clearable="clearable"
    :disabled="disabled"
    no-filter
    no-data-text="No contact found"
    @update:model-value="onPick"
    @update:search="onSearch"
    @update:focused="onFocus"
  >
    <template #item="{ props: itemProps, item }">
      <v-list-item v-bind="itemProps" :title="item.raw.name" :subtitle="subtitle(item.raw)" />
    </template>
    <template v-for="(_, slotName) in $slots" :key="slotName" #[slotName]="slotProps">
      <slot :name="slotName" v-bind="slotProps ?? {}" />
    </template>
  </v-autocomplete>
</template>
