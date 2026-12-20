import { computed, ref, watch, type Ref } from 'vue';

/**
 * Pagination over a list that is already fully loaded (the API returns every row):
 * the current page of `source`, back to page 1 whenever the source changes.
 */
export function useClientPage<T>(source: Ref<T[]>, initialLimit = 20) {
  const page = ref(1);
  const limit = ref(initialLimit);
  const rows = computed(() => source.value.slice((page.value - 1) * limit.value, page.value * limit.value));

  watch(source, () => {
    page.value = 1;
  });
  watch(limit, () => {
    page.value = 1;
  });

  return { page, limit, rows, total: computed(() => source.value.length) };
}
