<script setup lang="ts">
import { CONTACT_ADDRESS_TYPES, COUNTRIES, getStatesForCountries, PEPPOL_SCHEMES, TAX_ID_TYPES, TAX_ID_TYPE_LABELS, validateTaxIdentity, type ContactAddressType, type ContactType, type TagDto, type TaxIdType } from '@nusa-erp/core-manifest';
import { commercialApi } from '@/features/commercial/api';
import ContactAvatar from '@/features/contacts/components/ContactAvatar.vue';
import ContactCommercialFields from '@/features/contacts/components/ContactCommercialFields.vue';
import ContactFollowUpFields from '@/features/contacts/components/ContactFollowUpFields.vue';
import ContactImageField from '@/features/contacts/components/ContactImageField.vue';
import { profileOf, profilePayload } from '@/features/contacts/contact-profile';
import { contactsApiService } from '@/features/contacts/contacts.service';
import { useContactInvoiceButtons } from '@/features/invoicing/composables/useInvoicingSmartButtons';
import { formatIdr } from '@/features/invoicing/invoicing.meta';
import type { ContactDetailDto, ContactDuplicateDto } from '@nusa-erp/core-manifest';
import { useLeaveGuard } from '@/composables/useLeaveGuard';
import { ref, computed, nextTick, onMounted, watch, onBeforeUnmount } from 'vue';
import { useRoute, useRouter } from 'vue-router';
import { useContactsStore, type CreateContactPayload, type UpdateContactPayload } from '@/stores/contacts';
import { useWorkspaceStore } from '@/stores/workspace';
import { useAuthStore } from '@/stores/auth';
import { useTabBack, useTabNavigation } from '@/composables/useTabNavigation';
import ConfirmDialog from '@/components/common/ConfirmDialog.vue';
import LoadingState from '@/components/common/LoadingState.vue';
import RecordHeader, { type RecordAction } from '@/components/common/RecordHeader.vue';

const route = useRoute();
const router = useRouter();
const contactsStore = useContactsStore();
const workspaceStore = useWorkspaceStore();
const openTab = useTabNavigation('contacts');

const isEditMode = computed(() => !!route.params.id && route.params.id !== 'new');
const contactId = computed(() => (isEditMode.value ? (route.params.id as string) : ''));

const type = ref<ContactType>(route.query.type === 'PERSON' ? 'PERSON' : 'COMPANY');
const name = ref('');
// "New vendor" opens the form for a vendor only
const startsAsVendor = route.query.category === 'vendor';
const isCustomer = ref(!startsAsVendor);
const isVendor = ref(startsAsVendor);
const email = ref('');
const phone = ref('');
const mobile = ref('');
const website = ref('');
const parentContactId = ref<string | null>((route.query.parentContactId as string) || null);
const notes = ref('');
// Tax identity: same rules as the API, shared in core-manifest
const taxIdType = ref<TaxIdType | null>(null);
const taxIdNumber = ref('');
const nitku = ref('');
const isPkp = ref(false);
// What the tabs edit
const saved = ref<ContactDetailDto | null>(null);
const profile = ref(profileOf());
const { summary } = useContactInvoiceButtons(computed(() => saved.value?.id), saved);
const imageField = ref<InstanceType<typeof ContactImageField> | null>(null);
const tab = ref<'contacts' | 'commercial' | 'invoicing' | 'notes'>('contacts');
const taxIdTypeItems = TAX_ID_TYPES.map((value) => ({ value, title: TAX_ID_TYPE_LABELS[value] }));
const hasTin = computed(() => taxIdType.value === 'NPWP' || taxIdType.value === 'NIK');

// Credit Limit & Partner Bank Accounts
// Bank accounts and the credit limit are for contacts.financial: without it the section is hidden and the request leaves both out
const canFinancial = computed(() => useAuthStore().hasPermission('contacts.financial'));
const canCreate = computed(() => useAuthStore().hasPermission('contacts.create'));
const creditLimit = ref<number>(0);
interface BankAccountRow {
  bankName: string;
  accountNumber: string;
  accountHolder: string;
  branch: string;
  isPrimary: boolean;
}
const bankAccounts = ref<BankAccountRow[]>([]);

function addBankAccount() {
  bankAccounts.value.push({
    bankName: 'BCA',
    accountNumber: '',
    accountHolder: name.value.trim(),
    branch: '',
    isPrimary: bankAccounts.value.length === 0,
  });
  onFormChanged();
}

function removeBankAccount(index: number) {
  const wasPrimary = bankAccounts.value[index]?.isPrimary;
  bankAccounts.value.splice(index, 1);
  if (wasPrimary && bankAccounts.value.length > 0 && bankAccounts.value[0]) {
    bankAccounts.value[0].isPrimary = true;
  }
  onFormChanged();
}

