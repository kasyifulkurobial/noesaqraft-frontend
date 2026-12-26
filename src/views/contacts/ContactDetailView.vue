<script setup lang="ts">
import { ref, computed, onMounted, watch } from 'vue';
import { useRoute } from 'vue-router';
import { AVALARA_EXEMPTIONS, TAX_1099_BOXES, TAX_ID_TYPE_LABELS, type ContactAddressDto, type ContactDetailDto } from '@nusa-erp/core-manifest';
import { useContactsStore } from '@/stores/contacts';
import { useAuthStore } from '@/stores/auth';
import { useWorkspaceStore } from '@/stores/workspace';
import ContactArchiveModal from './ContactArchiveModal.vue';
import ContactMergeModal from './ContactMergeModal.vue';
import RecordHeader, { type RecordAction } from '@/components/common/RecordHeader.vue';
import DataTable, { type DataTableColumn } from '@/components/common/DataTable.vue';
import EmptyState from '@/components/common/EmptyState.vue';
import LoadingState from '@/components/common/LoadingState.vue';
import ErpStatusChip from '@/components/erp/ErpStatusChip.vue';
import { useTabNavigation } from '@/composables/useTabNavigation';
import type { SmartButtonItem } from '@/components/common/RecordSmartButtons.vue';
import ContactAvatar from '@/features/contacts/components/ContactAvatar.vue';
import ContactFollowUpStatus from '@/features/contacts/components/ContactFollowUpStatus.vue';
import { avalaraCode } from '@/features/contacts/contact-profile';
import { formatIdr, titleOf } from '@/features/invoicing/invoicing.meta';
import { useContactInvoiceButtons } from '@/features/invoicing/composables/useInvoicingSmartButtons';
import { usePosOrdersButton } from '@/features/pos/composables/usePosSmartButtons';
import { useRelatedButtons } from '@/composables/useRelatedButtons';
import { projectsApi } from '@/features/projects/projects.service';
import { salesApiService } from '@/features/sales/api/sales.service';
import { purchaseApiService } from '@/features/purchase/api/purchase.service';

const route = useRoute();
const openTab = useTabNavigation('contacts');
const contactsStore = useContactsStore();
const authStore = useAuthStore();
const workspaceStore = useWorkspaceStore();

const contactId = computed(() => route.params.id as string);
const contact = ref<ContactDetailDto | null>(null);
const isLoading = ref(true);
const errorMessage = ref<string | null>(null);

const isArchiveModalOpen = ref(false);
const archiveActionType = ref<'archive' | 'restore'>('archive');
const isMergeModalOpen = ref(false);
const mergeNotice = ref<string | null>(null);

const canUpdate = computed(() => authStore.hasPermission('contacts.update'));
const canCreate = computed(() => authStore.hasPermission('contacts.create'));
const canArchive = computed(() => authStore.hasPermission('contacts.archive'));
const canFinancial = computed(() => authStore.hasPermission('contacts.financial'));

// Customer Invoices / Vendor Bills / Payments (inert when Invoicing is not installed)
const { buttons: invoicingButtons, summary: invoicingSummary } = useContactInvoiceButtons(
  computed(() => contact.value?.id),
  computed(() => (contact.value ? { isCustomer: contact.value.isCustomer, isVendor: contact.value.isVendor } : null)),
);
// POS orders of this customer (inert when POS is not installed)
const posButtons = usePosOrdersButton('contact', computed(() => contact.value?.id));
const openProjects = useTabNavigation('service-projects');
const projectButtons = useRelatedButtons('service-projects', 'projects.read', computed(() => contact.value?.id), (id) => projectsApi.forContact(id), (d, id) => [
  {
    id: `contact-projects-${id}`,
    icon: 'mdi-briefcase-outline',
    label: 'Projects',
    count: d?.count ?? null,
    onClick: () => openProjects(`/projects?customerId=${id}`, 'Projects', 'mdi-briefcase-outline', 'projects', `customerId=${id}`),
  },
]);

