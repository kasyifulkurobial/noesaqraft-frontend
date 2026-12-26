<script setup lang="ts">
import { computed, onMounted, ref } from 'vue';
import { AVALARA_EXEMPTIONS, TAX_1099_BOXES, type ContactDetailDto } from '@nusa-erp/core-manifest';
import { commercialApi } from '@/features/commercial/api';
import { deliveryApi } from '@/features/delivery/delivery.service';
import { invoicingApi } from '@/features/invoicing/api/invoicing.service';
import { paymentTermsApi } from '@/features/invoicing/payment-terms.api';
import { priceListsApi } from '@/features/products/price-lists.service';
import { taxesApi } from '@/features/taxes/taxes.service';
import { useAuthStore } from '@/stores/auth';
import { avalaraCode, type ContactProfile } from '../contact-profile';

/** Tab "Sales & purchase": what new documents of the contact start with */
const props = defineProps<{ contact: ContactDetailDto | null }>();
const profile = defineModel<ContactProfile>({ required: true });

type Option = { value: string; title: string };
const users = ref<Option[]>([]);
const terms = ref<Option[]>([]);
const priceLists = ref<Option[]>([]);
const carriers = ref<Option[]>([]);
const fiscalPositions = ref<Option[]>([]);
const inbound = ref<string[]>([]);
const outbound = ref<string[]>([]);
const companyName = computed(() => useAuthStore().activeCompany?.name ?? '');

const named = (rows: { id: string; name: string; isActive?: boolean }[]) => rows.filter((r) => r.isActive !== false).map((r) => ({ value: r.id, title: r.name }));
// A list the user may not read stays empty; a saved choice still shows by its name
onMounted(() => {
  const load = <T,>(from: Promise<T>, use: (rows: T) => void) => void from.then(use).catch(() => undefined);
  load(commercialApi.getCompanyUsers(), (rows) => (users.value = rows.map((u) => ({ value: u.id, title: u.fullName }))));
  load(paymentTermsApi.list(), (rows) => (terms.value = named(rows)));
  load(priceListsApi.getPriceLists(), (rows) => (priceLists.value = named(rows)));
  load(deliveryApi.getDeliveryMethods(), (rows) => (carriers.value = named(rows)));
  load(taxesApi.listFiscalPositions(), (rows) => (fiscalPositions.value = named(rows)));
  load(invoicingApi.getJournals(), (rows) => {
    const active = rows.filter((j) => j.isActive);
    inbound.value = [...new Set(active.flatMap((j) => j.inboundMethods ?? []))];
    outbound.value = [...new Set(active.flatMap((j) => j.outboundMethods ?? []))];
  });
});
function withSaved(options: Option[], id: string | null | undefined, name: string | null | undefined): Option[] {
  return id && name && !options.some((o) => o.value === id) ? [{ value: id, title: name }, ...options] : options;
}
const c = computed(() => props.contact);
const userItems = computed(() => withSaved(users.value, c.value?.salespersonId, c.value?.salespersonName));
const customerTerms = computed(() => withSaved(terms.value, c.value?.customerPaymentTermId, c.value?.customerPaymentTermName));
const vendorTerms = computed(() => withSaved(terms.value, c.value?.vendorPaymentTermId, c.value?.vendorPaymentTermName));
const priceListItems = computed(() => withSaved(priceLists.value, c.value?.priceListId, c.value?.priceListName));
const carrierItems = computed(() => withSaved(carriers.value, c.value?.deliveryCarrierId, c.value?.deliveryCarrierName));
const fiscalItems = computed(() => withSaved(fiscalPositions.value, c.value?.fiscalPositionId, c.value?.fiscalPositionName));

const INDUSTRIES = ['Agriculture', 'Construction', 'Education', 'Energy', 'Finance and insurance', 'Food and beverage', 'Garment and textile', 'Government', 'Health care', 'Hospitality', 'IT and communication', 'Manufacturing', 'Mining', 'Real estate', 'Transportation and logistics', 'Wholesale and retail'];
</script>