function setPrimaryBankAccount(index: number) {
  bankAccounts.value.forEach((b, i) => {
    b.isPrimary = i === index;
  });
  onFormChanged();
}

// Warning while a contact is entered: another active contact already has this email, tax number or name
const duplicates = ref<ContactDuplicateDto[]>([]);
const DUPLICATE_REASON: Record<ContactDuplicateDto['reasons'][number], string> = { EMAIL: 'same email', TAX_ID: 'same tax number', NAME: 'same name' };
let duplicateTimer: ReturnType<typeof setTimeout> | undefined;
async function checkDuplicates() {
  try {
    duplicates.value = await contactsApiService.findDuplicates({
      name: name.value,
      email: email.value,
      taxIdNumber: taxIdNumber.value,
      excludeId: contactId.value || undefined,
    });
  } catch {
    duplicates.value = [];
  }
}
function openDuplicate(d: ContactDuplicateDto) {
  openTab(`/contacts/${d.id}`, d.name, 'mdi-account-outline', 'contact-detail', d.id);
}
onBeforeUnmount(() => clearTimeout(duplicateTimer));

// Tags (Odoo contact tags): the shared commercial tags
const tagIds = ref<string[]>([]);
const availableTags = ref<TagDto[]>([]);

// Further addresses: where invoices and deliveries go (Odoo child contact types)
interface ExtraAddressRow { type: ContactAddressType; label: string; street: string; street2: string; city: string; province: string; postalCode: string; countryCode: string }
const extraAddresses = ref<ExtraAddressRow[]>([]);
const ADDRESS_TYPE_LABELS: Record<ContactAddressType, string> = { CONTACT: 'Contact', INVOICE: 'Invoice address', DELIVERY: 'Delivery address', OTHER: 'Other address' };
const extraTypeItems = CONTACT_ADDRESS_TYPES.filter((t) => t !== 'CONTACT').map((t) => ({ value: t, title: ADDRESS_TYPE_LABELS[t] }));

function addExtraAddress() {
  const used = new Set(extraAddresses.value.map((a) => a.type));
  const type = (['INVOICE', 'DELIVERY'] as const).find((t) => !used.has(t)) ?? 'OTHER';
  extraAddresses.value.push({ type, label: ADDRESS_TYPE_LABELS[type], street: '', street2: '', city: '', province: '', postalCode: '', countryCode: 'ID' });
  onFormChanged();
}

function removeExtraAddress(index: number) {
  extraAddresses.value.splice(index, 1);
  onFormChanged();
}

const addressLabel = ref('Head office');
const street = ref('');
const street2 = ref('');
const city = ref('');
const province = ref('');
const postalCode = ref('');
const countryCode = ref('ID');
const countryItems = COUNTRIES.map((c) => ({ value: c.code, title: c.name }));
// Suggestions only: fiscal positions match the province by name, any other text is kept
const provinceItems = (code: string) => getStatesForCountries([code]).map((s) => s.name);

const isSubmitting = ref(false);
const isLoadingContact = ref(false);
const formErrors = ref<Record<string, string>>({});
const submitError = ref<string | null>(null);
const isDirty = ref(false);
const isDiscardConfirmOpen = ref(false);
// Menu, tab and route changes ask before unsaved changes are lost
const leaveGuard = useLeaveGuard(isDirty, isDiscardConfirmOpen);

watch([name, email, taxIdNumber], () => {
  clearTimeout(duplicateTimer);
  duplicateTimer = setTimeout(() => void checkDuplicates(), 600);
});