// Quotations and sales orders of a contact: one document opens its form, several the list filtered to this contact
const openSales = useTabNavigation('sales');
const salesButtons = useRelatedButtons(
  'sales',
  'sales.read',
  computed(() => contact.value?.id),
  async (id) => {
    const [quotations, orders] = await Promise.all([
      salesApiService.getQuotations({ customerId: id, limit: 1 }),
      salesApiService.getOrders({ customerId: id, status: 'CONFIRMED', limit: 1 }),
    ]);
    return { quotations, orders };
  },
  (d, id) =>
    (['quotations', 'orders'] as const).map((kind) => {
      const res = d?.[kind];
      const title = kind === 'quotations' ? 'Quotations' : 'Sales Order';
      return {
        id: `contact-${kind}-${id}`,
        icon: kind === 'quotations' ? 'mdi-file-document-edit-outline' : 'mdi-clipboard-list-outline',
        label: kind === 'quotations' ? title : 'Sales Orders',
        count: res ? res.meta.total : null,
        alwaysShow: kind === 'orders',
        onClick: () => {
          const one = res?.meta.total === 1 ? res.data[0] : undefined;
          if (one) return openSales(`/sales/orders/${one.id}`, one.documentNumber, 'mdi-file-document-outline', 'order-detail', one.id);
          openSales(`/sales/${kind}?customerId=${id}`, title, 'mdi-file-document-outline', kind, `customerId=${id}`);
        },
      };
    }),
);

// Requests for quotation and purchase orders of a vendor
const openPurchase = useTabNavigation('purchase');
const purchaseButtons = useRelatedButtons(
  'purchase',
  'purchase.read',
  computed(() => (contact.value?.isVendor ? contact.value.id : undefined)),
  async (id) => {
    const [rfqs, orders] = await Promise.all([
      purchaseApiService.getOrders({ vendorId: id, isRfq: true, limit: 1 }),
      purchaseApiService.getOrders({ vendorId: id, status: 'CONFIRMED', limit: 1 }),
    ]);
    return { rfqs, orders };
  },
  (d, id) =>
    (['rfqs', 'orders'] as const).map((kind) => {
      const res = d?.[kind];
      const title = kind === 'rfqs' ? 'Requests for Quotation' : 'Purchase Orders';
      return {
        id: `contact-po-${kind}-${id}`,
        icon: kind === 'rfqs' ? 'mdi-file-document-edit-outline' : 'mdi-truck-outline',
        label: kind === 'rfqs' ? 'RFQs' : 'Purchase Orders',
        count: res ? res.total : null,
        alwaysShow: kind === 'orders',
        onClick: () => {
          const one = res?.total === 1 ? res.items[0] : undefined;
          if (one) return openPurchase(`/purchase/orders/${one.id}`, one.documentNumber, 'mdi-truck-outline', 'order-detail', one.id);
          openPurchase(`/purchase/${kind}?vendorId=${id}`, title, 'mdi-clipboard-check-outline', kind, `vendorId=${id}`);
        },
      };
    }),
);

const smartButtons = computed<SmartButtonItem[]>(() => {
  if (!contact.value) return [];
  return [...salesButtons.value, ...purchaseButtons.value, ...invoicingButtons.value, ...posButtons.value, ...projectButtons.value];
});

const ACTIVE_TONE = { label: 'Active', color: 'var(--erp-status-success)', bg: 'var(--erp-status-success-bg)' };
const ARCHIVED_TONE = { label: 'Archived', color: 'var(--erp-text-secondary)', bg: 'var(--erp-disabled-bg)' };

const actions = computed<RecordAction[]>(() => {
  const c = contact.value;
  if (!c) return [];
  const list: RecordAction[] = [];
  if (canUpdate.value && c.isActive) list.push({ id: 'edit', label: 'Edit', icon: 'mdi-pencil-outline', primary: true, onClick: openEditModal });
  if (canUpdate.value && canArchive.value && c.isActive) list.push({ id: 'merge', label: 'Merge duplicates', icon: 'mdi-call-merge', onClick: () => (isMergeModalOpen.value = true) });
  if (canArchive.value && c.isActive) list.push({ id: 'archive', label: 'Archive', icon: 'mdi-archive-outline', danger: true, onClick: () => openArchiveModal('archive') });
  if (canArchive.value && !c.isActive) list.push({ id: 'restore', label: 'Restore', icon: 'mdi-restore', onClick: () => openArchiveModal('restore') });
  return list;
});

async function loadDetail() {
  if (!contactId.value) return;
  isLoading.value = true;
  errorMessage.value = null;

  const data = await contactsStore.fetchContactDetail(contactId.value);
  if (data) {
    contact.value = data;
    // The loaded record names its tab (also when this page was reached inside another tab)
    workspaceStore.updateTabTitle(`contacts:contact-detail:${data.id}`, data.name);
  } else {
    errorMessage.value = contactsStore.error || 'The contact was not found or you do not have access to it.';
  }
  isLoading.value = false;
}

