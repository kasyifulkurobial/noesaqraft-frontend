import { computed, ref, watch } from 'vue';
import { useRoute, useRouter } from 'vue-router';
import { useAuthStore } from '@/stores/auth';
import { contactsApiService } from '@/features/contacts/contacts.service';
import { productsApiService } from '@/features/products/products.service';
import { commercialApi } from '@/features/commercial/api';
import type { FilterFacet } from '@/components/fragments/FilterFacets.vue';

const FILTER_KEYS = ['customerId', 'productId', 'salespersonId', 'opportunityId', 'startDate', 'endDate'] as const;
type FilterKey = (typeof FILTER_KEYS)[number];

/**
 * The filters a Sales list takes from its URL (a customer's Orders button, a report row, an opportunity's smart button):
 * they are shown as removable facets (like Odoo's search bar) instead of hiding in the address, and "My …" is the same
 * `salespersonId` filter with the signed-in user. Removing a facet only edits the query; the page reloads from it.
 */
export function useSalesListFilters(opportunityTitle: () => string | null | undefined) {
  const route = useRoute();
  const router = useRouter();
  const auth = useAuthStore();

  const value = (key: FilterKey) => (typeof route.query[key] === 'string' ? (route.query[key] as string) : undefined);

  /** API parameters of the filters in the URL */
  const params = () => {
    const out: Partial<Record<FilterKey, string>> = {};
    for (const key of FILTER_KEYS) {
      const v = value(key);
      if (v) out[key] = v;
    }
    return out;
  };

  const customerName = ref('');
  const productName = ref('');
  const salespersonName = ref('');
  watch(
    () => value('customerId'),
    async (id) => {
      customerName.value = '';
      if (id) customerName.value = (await contactsApiService.getContactById(id).catch(() => null))?.name ?? '';
    },
    { immediate: true },
  );
  watch(
    () => value('productId'),
    async (id) => {
      productName.value = '';
      if (id) productName.value = (await productsApiService.getProductById(id).catch(() => null))?.name ?? '';
    },
    { immediate: true },
  );
  watch(
    () => value('salespersonId'),
    async (id) => {
      salespersonName.value = '';
      if (!id) return;
      const users = await commercialApi.getCompanyUsers().catch(() => []);
      salespersonName.value = users.find((u) => u.id === id)?.fullName ?? '';
    },
    { immediate: true },
  );

  const formatDay = (iso: string) => new Date(`${iso.slice(0, 10)}T00:00:00`).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' });

  const facets = computed<FilterFacet[]>(() => {
    const list: FilterFacet[] = [];
    if (value('customerId')) list.push({ key: 'customerId', label: `Customer: ${customerName.value || '…'}` });
    if (value('productId')) list.push({ key: 'productId', label: `Product: ${productName.value || '…'}` });
    if (value('salespersonId')) list.push({ key: 'salespersonId', label: `Salesperson: ${salespersonName.value || '…'}` });
    if (value('opportunityId')) list.push({ key: 'opportunityId', label: `Opportunity: ${opportunityTitle() || '…'}` });
    const from = value('startDate');
    const to = value('endDate');
    if (from || to) list.push({ key: 'period', label: `Date: ${from ? formatDay(from) : '…'} to ${to ? formatDay(to) : '…'}` });
    return list;
  });

  function patchQuery(patch: Record<string, string | undefined>) {
    const query = { ...route.query };
    for (const [key, v] of Object.entries(patch)) {
      if (v === undefined) delete query[key];
      else query[key] = v;
    }
    return router.replace({ query });
  }

  function removeFacet(key: string) {
    return patchQuery(key === 'period' ? { startDate: undefined, endDate: undefined } : { [key]: undefined });
  }

  const mine = computed({
    get: () => !!auth.user?.id && value('salespersonId') === auth.user.id,
    set: (on: boolean) => void patchQuery({ salespersonId: on ? auth.user?.id : undefined }),
  });

  return { params, facets, removeFacet, mine };
}