onMounted(async () => {
  if (contactsStore.companyOptions.length === 0) {
    await contactsStore.fetchCompanyOptions();
  }
  commercialApi.listTags().then((tags) => (availableTags.value = tags)).catch(() => undefined);

  if (isEditMode.value) {
    isLoadingContact.value = true;
    try {
      const contact = await contactsStore.fetchContactDetail(contactId.value);
      if (contact) {
        type.value = contact.type;
        name.value = contact.name;
        isCustomer.value = contact.isCustomer;
        isVendor.value = contact.isVendor;
        email.value = contact.email || '';
        phone.value = contact.phone || '';
        mobile.value = contact.mobile || '';
        website.value = contact.website || '';
        parentContactId.value = contact.parentContactId || null;
        notes.value = contact.notes || '';
        saved.value = contact;
        profile.value = profileOf(contact);
        taxIdType.value = contact.taxIdType;
        taxIdNumber.value = contact.taxIdNumber || '';
        nitku.value = contact.nitku || '';
        isPkp.value = contact.isPkp;
        creditLimit.value = Number(contact.creditLimit ?? 0) || 0;
        bankAccounts.value = (contact.bankAccounts ?? []).map((b) => ({
          bankName: b.bankName,
          accountNumber: b.accountNumber,
          accountHolder: b.accountHolder,
          branch: b.branch || '',
          isPrimary: Boolean(b.isPrimary),
        }));

        tagIds.value = (contact.tags ?? []).map((t) => t.id);
        extraAddresses.value = (contact.addresses ?? [])
          .filter((a) => !a.isPrimary)
          .map((a) => ({
            type: (a.type && a.type !== 'CONTACT' ? a.type : 'OTHER') as ContactAddressType,
            label: a.label,
            street: a.street || '',
            street2: a.street2 || '',
            city: a.city || '',
            province: a.province || '',
            postalCode: a.postalCode || '',
            countryCode: a.countryCode || 'ID',
          }));

        const primaryAddr = contact.addresses?.find((a) => a.isPrimary) || contact.addresses?.[0];
        if (primaryAddr) {
          addressLabel.value = primaryAddr.label;
          street.value = primaryAddr.street || '';
          street2.value = primaryAddr.street2 || '';
          city.value = primaryAddr.city || '';
          province.value = primaryAddr.province || '';
          postalCode.value = primaryAddr.postalCode || '';
          countryCode.value = primaryAddr.countryCode || 'ID';
        }

        workspaceStore.updateTabTitle(`contacts:contact-edit:${contact.id}`, `Edit ${contact.name}`);
      } else {
        submitError.value = contactsStore.error || 'The contact was not found.';
      }
    } catch (err: any) {
      submitError.value = err.message || 'Could not load the contact for editing.';
    } finally {
      isLoadingContact.value = false;
    }
  }
  const parentId = parentContactId.value;
  if (parentId && !contactsStore.companyOptions.some((c) => c.id === parentId)) {
    const parent = saved.value?.parentContact ?? (await contactsApiService.getContactById(parentId).catch(() => null));
    if (parent) otherParent.value = { id: parent.id, name: parent.name };
  }
  await nextTick();
  watch(profile, onFormChanged, { deep: true });
});

// The options hold the first 100 companies; the chosen one can be another
const otherParent = ref<{ id: string; name: string } | null>(null);
const availableParentCompanies = computed(() => {
  const options = contactsStore.companyOptions.filter((c) => c.id !== contactId.value);
  return otherParent.value ? [otherParent.value, ...options] : options;
});

function onFormChanged() {
  isDirty.value = true;
}

function handleDiscard() {
  if (isDirty.value) {
    isDiscardConfirmOpen.value = true;
  } else {
    navigateBack();
  }
}

function confirmDiscard() {
  if (leaveGuard.leave()) return;
  isDirty.value = false;
  isDiscardConfirmOpen.value = false;
  navigateBack();
}

function addPerson() {
  const query = new URLSearchParams({ type: 'PERSON', parentContactId: contactId.value, ...(isVendor.value && !isCustomer.value ? { category: 'vendor' } : {}) });
  openTab(`/contacts/new?${query}`, 'New contact person', 'mdi-account-plus-outline', 'contact-new', contactId.value);
}

const tabBack = useTabBack();
function navigateBack() {
  tabBack(() => {
    if (isEditMode.value) {
      router.push(`/contacts/${contactId.value}`);
    } else {
      router.push('/contacts');
    }
  });
}

function openDetail(contact: { id: string; name: string; type: ContactType }) {
  openTab(`/contacts/${contact.id}`, contact.name, contact.type === 'PERSON' ? 'mdi-account-outline' : 'mdi-domain', 'contact-detail', contact.id);
}