watch(contactId, () => {
  loadDetail();
});

onMounted(() => {
  loadDetail();
});

function goBack() {
  openTab('/contacts', 'Contacts', 'mdi-card-account-phone-outline', 'all');
}

function openEditModal() {
  openTab(`/contacts/${contactId.value}/edit`, `Edit ${contact.value?.name || 'contact'}`, 'mdi-account-edit-outline', 'contact-edit', contactId.value);
}

function openArchiveModal(action: 'archive' | 'restore') {
  archiveActionType.value = action;
  isArchiveModalOpen.value = true;
}

function handleArchiveConfirmed() {
  loadDetail();
}

function handleMerged(result: { mergedContacts: number; moved: Record<string, number> }) {
  const moved = Object.entries(result.moved).map(([what, n]) => `${n} ${what}`);
  mergeNotice.value = `${result.mergedContacts} contact(s) merged and archived${moved.length ? `; moved here: ${moved.join(', ')}` : ''}.`;
  loadDetail();
}

function navigateToSubContact(sub: { id: string; name: string }) {
  openTab(`/contacts/${sub.id}`, sub.name, 'mdi-account-outline', 'contact-detail', sub.id);
}

const subContactColumns: DataTableColumn[] = [
  { key: 'name', label: 'Name' },
  { key: 'jobPosition', label: 'Job position' },
  { key: 'email', label: 'Email' },
  { key: 'phone', label: 'Mobile', width: '170px' },
  { key: 'isActive', label: 'Status', width: '110px' },
];

const roleLabel = computed(() => {
  if (!contact.value) return '';
  const roles = [contact.value.isCustomer && 'Customer', contact.value.isVendor && 'Vendor'].filter(Boolean);
  return roles.join(' and ');
});

const websiteHref = computed(() => {
  const site = contact.value?.website;
  if (!site) return '';
  return site.startsWith('http') ? site : `https://${site}`;
});

const formatDate = (iso: string) => new Date(iso).toLocaleDateString('en-GB', { dateStyle: 'long' });
const formatDateTime = (iso: string) => new Date(iso).toLocaleString('en-GB', { dateStyle: 'medium', timeStyle: 'short' });

const tab = ref<'contacts' | 'commercial' | 'invoicing' | 'notes'>('contacts');
const mainAddress = computed(() => contact.value?.addresses?.find((a) => a.isPrimary) ?? contact.value?.addresses?.[0] ?? null);
const otherAddresses = computed(() => (contact.value?.addresses ?? []).filter((a) => a !== mainAddress.value));
const cityLine = (a: ContactAddressDto) =>
  `${[a.city, [a.province, a.postalCode].filter(Boolean).join(' ')].filter(Boolean).join(', ')}${a.countryCode ? ` (${a.countryCode})` : ''}`;

const commercialGroups = computed(() => {
  const c = contact.value;
  if (!c) return [];
  type Facts = [string, string | null | undefined][];
  const groups: { title: string; facts: Facts }[] = [
    {
      title: 'Sales',
      facts: [
        ['Salesperson', c.salespersonName],
        ['Payment terms', c.customerPaymentTermName],
        ['Payment method', c.customerPaymentMethod],
        ['Price list', c.priceListName || 'Default prices (IDR)'],
        ['Delivery method', c.deliveryCarrierName],
        ['Avalara code', avalaraCode(c, c.avalaraPartnerCode)],
        ['Avalara partner code', c.avalaraPartnerCode],
        ['Avalara exemption', titleOf(AVALARA_EXEMPTIONS, c.avalaraExemption ?? '')],
      ],
    },
    { title: 'Purchase', facts: [['Payment terms', c.vendorPaymentTermName], ['Payment method', c.vendorPaymentMethod], ['1099 box', titleOf(TAX_1099_BOXES, c.tax1099Box ?? '')]] },
    { title: 'Fiscal information', facts: [['Fiscal position', c.fiscalPositionName || 'Detected automatically']] },
    { title: 'Misc', facts: [['Company ID', c.companyRegistry], ['Reference', c.internalReference], ['Company', authStore.activeCompany?.name], ['Industry', c.industry]] },
  ];
  return groups;
});

function addPerson() {
  const c = contact.value;
  if (!c) return;
  const query = new URLSearchParams({ type: 'PERSON', parentContactId: c.id, ...(c.isVendor && !c.isCustomer ? { category: 'vendor' } : {}) });
  openTab(`/contacts/new?${query}`, 'New contact person', 'mdi-account-plus-outline', 'contact-new', c.id);
}
</script>