<template>
  <div class="groups">
    <section aria-labelledby="cc-sales">
      <h2 id="cc-sales" class="wp-section-title">Sales</h2>
      <div class="stack">
        <v-autocomplete v-model="profile.salespersonId" :items="userItems" label="Salesperson" clearable variant="outlined" density="comfortable" hide-details />
        <v-autocomplete v-model="profile.customerPaymentTermId" :items="customerTerms" label="Payment terms" clearable variant="outlined" density="comfortable" hide-details />
        <v-combobox v-model="profile.customerPaymentMethod" :items="inbound" label="Payment method" clearable maxlength="60" variant="outlined" density="comfortable" hide-details />
        <v-autocomplete v-model="profile.priceListId" :items="priceListItems" label="Price list" placeholder="Default prices (IDR)" persistent-placeholder clearable variant="outlined" density="comfortable" hide-details />
        <v-autocomplete v-model="profile.deliveryCarrierId" :items="carrierItems" label="Delivery method" clearable variant="outlined" density="comfortable" hide-details />
        <v-text-field :model-value="avalaraCode(contact, profile.avalaraPartnerCode)" label="Avalara code" placeholder="Given when the contact is saved" persistent-placeholder readonly variant="outlined" density="comfortable" hide-details />
        <v-text-field v-model="profile.avalaraPartnerCode" label="Avalara partner code" placeholder="Only when Avalara knows this contact by another code" maxlength="50" variant="outlined" density="comfortable" hide-details />
        <v-autocomplete v-model="profile.avalaraExemption" :items="AVALARA_EXEMPTIONS" label="Avalara exemption" clearable variant="outlined" density="comfortable" hint="Avalara is not connected yet: these codes are only kept" persistent-hint />
      </div>
    </section>

    <div class="stack wide-gap">
      <section aria-labelledby="cc-purchase">
        <h2 id="cc-purchase" class="wp-section-title">Purchase</h2>
        <div class="stack">
          <v-autocomplete v-model="profile.vendorPaymentTermId" :items="vendorTerms" label="Payment terms" clearable variant="outlined" density="comfortable" hide-details />
          <v-combobox v-model="profile.vendorPaymentMethod" :items="outbound" label="Payment method" clearable maxlength="60" variant="outlined" density="comfortable" hide-details />
          <v-autocomplete v-model="profile.tax1099Box" :items="TAX_1099_BOXES" label="1099 box" placeholder="Only for vendors taxed in the US" persistent-placeholder clearable variant="outlined" density="comfortable" hide-details />
        </div>
      </section>

      <section aria-labelledby="cc-fiscal">
        <h2 id="cc-fiscal" class="wp-section-title">Fiscal information</h2>
        <v-autocomplete
          v-model="profile.fiscalPositionId"
          :items="fiscalItems"
          label="Fiscal position"
          placeholder="Detected automatically"
          persistent-placeholder
          clearable
          variant="outlined"
          density="comfortable"
          hint="Replaces the default taxes on this contact's documents"
          persistent-hint
        />
      </section>

      <section aria-labelledby="cc-misc">
        <h2 id="cc-misc" class="wp-section-title">Misc</h2>
        <div class="stack">
          <v-text-field v-model="profile.companyRegistry" label="Company ID" placeholder="Registration number, e.g. NIB" maxlength="60" variant="outlined" density="comfortable" hide-details />
          <v-text-field v-model="profile.internalReference" label="Reference" placeholder="Your own code, e.g. V-0012" maxlength="50" variant="outlined" density="comfortable" hide-details />
          <v-text-field :model-value="companyName" label="Company" readonly variant="outlined" density="comfortable" hide-details />
          <v-combobox v-model="profile.industry" :items="INDUSTRIES" label="Industry" clearable maxlength="80" variant="outlined" density="comfortable" hide-details />
        </div>
      </section>
    </div>
  </div>
</template>

<style scoped>
.groups {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(min(320px, 100%), 1fr));
  gap: 28px 40px;
}

.stack {
  display: flex;
  flex-direction: column;
  gap: 14px;
}

.wide-gap {
  gap: 28px;
}
</style>