async function handleSave() {
  formErrors.value = {};
  submitError.value = null;

  if (!name.value.trim()) {
    formErrors.value.name = 'Enter the contact name';
  }
  if (email.value.trim() && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.value.trim())) {
    formErrors.value.email = 'Enter a valid email address';
  }
  if (!isCustomer.value && !isVendor.value) {
    submitError.value = 'Select at least one category: Customer or Vendor';
    return;
  }
  const tax = validateTaxIdentity({ taxIdType: taxIdType.value, taxIdNumber: taxIdNumber.value, nitku: hasTin.value ? nitku.value : '', isPkp: isPkp.value });
  if (!tax.ok) formErrors.value[tax.field] = tax.error;
  // An address needs a street and a city; nothing is filled in on the user's behalf
  const startedAddress = Boolean(street.value.trim() || street2.value.trim() || city.value.trim() || province.value.trim() || postalCode.value.trim());
  if (startedAddress && !street.value.trim()) formErrors.value.street = 'Enter the street for the address';
  if (startedAddress && !city.value.trim()) formErrors.value.city = 'Enter the city for the address';
  const incompleteExtra = extraAddresses.value.findIndex((a) => !a.street.trim() || !a.city.trim());
  if (incompleteExtra >= 0) formErrors.value.extraAddresses = `Address ${incompleteExtra + 1} needs a street and a city`;
  if (incompleteExtra >= 0) tab.value = 'contacts';
  if (Object.keys(formErrors.value).length > 0) return;
  const taxPayload = tax.ok ? tax.value : null;

  isSubmitting.value = true;

  try {
    const addressData = startedAddress
      ? {
          label: addressLabel.value.trim() || 'Head office',
          street: street.value.trim(),
          street2: street2.value.trim() || undefined,
          city: city.value.trim(),
          province: province.value.trim() || undefined,
          postalCode: postalCode.value.trim() || undefined,
          countryCode: countryCode.value.trim() || 'ID',
          isPrimary: true,
        }
      : isEditMode.value
        ? null // an emptied main address is removed (leaving it out would keep the old one)
        : undefined;

    const extraPayload = extraAddresses.value.map((a) => ({
      type: a.type,
      label: a.label.trim() || ADDRESS_TYPE_LABELS[a.type],
      street: a.street.trim(),
      street2: a.street2.trim() || undefined,
      city: a.city.trim(),
      province: a.province.trim() || undefined,
      postalCode: a.postalCode.trim() || undefined,
      countryCode: a.countryCode,
    }));

    const cleanBankAccounts = bankAccounts.value
      .filter((b) => b.bankName.trim() && b.accountNumber.trim() && b.accountHolder.trim())
      .map((b) => ({
        bankName: b.bankName.trim(),
        accountNumber: b.accountNumber.trim(),
        accountHolder: b.accountHolder.trim(),
        branch: b.branch.trim() || null,
        isPrimary: b.isPrimary,
      }));

    if (isEditMode.value) {
      const payload: UpdateContactPayload = {
        name: name.value.trim(),
        type: type.value,
        isCustomer: isCustomer.value,
        isVendor: isVendor.value,
        // An empty box clears the value: null, not "left out"
        email: email.value.trim() || null,
        phone: phone.value.trim() || null,
        mobile: mobile.value.trim() || null,
        website: website.value.trim() || null,
        parentContactId: type.value === 'PERSON' ? parentContactId.value : null,
        notes: notes.value.trim() || null,
        ...(canFinancial.value ? { creditLimit: isCustomer.value ? Math.max(0, Number(creditLimit.value) || 0) : 0, bankAccounts: cleanBankAccounts } : {}),
        ...taxPayload,
        ...profilePayload(profile.value),
        address: addressData,
        extraAddresses: extraPayload,
        tagIds: tagIds.value,
      };

      const result = await contactsStore.updateContact(contactId.value, payload);
      if (!result.success || !result.contact) {
        throw new Error(result.message || 'Could not update the contact');
      }
      const updated = result.contact;
      await imageField.value?.commit(updated.id);
      isDirty.value = false;

      openDetail(updated);
    } else {
      const payload: CreateContactPayload = {
        name: name.value.trim(),
        type: type.value,
        isCustomer: isCustomer.value,
        isVendor: isVendor.value,
        email: email.value.trim() || undefined,
        phone: phone.value.trim() || undefined,
        mobile: mobile.value.trim() || undefined,
        website: website.value.trim() || undefined,
        parentContactId: type.value === 'PERSON' ? parentContactId.value || undefined : undefined,
        notes: notes.value.trim() || undefined,
        ...(canFinancial.value ? { creditLimit: isCustomer.value ? Math.max(0, Number(creditLimit.value) || 0) : 0, bankAccounts: cleanBankAccounts } : {}),
        ...taxPayload,
        ...profilePayload(profile.value),
        address: addressData ?? undefined,
        extraAddresses: extraPayload,
        tagIds: tagIds.value,
      };

      const result = await contactsStore.createContact(payload);
      if (!result.success || !result.contact) {
        throw new Error(result.message || 'Could not create the contact');
      }
      const created = result.contact;
      // The contact exists from here on: a refused image must not lead to saving it a second time
      await imageField.value?.commit(created.id).catch(() => undefined);
      isDirty.value = false;

      openDetail(created);
    }
  } catch (err: any) {
    submitError.value = err.message || 'Could not save the contact';
  } finally {
    isSubmitting.value = false;
  }
}

const headerActions = computed<RecordAction[]>(() => [
  { id: 'save', label: 'Save', icon: 'mdi-content-save-outline', primary: true, loading: isSubmitting.value, disabled: isLoadingContact.value, onClick: () => void handleSave() },
  { id: 'discard', label: 'Discard', icon: 'mdi-close', disabled: isSubmitting.value, onClick: handleDiscard },
]);
</script>