<template>
  <div class="wp-page pa-4 pa-md-6">
    <LoadingState v-if="isLoading && !contact" :rows="4" :columns="3" />
    <EmptyState
      v-else-if="errorMessage || !contact"
      icon="mdi-alert-circle-outline"
      title="The contact could not be displayed"
      :description="errorMessage || 'The contact was not found.'"
      action-label="Back to contacts"
      action-icon="mdi-arrow-left"
      @action="goBack"
    />

    <template v-else>
      <RecordHeader
        :title="contact.name"
        :subtitle="[contact.type === 'COMPANY' ? 'Company' : 'Person', roleLabel].filter(Boolean).join(' · ')"
        :status="contact.isActive ? ACTIVE_TONE : ARCHIVED_TONE"
        :actions="actions"
        :smart-buttons="smartButtons"
      />

      <v-alert v-if="mergeNotice" type="success" variant="tonal" density="compact" class="mb-4" closable @click:close="mergeNotice = null">{{ mergeNotice }}</v-alert>

      <section class="wp-card mb-4" aria-label="Identity">
        <div class="identity">
          <ContactAvatar :contact="contact" :size="88" />
          <div class="identity-main">
            <p v-if="contact.parentContact || contact.jobPosition" class="record-meta">
              {{ contact.jobPosition }}<template v-if="contact.parentContact">
                {{ contact.jobPosition ? 'at' : 'Part of' }}
                <button type="button" class="link link-btn" @click="navigateToSubContact(contact.parentContact)">{{ contact.parentContact.name }}</button>
              </template>
            </p>
            <div v-if="contact.tags?.length" class="mb-3">
              <v-chip v-for="t in contact.tags" :key="t.id" size="small" variant="tonal" class="mr-1" :style="t.colorHex ? { color: t.colorHex } : undefined">{{ t.name }}</v-chip>
            </div>
            <dl class="wp-facts">
              <div>
                <dt>Address</dt>
                <dd v-if="mainAddress" class="address">
                  <span>{{ mainAddress.street }}</span>
                  <span v-if="mainAddress.street2">{{ mainAddress.street2 }}</span>
                  <span>{{ cityLine(mainAddress) }}</span>
                </dd>
                <dd v-else class="empty">—</dd>
              </div>
              <div>
                <dt>{{ contact.taxIdType ? TAX_ID_TYPE_LABELS[contact.taxIdType] : 'Tax ID' }}</dt>
                <dd class="wp-num">{{ contact.taxIdNumber || '—' }}<span class="sub">{{ contact.isPkp ? 'Taxable entrepreneur (PKP)' : 'Not PKP' }}</span></dd>
              </div>
              <div v-if="contact.nitku"><dt>NITKU</dt><dd class="wp-num">{{ contact.nitku }}</dd></div>
              <div>
                <dt>Phone</dt>
                <dd>
                  <a v-if="contact.phone" :href="`tel:${contact.phone}`" class="link">{{ contact.phone }}</a>
                  <span v-else class="empty">—</span>
                </dd>
              </div>
              <div v-if="contact.mobile"><dt>Mobile</dt><dd><a :href="`tel:${contact.mobile}`" class="link">{{ contact.mobile }}</a></dd></div>
              <div>
                <dt>Email</dt>
                <dd>
                  <a v-if="contact.email" :href="`mailto:${contact.email}`" class="link">{{ contact.email }}</a>
                  <span v-else class="empty">—</span>
                </dd>
              </div>
              <div v-if="contact.website">
                <dt>Website</dt>
                <dd><a :href="websiteHref" target="_blank" rel="noopener noreferrer" class="link">{{ contact.website }}<v-icon icon="mdi-open-in-new" size="13" class="ml-1" aria-hidden="true" /></a></dd>
              </div>
            </dl>
          </div>
        </div>
      </section>

      <section class="wp-card tabs-card mb-4" aria-label="More information">
        <v-tabs v-model="tab" density="comfortable" color="primary" show-arrows class="tabs">
          <v-tab value="contacts" class="text-none">Contacts</v-tab>
          <v-tab value="commercial" class="text-none">Sales &amp; purchase</v-tab>
          <v-tab value="invoicing" class="text-none">Invoicing</v-tab>
          <v-tab value="notes" class="text-none">Notes</v-tab>
        </v-tabs>
        <v-window v-model="tab" class="panel">
          <v-window-item value="contacts">
            <template v-if="contact.type === 'COMPANY'">
              <div class="part-head">
                <h2 class="wp-section-title mb-0">Contact persons</h2>
                <v-btn v-if="canCreate && contact.isActive" variant="outlined" size="small" class="text-none" prepend-icon="mdi-account-plus-outline" @click="addPerson">Add contact person</v-btn>
              </div>
              <DataTable
                :columns="subContactColumns"
                :rows="contact.subContacts ?? []"
                hide-pagination
                class="mb-6"
                empty-icon="mdi-account-multiple-outline"
                empty-title="No contact persons yet"
                empty-description="The people you talk to at this company appear here."
                @row-click="navigateToSubContact"
              >
                <template #cell:name="{ item }">
                  <div class="who"><ContactAvatar :contact="item" :size="32" /><span class="wp-strong">{{ item.name }}</span></div>
                </template>
                <template #cell:jobPosition="{ item }">{{ item.jobPosition || '—' }}</template>
                <template #cell:email="{ item }">{{ item.email || '—' }}</template>
                <template #cell:phone="{ item }"><span class="wp-num">{{ item.mobile || item.phone || '—' }}</span></template>
                <template #cell:isActive="{ item }"><ErpStatusChip :status="item.isActive ? 'active' : 'archived'" /></template>
              </DataTable>
            </template>
            <h2 class="wp-section-title">Other addresses</h2>
            <p v-if="!otherAddresses.length" class="wp-hint">None: invoices and deliveries use the address above.</p>
            <dl v-else class="wp-facts">
              <div v-for="addr in otherAddresses" :key="addr.id">
                <dt>{{ addr.label }}<span v-if="addr.type === 'INVOICE'"> · invoices</span><span v-else-if="addr.type === 'DELIVERY'"> · deliveries</span></dt>
                <dd class="address">
                  <span>{{ addr.street }}</span>
                  <span v-if="addr.street2">{{ addr.street2 }}</span>
                  <span>{{ cityLine(addr) }}</span>
                </dd>
              </div>
            </dl>
          </v-window-item>

          <v-window-item value="commercial">
            <div class="groups">
              <section v-for="g in commercialGroups" :key="g.title">
                <h2 class="wp-section-title">{{ g.title }}</h2>
                <dl class="pairs">
                  <div v-for="[label, value] in g.facts" :key="label"><dt>{{ label }}</dt><dd :class="{ empty: !value }">{{ value || '—' }}</dd></div>
                </dl>
              </section>
            </div>
          </v-window-item>

          <v-window-item value="invoicing">
            <div class="groups">
              <section v-if="canFinancial">
                <h2 class="wp-section-title">Bank accounts</h2>
                <p v-if="!contact.bankAccounts?.length" class="wp-hint">No bank account yet. Add one to pay this contact by bank.</p>
                <ul v-else class="banks">
                  <li v-for="bank in contact.bankAccounts" :key="bank.id || bank.accountNumber">
                    <v-icon icon="mdi-bank-outline" size="20" aria-hidden="true" />
                    <span>
                      <strong class="wp-num">{{ bank.bankName }} {{ bank.accountNumber }}</strong><span v-if="bank.isPrimary" class="wp-muted"> · primary</span>
                      <span class="sub">{{ bank.accountHolder }}<template v-if="bank.branch"> ({{ bank.branch }})</template></span>
                    </span>
                  </li>
                </ul>
              </section>
              <section>
                <h2 class="wp-section-title">Invoice follow-ups</h2>
                <ContactFollowUpStatus :contact="contact" class="mb-2" />
                <dl class="pairs">
                  <div><dt>Reminders</dt><dd>{{ contact.followUpMode === 'MANUAL' ? 'Manual' : 'Automatic' }}</dd></div>
                  <div v-if="contact.followUpMode !== 'MANUAL'"><dt>Next reminder</dt><dd>{{ contact.nextFollowUpDate ? `Not before ${formatDate(contact.nextFollowUpDate)}` : 'When a level is reached' }}</dd></div>
                  <div><dt>Responsible</dt><dd>{{ contact.followUpUserName || 'As the follow-up level says' }}</dd></div>
                </dl>
              </section>
              <section>
                <h2 class="wp-section-title">Customer invoices</h2>
                <dl class="pairs">
                  <div><dt>Peppol ID</dt><dd :class="{ empty: !contact.peppolId }">{{ [contact.peppolScheme, contact.peppolId].filter(Boolean).join(':') || '—' }}</dd></div>
                </dl>
              </section>
              <section v-if="invoicingSummary || canFinancial">
                <h2 class="wp-section-title">Credit limits</h2>
                <dl class="pairs">
                  <template v-if="invoicingSummary">
                    <div><dt>Total receivable</dt><dd>{{ formatIdr(invoicingSummary.receivableDue) }}</dd></div>
                    <div><dt>Days sales outstanding (DSO)</dt><dd>{{ invoicingSummary.daysSalesOutstanding }} days</dd></div>
                  </template>
                  <div v-if="canFinancial"><dt>Partner limit</dt><dd>{{ Number(contact.creditLimit) > 0 ? formatIdr(contact.creditLimit!) : 'No limit' }}</dd></div>
                </dl>
              </section>
            </div>
            <p v-if="!canFinancial" class="wp-hint mt-4">Bank accounts and credit limits are only shown to people who may see financial data of contacts.</p>
          </v-window-item>

          <v-window-item value="notes">
            <p v-if="contact.notes" class="notes">{{ contact.notes }}</p>
            <p v-else class="wp-hint">No internal notes.</p>
            <v-alert v-if="contact.saleWarning" type="warning" variant="tonal" density="compact" class="mt-4"><strong>On sales:</strong> {{ contact.saleWarning }}</v-alert>
            <v-alert v-if="contact.purchaseWarning" type="warning" variant="tonal" density="compact" class="mt-3"><strong>On purchases:</strong> {{ contact.purchaseWarning }}</v-alert>
          </v-window-item>
        </v-window>
      </section>

      <dl class="audit">
        <div><dt>Created</dt><dd>{{ formatDate(contact.createdAt) }}</dd></div>
        <div><dt>Last updated</dt><dd>{{ formatDateTime(contact.updatedAt) }}</dd></div>
      </dl>
    </template>

    <ContactArchiveModal v-model="isArchiveModalOpen" :contact="contact" :action="archiveActionType" @confirmed="handleArchiveConfirmed" />
    <ContactMergeModal v-model="isMergeModalOpen" :contact="contact" @merged="handleMerged" />
  </div>