<template>
  <div class="wp-page pa-4 pa-md-6">
    <RecordHeader
      :title="isEditMode ? `Edit ${name || 'contact'}` : startsAsVendor ? 'New vendor' : 'New contact'"
      subtitle="Contact data is used in sales, purchasing and invoicing."
      :actions="headerActions"
    />

    <v-alert v-if="submitError" type="error" variant="tonal" density="compact" closable class="mb-4" @click:close="submitError = null">
      {{ submitError }}
    </v-alert>

    <LoadingState v-if="isLoadingContact" :rows="5" :columns="2" />

    <form v-else novalidate @submit.prevent="handleSave">
      <v-alert v-if="duplicates.length" type="warning" variant="tonal" density="compact" class="mb-4">
        <div class="mb-1">A contact like this already exists:</div>
        <div v-for="d in duplicates" :key="d.id">
          <button type="button" class="inline-link" @click="openDuplicate(d)">{{ d.name }}</button>
          <span class="wp-muted"> ({{ d.reasons.map((r) => DUPLICATE_REASON[r]).join(', ') }})</span>
        </div>
        <div class="wp-muted mt-1">You can still save. To combine two contacts, open the one to keep and choose Merge duplicates.</div>
      </v-alert>

      <section class="wp-card mb-4" aria-label="Identity">
        <div class="identity">
          <ContactImageField ref="imageField" :contact-id="contactId" :image-updated-at="saved?.imageUpdatedAt ?? null" :person="type === 'PERSON'" @changed="onFormChanged" />
          <div class="identity-main">
            <div class="choice-row">
              <v-radio-group v-model="type" inline hide-details density="compact" aria-label="Contact type" @update:model-value="onFormChanged">
                <v-radio label="Person" value="PERSON" color="primary" />
                <v-radio label="Company" value="COMPANY" color="primary" />
              </v-radio-group>
              <div class="choice-inline" role="group" aria-label="Category">
                <v-checkbox v-model="isCustomer" label="Customer" color="primary" hide-details density="compact" @update:model-value="onFormChanged" />
                <v-checkbox v-model="isVendor" label="Vendor" color="primary" hide-details density="compact" @update:model-value="onFormChanged" />
              </div>
            </div>
            <v-text-field
              v-model="name"
              :label="type === 'PERSON' ? 'Full name *' : 'Company name *'"
              aria-required="true"
              variant="outlined"
              density="comfortable"
              hide-details="auto"
              class="name"
              :error-messages="formErrors.name"
              @update:model-value="onFormChanged"
            />
            <div v-if="type === 'PERSON'" class="form-grid">
              <v-autocomplete v-model="parentContactId" :items="availableParentCompanies" item-title="name" item-value="id" label="Works for" placeholder="Company" variant="outlined" density="comfortable" clearable hide-details @update:model-value="onFormChanged" />
              <v-text-field v-model="profile.jobPosition" label="Job position" placeholder="Sales director" maxlength="100" variant="outlined" density="comfortable" hide-details />
            </div>
          </div>
        </div>

        <div class="halves">
          <div>
            <h2 class="wp-section-title">Address</h2>
            <div class="form-grid">
              <v-text-field v-model="street" class="wide" label="Street" variant="outlined" density="comfortable" hide-details="auto" :error-messages="formErrors.street" @update:model-value="onFormChanged" />
              <v-text-field v-model="street2" class="wide" label="Building, floor or unit" variant="outlined" density="comfortable" hide-details @update:model-value="onFormChanged" />
              <v-text-field v-model="city" label="City or regency" variant="outlined" density="comfortable" hide-details="auto" :error-messages="formErrors.city" @update:model-value="onFormChanged" />
              <v-combobox :model-value="province" :items="provinceItems(countryCode)" label="Province" variant="outlined" density="comfortable" hide-details @update:model-value="province = $event ?? ''; onFormChanged()" />
              <v-text-field v-model="postalCode" label="Postal code" variant="outlined" density="comfortable" hide-details @update:model-value="onFormChanged" />
              <v-select v-model="countryCode" :items="countryItems" label="Country" variant="outlined" density="comfortable" hide-details @update:model-value="onFormChanged" />
              <v-text-field v-model="addressLabel" class="wide" label="Address label" placeholder="Head office, Warehouse" variant="outlined" density="comfortable" hide-details @update:model-value="onFormChanged" />
            </div>
          </div>
          <div>
            <h2 class="wp-section-title">Communication</h2>
            <div class="form-grid">
              <v-text-field v-model="phone" label="Office phone" type="tel" variant="outlined" density="comfortable" hide-details @update:model-value="onFormChanged" />
              <v-text-field v-model="mobile" label="Mobile or WhatsApp" type="tel" variant="outlined" density="comfortable" hide-details @update:model-value="onFormChanged" />
              <v-text-field v-model="email" label="Email" type="email" variant="outlined" density="comfortable" hide-details="auto" :error-messages="formErrors.email" @update:model-value="onFormChanged" />
              <v-text-field v-model="website" label="Website" variant="outlined" density="comfortable" hide-details @update:model-value="onFormChanged" />
              <v-select v-model="tagIds" class="wide" :items="availableTags" item-value="id" item-title="name" label="Tags" multiple chips closable-chips clearable variant="outlined" density="comfortable" hide-details @update:model-value="onFormChanged" />
            </div>
            <h2 class="wp-section-title mt-6">Tax identity</h2>
            <div class="form-grid">
              <v-select
                v-model="taxIdType"
                :items="taxIdTypeItems"
                label="Identity type"
                clearable
                variant="outlined"
                density="comfortable"
                hint="NPWP for businesses; NIK for individuals"
                persistent-hint
                @update:model-value="onFormChanged"
              />
              <v-text-field
                v-model="taxIdNumber"
                :label="taxIdType ? `${TAX_ID_TYPE_LABELS[taxIdType]} number` : 'Identity number'"
                :disabled="!taxIdType"
                inputmode="numeric"
                maxlength="40"
                variant="outlined"
                density="comfortable"
                :hint="taxIdType === 'NPWP' ? '16 digits; the old 15-digit format is converted automatically' : undefined"
                persistent-hint
                :error-messages="formErrors.taxIdNumber"
                @update:model-value="onFormChanged"
              />
              <v-text-field
                v-if="hasTin"
                v-model="nitku"
                label="NITKU"
                inputmode="numeric"
                maxlength="40"
                variant="outlined"
                density="comfortable"
                hint="Optional, 22 digits: identity number + 6-digit place of business code"
                persistent-hint
                :error-messages="formErrors.nitku"
                @update:model-value="onFormChanged"
              />
            </div>
            <v-checkbox v-model="isPkp" label="Taxable entrepreneur (PKP)" color="primary" density="compact" hide-details="auto" :error-messages="formErrors.isPkp" @update:model-value="onFormChanged" />
          </div>
        </div>
      </section>

      <section class="wp-card tabs-card" aria-label="More information">
        <v-tabs v-model="tab" density="comfortable" color="primary" show-arrows class="tabs">
          <v-tab value="contacts" class="text-none">Contacts</v-tab>
          <v-tab value="commercial" class="text-none">Sales &amp; purchase</v-tab>
          <v-tab value="invoicing" class="text-none">Invoicing</v-tab>
          <v-tab value="notes" class="text-none">Notes</v-tab>
        </v-tabs>
        <v-window v-model="tab" class="panel">
          <v-window-item value="contacts">
            <template v-if="type === 'COMPANY'">
              <div class="part-head">
                <h2 class="wp-section-title mb-0">Contact persons</h2>
                <v-btn v-if="isEditMode && canCreate" variant="outlined" size="small" class="text-none" prepend-icon="mdi-account-plus-outline" @click="addPerson">Add contact person</v-btn>
              </div>
              <div v-if="saved?.subContacts?.length" class="people">
                <button v-for="p in saved.subContacts" :key="p.id" type="button" class="person" @click="openDetail(p)">
                  <ContactAvatar :contact="p" :size="40" />
                  <span class="person-text"><strong>{{ p.name }}</strong><span>{{ p.jobPosition || p.email || p.mobile || p.phone || 'No details yet' }}</span></span>
                </button>
              </div>
              <p v-else class="wp-muted">{{ isEditMode ? 'Nobody yet.' : 'Save the company first; then its contact persons can be added here.' }}</p>
            </template>
            <div class="part-head" :class="{ 'mt-6': type === 'COMPANY' }">
              <h2 class="wp-section-title mb-0">Other addresses</h2>
              <v-btn variant="outlined" size="small" class="text-none" prepend-icon="mdi-map-marker-plus" @click="addExtraAddress">Add address</v-btn>
            </div>
            <p class="wp-muted mb-3">Invoices use the invoice address and deliveries the delivery address; without one they use the address above.</p>
        <v-alert v-if="formErrors.extraAddresses" type="error" variant="tonal" density="compact" class="mb-3">{{ formErrors.extraAddresses }}</v-alert>
        <div v-for="(a, i) in extraAddresses" :key="i" class="form-grid mb-4">
          <v-select v-model="a.type" :items="extraTypeItems" label="Type" variant="outlined" density="comfortable" @update:model-value="onFormChanged" />
          <v-text-field v-model="a.label" label="Label" variant="outlined" density="comfortable" @update:model-value="onFormChanged" />
          <v-text-field v-model="a.street" label="Street" variant="outlined" density="comfortable" @update:model-value="onFormChanged" />
          <v-text-field v-model="a.street2" label="Building, floor or unit" variant="outlined" density="comfortable" @update:model-value="onFormChanged" />
          <v-text-field v-model="a.city" label="City or regency" variant="outlined" density="comfortable" @update:model-value="onFormChanged" />
          <v-combobox :model-value="a.province" :items="provinceItems(a.countryCode)" label="Province" variant="outlined" density="comfortable" @update:model-value="a.province = $event ?? ''; onFormChanged()" />
          <v-text-field v-model="a.postalCode" label="Postal code" variant="outlined" density="comfortable" @update:model-value="onFormChanged" />
          <v-select v-model="a.countryCode" :items="countryItems" label="Country" variant="outlined" density="comfortable" @update:model-value="onFormChanged" />
          <div class="d-flex align-center"><v-btn variant="text" color="error" size="small" class="text-none" prepend-icon="mdi-delete-outline" @click="removeExtraAddress(i)">Remove</v-btn></div>
        </div>
        <p v-if="extraAddresses.length === 0" class="wp-muted">No other address.</p>
          </v-window-item>

          <v-window-item value="commercial" eager>
            <ContactCommercialFields v-model="profile" :contact="saved" />
          </v-window-item>

          <v-window-item value="invoicing">
            <template v-if="canFinancial">
              <div class="part-head">
                <h2 class="wp-section-title mb-0">Bank accounts</h2>
                <v-btn variant="outlined" size="small" class="text-none" prepend-icon="mdi-bank-plus" @click="addBankAccount">Add bank account</v-btn>
              </div>
        <p v-if="bankAccounts.length === 0" class="text-body-2 text-medium-emphasis mb-0">
          No partner bank accounts added yet. Add bank accounts for vendor payouts or customer refunds.
        </p>
        <div v-else class="d-flex flex-column ga-3">
          <div
            v-for="(acct, idx) in bankAccounts"
            :key="idx"
            class="bank-account-row"
          >
            <v-text-field
              v-model="acct.bankName"
              label="Bank name *"
              aria-required="true"
              placeholder="BCA / Mandiri / BRI / BNI"
              variant="outlined"
              density="compact"
              hide-details
              @update:model-value="onFormChanged"
            />
            <v-text-field
              v-model="acct.accountNumber"
              label="Account number *"
              aria-required="true"
              variant="outlined"
              density="compact"
              hide-details
              @update:model-value="onFormChanged"
            />
            <v-text-field
              v-model="acct.accountHolder"
              label="Account holder *"
              aria-required="true"
              variant="outlined"
              density="compact"
              hide-details
              @update:model-value="onFormChanged"
            />
            <v-text-field
              v-model="acct.branch"
              label="Branch (optional)"
              variant="outlined"
              density="compact"
              hide-details
              @update:model-value="onFormChanged"
            />
            <div class="d-flex align-center ga-2">
              <v-checkbox
                :model-value="acct.isPrimary"
                label="Primary"
                :aria-label="`Primary account: ${acct.bankName || 'account'} ${acct.accountNumber || idx + 1}`"
                color="primary"
                density="compact"
                hide-details
                @update:model-value="() => setPrimaryBankAccount(idx)"
              />
              <v-btn
                icon="mdi-delete-outline"
                variant="text"
                size="small"
                color="error"
                title="Remove bank account"
                :aria-label="`Remove bank account ${acct.accountNumber || idx + 1}`"
                @click="removeBankAccount(idx)"
              />
            </div>
          </div>
        </div>
            </template>
            <p v-else class="wp-muted">Bank accounts and credit limits are only shown to people who may see financial data of contacts.</p>
            <div class="halves">
              <section aria-labelledby="cf-follow">
                <h2 id="cf-follow" class="wp-section-title">Invoice follow-ups</h2>
                <ContactFollowUpFields v-model="profile" :contact="saved" />
              </section>
              <div class="notes">
                <section aria-labelledby="cf-peppol">
                  <h2 id="cf-peppol" class="wp-section-title">Customer invoices</h2>
                  <div class="form-grid">
                    <v-autocomplete v-model="profile.peppolScheme" :items="PEPPOL_SCHEMES" label="Peppol scheme" clearable variant="outlined" density="comfortable" hide-details />
                    <v-text-field v-model="profile.peppolId" label="Peppol ID" maxlength="50" variant="outlined" density="comfortable" hide-details />
                  </div>
                  <p class="wp-hint mt-1">Kept on the contact: invoices are not sent over Peppol yet.</p>
                </section>
                <section aria-labelledby="cf-credit">
                  <h2 id="cf-credit" class="wp-section-title">Credit limits</h2>
                  <dl v-if="summary" class="wp-facts mb-4">
                    <div><dt>Total receivable</dt><dd>{{ formatIdr(summary.receivableDue) }}</dd></div>
                    <div><dt>Days sales outstanding (DSO)</dt><dd>{{ summary.daysSalesOutstanding }} days</dd></div>
                  </dl>
                  <v-text-field
                    v-if="canFinancial"
                    v-model.number="creditLimit"
                    label="Partner limit"
                    type="number"
                    min="0"
                    prefix="Rp"
                    :disabled="!isCustomer"
                    variant="outlined"
                    density="comfortable"
                    :hint="isCustomer ? 'Warns on sales orders and customer invoices; 0 = no limit' : 'Tick Customer above to set a limit'"
                    persistent-hint
                    @update:model-value="onFormChanged"
                  />
                </section>
              </div>
            </div>
          </v-window-item>

          <v-window-item value="notes">
            <div class="notes">
              <v-textarea v-model="notes" label="Internal notes" hint="Only visible to your team" persistent-hint rows="3" auto-grow variant="outlined" density="comfortable" @update:model-value="onFormChanged" />
              <v-textarea v-if="isCustomer" v-model="profile.saleWarning" label="Warning on sales" placeholder="Shown on every quotation and customer invoice of this contact" maxlength="500" rows="2" auto-grow variant="outlined" density="comfortable" hide-details />
              <v-textarea v-if="isVendor" v-model="profile.purchaseWarning" label="Warning on purchases" placeholder="Shown on every purchase order and bill of this contact" maxlength="500" rows="2" auto-grow variant="outlined" density="comfortable" hide-details />
            </div>
          </v-window-item>
        </v-window>
      </section>
    </form>

    <ConfirmDialog
      v-model="isDiscardConfirmOpen"
      title="Discard changes?"
      message="Changes to this contact are not saved and will be lost."
      confirm-text="Discard changes"
      cancel-text="Keep editing"
      color="error"
      icon="mdi-alert-outline"
      @confirm="confirmDiscard"
    />
  </div>
</template>

<style scoped>
.inline-link {
  background: none;
  border: 0;
  padding: 0;
  font: inherit;
  font-weight: 600;
  color: var(--erp-link);
  text-decoration: underline;
  cursor: pointer;
}
.inline-link:focus-visible {
  outline: 2px solid var(--erp-link);
  outline-offset: 2px;
  border-radius: 2px;
}
.identity {
  display: flex;
  flex-wrap: wrap;
  gap: 20px;
}

.identity-main {
  display: flex;
  flex-direction: column;
  gap: 12px;
  flex: 1 1 320px;
  min-width: 0;
}

.name {
  flex: 0 0 auto;
}

.name :deep(input) {
  font-size: 18px;
  font-weight: 600;
}

.halves {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(340px, 1fr));
  gap: 24px 40px;
  margin-top: 24px;
}

.halves .form-grid {
  grid-template-columns: repeat(2, minmax(0, 1fr));
}

.form-grid {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(200px, 1fr));
  gap: 12px 16px;
}

.wide {
  grid-column: 1 / -1;
}

.choice-row,
.choice-inline {
  display: flex;
  flex-wrap: wrap;
  gap: 0 24px;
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

.people {
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(240px, 1fr));
  gap: 12px;
}

.person {
  display: flex;
  align-items: center;
  gap: 12px;
  min-width: 0;
  padding: 10px 12px;
  border: 1px solid var(--erp-border);
  border-radius: var(--erp-radius-md);
  background-color: var(--erp-surface);
  text-align: left;
  cursor: pointer;
}

.person:hover {
  border-color: var(--erp-action);
}

.person:focus-visible {
  outline: 2px solid var(--erp-focus-ring);
  outline-offset: 1px;
}

.person-text {
  display: flex;
  flex-direction: column;
  min-width: 0;
  font-size: 13px;
  overflow-wrap: anywhere;
}

.person-text > span {
  font-size: 12px;
  color: var(--erp-text-secondary);
}

.notes {
  display: flex;
  flex-direction: column;
  gap: 16px;
}

.bank-account-row {
  display: grid;
  grid-template-columns: 1fr 1.2fr 1.2fr 1fr auto;
  gap: 10px;
  align-items: center;
}

@media (max-width: 900px) {
  .bank-account-row {
    grid-template-columns: 1fr;
  }

  .halves,
  .halves .form-grid {
    grid-template-columns: 1fr;
  }
}
</style>