</template>

<style scoped>
.identity {
  display: flex;
  flex-wrap: wrap;
  gap: 20px;
}

.identity-main {
  flex: 1 1 320px;
  min-width: 0;
}

.tabs-card {
  padding: 0;
}

.tabs {
  border-bottom: 1px solid var(--erp-divider);
}

.panel {
  padding: 20px;
}

.part-head {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: 8px 16px;
  margin-bottom: 12px;
}

.who {
  display: flex;
  align-items: center;
  gap: 10px;
}

.groups {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(280px, 1fr));
  gap: 24px 48px;
}

.pairs {
  margin: 0;
}

.pairs > div {
  display: grid;
  grid-template-columns: minmax(120px, 2fr) 3fr;
  gap: 16px;
  padding: 8px 0;
  border-bottom: 1px solid var(--erp-divider);
  font-size: 14px;
}

.pairs dt {
  color: var(--erp-text-secondary);
}

.pairs dd {
  margin: 0;
  font-weight: 500;
  overflow-wrap: anywhere;
}

.pairs dd.empty {
  font-weight: 400;
}

.banks {
  display: flex;
  flex-direction: column;
  gap: 10px;
  margin: 0;
  padding: 0;
  list-style: none;
  font-size: 14px;
}

.banks li {
  display: flex;
  gap: 10px;
}

.sub {
  display: block;
  font-size: 12px;
  font-weight: 400;
  color: var(--erp-text-secondary);
}

.record-meta {
  margin: 0 0 12px;
  font-size: var(--erp-fs-label);
  color: var(--erp-text-secondary);
}

.empty {
  color: var(--erp-text-muted);
}

.link-btn {
  padding: 0;
  border: none;
  background: none;
  font: inherit;
  cursor: pointer;
  text-decoration: underline;
}

.link:focus-visible {
  outline: 2px solid var(--erp-focus-ring);
  outline-offset: 2px;
  border-radius: 2px;
}

.address {
  display: flex;
  flex-direction: column;
  font-weight: 400;
}

.notes {
  margin: 0;
  font-size: var(--erp-fs-body);
  line-height: 1.6;
  color: var(--erp-text-primary);
  white-space: pre-line;
}

.audit {
  display: flex;
  flex-wrap: wrap;
  gap: 8px 32px;
  margin: 0;
  font-size: var(--erp-fs-meta);
  color: var(--erp-text-secondary);
}

.audit dd {
  margin: 2px 0 0;
  color: var(--erp-text-primary);
}
</style>
