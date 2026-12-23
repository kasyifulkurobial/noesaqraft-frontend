<script setup lang="ts">
import { computed, onMounted, ref } from 'vue';
import { useRoute } from 'vue-router';
import type {
  ContactListItemDto,
  CreateGiftCardProgramInput,
  GiftCardProgramDto,
  LoyaltyCardDto,
  MailTemplateDto,
  ProductListItemDto,
  SalesGiftCardProgramType,
} from '@nusa-erp/core-manifest';
import { salesApiService } from '@/features/sales/api/sales.service';
import { contactsApiService } from '@/features/contacts/contacts.service';
import { useProductsStore } from '@/stores/products';
import { useAuthStore } from '@/stores/auth';
import { useRecordForm } from '@/composables/useRecordForm';
import { useRecordTitle } from '@/composables/useRecordTitle';
import { useClientPage } from '@/composables/useClientPage';
import RecordHeader, { type RecordAction } from '@/components/common/RecordHeader.vue';
import RecordFormDialogs from '@/components/common/RecordFormDialogs.vue';
import RecordFormBody from '@/components/common/RecordFormBody.vue';
import DataTable, { type DataTableColumn } from '@/components/common/DataTable.vue';
import AppDatePicker from '@/components/common/AppDatePicker.vue';
import MoneyField from '@/components/common/MoneyField.vue';
import NumberField from '@/components/common/NumberField.vue';
import ErpStatusChip from '@/components/erp/ErpStatusChip.vue';
import LoadingState from '@/components/common/LoadingState.vue';
import EmptyState from '@/components/common/EmptyState.vue';

const LIST_PATH = '/sales/gift-cards-ewallet';
const route = useRoute();
const auth = useAuthStore();
const productsStore = useProductsStore();

const id = computed(() => (route.params.id && route.params.id !== 'new' ? String(route.params.id) : undefined));
const isEdit = computed(() => Boolean(id.value));
const canManage = computed(() => auth.hasPermission('sales.manage'));

const form = ref({
  name: '',
  programType: 'GIFT_CARD' as SalesGiftCardProgramType,
  portalPointName: 'Rp',
  mailTemplateId: null as string | null,
  triggerProductIds: [] as string[],
  startDate: '' as string,
  endDate: '' as string,
  isActive: true,
});

const savedName = ref('');
const companyName = ref(auth.activeCompany?.name ?? 'Active company');
const cards = ref<LoyaltyCardDto[]>([]);
const mailTemplates = ref<MailTemplateDto[]>([]);
const customers = ref<ContactListItemDto[]>([]);
const activeTab = ref<'cards'>('cards');
const loading = ref(true);
const loadError = ref<string | null>(null);
const showErrors = ref(false);

const generateDialog = ref(false);
const generateBusy = ref(false);
const generateError = ref<string | null>(null);
const generateForm = ref({
  mode: 'ANONYMOUS' as 'ANONYMOUS' | 'SELECTED',
  quantity: 1 as number | null,
  partnerIds: [] as string[],
  points: 250000 as number | null,
  expirationDate: '' as string,
  description: '',
});

const cardDialog = ref(false);
const selectedCard = ref<LoyaltyCardDto | null>(null);
const adjustDelta = ref<number | null>(0);
const adjustDesc = ref('');
const adjustBusy = ref(false);
const adjustError = ref<string | null>(null);

const programTypeOptions: Array<{ title: string; value: SalesGiftCardProgramType }> = [
  { title: 'Gift Card', value: 'GIFT_CARD' },
  { title: 'eWallet', value: 'EWALLET' },
];

const productOptions = computed(() =>
  (productsStore.products ?? []).map((p: ProductListItemDto) => ({
    id: p.id,
    label: p.internalReference ? `[${p.internalReference}] ${p.name}` : p.name,
  })),
);

const errors = computed(() => ({
  name: form.value.name.trim() ? '' : 'Program name is required',
}));

const formatIdr = (v: number) =>
  new Intl.NumberFormat('id-ID', { style: 'currency', currency: 'IDR', maximumFractionDigits: 0 }).format(v || 0);
const formatDate = (iso: string | null) => (iso ? iso.slice(0, 10) : 'No expiry');

function applyProgram(p: GiftCardProgramDto) {
  savedName.value = p.name;
  companyName.value = p.companyName || auth.activeCompany?.name || 'Active company';
  form.value = {
    name: p.name,
    programType: p.programType,
    portalPointName: p.portalPointName ?? 'Rp',
    mailTemplateId: p.mailTemplateId ?? null,
    triggerProductIds: [...(p.triggerProductIds ?? [])],
    startDate: p.startDate ? p.startDate.slice(0, 10) : '',
    endDate: p.endDate ? p.endDate.slice(0, 10) : '',
    isActive: p.isActive,
  };
  cards.value = p.cards ?? [];
}

const recordForm = useRecordForm(form, {
  listPath: LIST_PATH,
  recordPath: (rid) => `${LIST_PATH}/${rid}`,
  canManage,
  isEdit,
  save,
});

const statusBadge = computed(() =>
  form.value.isActive
    ? { label: 'Active', color: '#166534', bg: '#DCFCE7' }
    : { label: 'Archived', color: '#475569', bg: '#F1F5F9' },
);

const headerActions = computed<RecordAction[]>(() => {
  const base = [...recordForm.actions.value];
  if (isEdit.value && recordForm.readonly.value && canManage.value) {
    base.unshift({
      id: 'generate-cards',
      label: form.value.programType === 'EWALLET' ? 'Generate eWallet' : 'Generate Gift Cards',
      icon: 'mdi-ticket-confirmation-outline',
      onClick: openGenerateDialog,
    });
  }
  return base;
});

useRecordTitle(() => savedName.value, true);

onMounted(async () => {
  try {
    await productsStore.fetchProducts({ isActive: true, limit: 100 }).catch(() => {});
    const [tpls, custRes] = await Promise.all([
      salesApiService.getMailTemplates().catch(() => [] as MailTemplateDto[]),
      contactsApiService.getContacts({ isCustomer: true, limit: 100 }).catch(() => ({ data: [] as ContactListItemDto[] })),
    ]);
    mailTemplates.value = tpls;
    customers.value = custRes.data ?? [];
    if (id.value) {
      const program = await salesApiService.getGiftCardProgram(id.value);
      applyProgram(program);
      recordForm.markClean();
    }
  } catch (err) {
    loadError.value = err instanceof Error ? err.message : 'Program could not be loaded';
  } finally {
    loading.value = false;
  }
});

async function save() {
  showErrors.value = true;
  if (Object.values(errors.value).some(Boolean)) return;
  const f = form.value;
  const payload: CreateGiftCardProgramInput = {
    name: f.name.trim(),
    programType: f.programType,
    portalPointName: f.portalPointName.trim() || 'Rp',
    mailTemplateId: f.mailTemplateId || null,
    triggerProductIds: f.triggerProductIds,
    startDate: f.startDate || null,
    endDate: f.endDate || null,
    isActive: f.isActive,
  };
  await recordForm.commit(async () => {
    const saved = isEdit.value
      ? await salesApiService.updateGiftCardProgram(id.value!, payload)
      : await salesApiService.createGiftCardProgram(payload);
    applyProgram(saved);
    return { id: saved.id, title: saved.name };
  });
}

function openGenerateDialog() {
  generateError.value = null;
  generateForm.value = {
    mode: form.value.programType === 'EWALLET' ? 'SELECTED' : 'ANONYMOUS',
    quantity: 1,
    partnerIds: [],
    points: 250000,
    expirationDate: '',
    description: form.value.programType === 'EWALLET' ? 'Initial eWallet top-up' : 'Gift card issued',
  };
  generateDialog.value = true;
}

async function submitGenerateCards() {
  if (!id.value) return;
  generateError.value = null;
  if (generateForm.value.mode === 'SELECTED' && generateForm.value.partnerIds.length === 0) {
    generateError.value = 'Select at least one customer.';
    return;
  }
  const pts = Number(generateForm.value.points ?? 0);
  if (!Number.isFinite(pts) || pts <= 0) {
    generateError.value = 'Enter an initial balance greater than 0.';
    return;
  }
  generateBusy.value = true;
  try {
    await salesApiService.generateGiftCards(id.value, {
      mode: generateForm.value.mode,
      quantity: generateForm.value.quantity ?? 1,
      partnerIds: generateForm.value.partnerIds,
      points: pts,
      expirationDate: generateForm.value.expirationDate || null,
      description: generateForm.value.description.trim() || null,
    });
    const refreshed = await salesApiService.getGiftCardProgram(id.value);
    applyProgram(refreshed);
    generateDialog.value = false;
  } catch (err) {
    generateError.value = err instanceof Error ? err.message : 'Could not generate cards.';
  } finally {
    generateBusy.value = false;
  }
}

async function openCardDetail(card: LoyaltyCardDto) {
  adjustError.value = null;
  try {
    selectedCard.value = await salesApiService.getLoyaltyCard(card.id);
    adjustDelta.value = 0;
    adjustDesc.value = '';
    cardDialog.value = true;
  } catch (err) {
    recordForm.error.value = err instanceof Error ? err.message : 'Could not load card details.';
  }
}

async function submitCardAdjust() {
  if (!selectedCard.value) return;
  const delta = Number(adjustDelta.value ?? 0);
  if (!Number.isFinite(delta) || delta === 0) {
    adjustError.value = 'Enter a non-zero adjustment amount.';
    return;
  }
  adjustError.value = null;
  adjustBusy.value = true;
  try {
    selectedCard.value = await salesApiService.adjustLoyaltyCard(selectedCard.value.id, {
      delta,
      description: adjustDesc.value.trim() || (delta > 0 ? 'Manual top-up' : 'Manual adjustment'),
    });
    adjustDelta.value = 0;
    adjustDesc.value = '';
    if (id.value) {
      const refreshed = await salesApiService.getGiftCardProgram(id.value);
      applyProgram(refreshed);
    }
  } catch (err) {
    adjustError.value = err instanceof Error ? err.message : 'Could not adjust card balance.';
  } finally {
    adjustBusy.value = false;
  }
}

const { page: cardPage, limit: cardLimit, rows: pagedCards, total: cardTotal } = useClientPage(cards);

const cardColumns: DataTableColumn[] = [
  { key: 'code', label: 'Code' },
  { key: 'partnerName', label: 'Customer', width: '240px' },
  { key: 'points', label: 'Balance', width: '170px' },
  { key: 'expirationDate', label: 'Expiration Date', width: '150px' },
  { key: 'isActive', label: 'Status', width: '110px' },
];
</script>

<template>
  <div class="wp-page pa-4 pa-md-6">
    <LoadingState v-if="loading" :rows="4" :columns="2" />
    <EmptyState
      v-else-if="loadError"
      icon="mdi-alert-circle-outline"
      title="Program could not be loaded"
      :description="loadError"
    />

    <template v-else>
      <RecordHeader
        :title="isEdit ? savedName : 'New Gift Card / eWallet'"
        :subtitle="isEdit ? undefined : 'Configure Gift Card or customer eWallet program rules and voucher generation.'"
        :status="statusBadge"
        :actions="headerActions"
      />

      <v-alert
        v-if="recordForm.error.value"
        type="error"
        variant="tonal"
        density="compact"
        class="mb-4"
        closable
        @click:close="recordForm.error.value = null"
      >
        {{ recordForm.error.value }}
      </v-alert>

      <RecordFormBody :readonly="recordForm.readonly.value" @submit="save">
        <div class="wp-card mb-4">
          <div class="d-flex flex-wrap align-center justify-space-between ga-3 mb-4">
            <h2 class="wp-section-title ma-0">Program configuration</h2>
            <v-switch v-model="form.isActive" label="Active" color="primary" density="compact" hide-details />
          </div>

          <v-row dense class="config-grid">
            <!-- Row 1: Program Name | Currency / Point Label + Company -->
            <v-col cols="12" md="6">
              <v-text-field
                v-model="form.name"
                label="Program Name *"
                placeholder="e.g. Gift Cards IDR 250k, Nusa eWallet"
                variant="outlined"
                density="comfortable"
                hide-details="auto"
                :error-messages="showErrors && errors.name ? [errors.name] : []"
              />
            </v-col>
            <v-col cols="12" sm="6" md="3">
              <v-text-field
                v-model="form.portalPointName"
                label="Currency / Point Label"
                placeholder="Rp"
                variant="outlined"
                density="comfortable"
                hide-details="auto"
              />
            </v-col>
            <v-col cols="12" sm="6" md="3">
              <v-text-field
                :model-value="companyName"
                label="Company"
                variant="outlined"
                density="comfortable"
                readonly
                hide-details="auto"
              />
            </v-col>

            <!-- Row 2: Program Type (radios right of label) | Email Template -->
            <v-col cols="12" md="6" class="d-flex align-center">
              <div class="inline-radio-row w-100">
                <span class="inline-radio-label">Program Type</span>
                <v-radio-group v-model="form.programType" inline density="compact" hide-details class="inline-radio-group">
                  <v-radio
                    v-for="opt in programTypeOptions"
                    :key="opt.value"
                    :label="opt.title"
                    :value="opt.value"
                    color="primary"
                    class="mr-3"
                  />
                </v-radio-group>
              </div>
            </v-col>
            <v-col cols="12" md="6">
              <v-autocomplete
                v-model="form.mailTemplateId"
                :items="mailTemplates"
                item-title="name"
                item-value="id"
                label="Email Template"
                clearable
                variant="outlined"
                density="comfortable"
                placeholder="Default notification template"
                hide-details="auto"
              />
            </v-col>

            <!-- Row 3: Gift Card / Top-Up Products | Start Date + End Date -->
            <v-col cols="12" md="6">
              <v-autocomplete
                v-model="form.triggerProductIds"
                :items="productOptions"
                item-title="label"
                item-value="id"
                label="Gift Card / Top-Up Products"
                multiple
                chips
                closable-chips
                variant="outlined"
                density="comfortable"
                hint="Products on sales orders that issue or top up this program"
                persistent-hint
                hide-details="auto"
              />
            </v-col>
            <v-col cols="12" sm="6" md="3">
              <AppDatePicker v-model="form.startDate" label="Start Date" hide-details="auto" />
            </v-col>
            <v-col cols="12" sm="6" md="3">
              <AppDatePicker v-model="form.endDate" label="End Date" hide-details="auto" />
            </v-col>
          </v-row>

          <section aria-label="Issued cards" class="mt-5">
            <v-tabs v-model="activeTab" color="primary" density="compact" class="odoo-tabs">
              <v-tab value="cards" class="text-none">
                {{ form.programType === 'EWALLET' ? `eWallets (${cards.length})` : `Gift Cards (${cards.length})` }}
              </v-tab>
            </v-tabs>

            <div class="pt-4">
              <div v-if="!isEdit" class="text-body-2 text-medium-emphasis">
                Save this program first, then click <strong>{{ form.programType === 'EWALLET' ? 'Generate eWallet' : 'Generate Gift Cards' }}</strong> to issue codes and balances.
              </div>
              <DataTable
                v-else
                v-model:page="cardPage"
                v-model:limit="cardLimit"
                :columns="cardColumns"
                :rows="pagedCards"
                :total="cardTotal"
                empty-icon="mdi-ticket-outline"
                empty-title="No cards generated yet"
                empty-description="Use the Generate button in the header to issue gift cards or eWallets."
                @row-click="openCardDetail"
              >
                <template #cell:code="{ item }">
                  <code class="text-body-2 font-weight-medium">{{ item.code }}</code>
                </template>
                <template #cell:partnerName="{ item }">
                  <span>{{ item.partnerName || 'Bearer / Anonymous' }}</span>
                </template>
                <template #cell:points="{ item }">
                  <span class="font-weight-medium">{{ formatIdr(item.points) }}</span>
                </template>
                <template #cell:expirationDate="{ item }">
                  <span>{{ formatDate(item.expirationDate) }}</span>
                </template>
                <template #cell:isActive="{ item }">
                  <ErpStatusChip :status="item.isActive ? 'ACTIVE' : 'ARCHIVED'" />
                </template>
              </DataTable>
            </div>
          </section>
        </div>
      </RecordFormBody>

      <RecordFormDialogs
        v-model:discard-open="recordForm.discardOpen.value"
        v-model:delete-open="recordForm.deleteOpen.value"
        v-model:notice="recordForm.notice.value"
        :deleting="recordForm.deleting.value"
        :delete-message="`Delete program &quot;${savedName}&quot;?`"
        @confirm-discard="recordForm.confirmDiscard"
        @confirm-delete="recordForm.erase(() => salesApiService.deleteGiftCardProgram(id!))"
      />

      <v-dialog v-model="generateDialog" max-width="560">
        <v-card>
          <v-card-title class="d-flex align-center justify-space-between pa-4 border-b">
            <span class="text-subtitle-1 font-weight-bold">
              {{ form.programType === 'EWALLET' ? 'Generate eWallet' : 'Generate Gift Cards' }}
            </span>
            <v-btn icon="mdi-close" size="small" variant="text" aria-label="Close dialog" @click="generateDialog = false" />
          </v-card-title>
          <v-card-text class="pa-5">
            <v-alert v-if="generateError" type="error" variant="tonal" density="compact" class="mb-3">{{ generateError }}</v-alert>
            <div class="d-flex flex-column ga-3">
              <div class="inline-radio-row">
                <span class="inline-radio-label">For</span>
                <v-radio-group v-model="generateForm.mode" inline density="compact" hide-details class="inline-radio-group">
                  <v-radio label="Anonymous Customers" value="ANONYMOUS" color="primary" class="mr-3" />
                  <v-radio label="Selected Customers" value="SELECTED" color="primary" />
                </v-radio-group>
              </div>
              <NumberField
                v-if="generateForm.mode === 'ANONYMOUS'"
                v-model="generateForm.quantity"
                label="Quantity to generate"
                :min="1"
                :max="500"
                hide-details="auto"
              />
              <v-autocomplete
                v-else
                v-model="generateForm.partnerIds"
                :items="customers"
                item-title="name"
                item-value="id"
                label="Customers"
                multiple
                chips
                closable-chips
                variant="outlined"
                density="comfortable"
                hide-details="auto"
              />
              <MoneyField v-model="generateForm.points" label="Value / Balance" hide-details="auto" />
              <AppDatePicker v-model="generateForm.expirationDate" label="Valid Until (optional)" hide-details="auto" />
              <v-text-field
                v-model="generateForm.description"
                label="History note"
                variant="outlined"
                density="comfortable"
                hide-details="auto"
              />
            </div>
          </v-card-text>
          <v-card-actions class="px-5 py-3 border-t d-flex ga-2 justify-end">
            <v-btn color="secondary" variant="tonal" class="text-none" @click="generateDialog = false">Cancel</v-btn>
            <v-btn color="primary" variant="flat" class="text-none" :loading="generateBusy" @click="submitGenerateCards">
              Generate
            </v-btn>
          </v-card-actions>
        </v-card>
      </v-dialog>

      <v-dialog v-model="cardDialog" max-width="640">
        <v-card v-if="selectedCard">
          <v-card-title class="d-flex align-center justify-space-between pa-4 border-b">
            <span>{{ selectedCard.code }}</span>
            <ErpStatusChip :status="formatIdr(selectedCard.points)" />
          </v-card-title>
          <v-card-text class="pa-5">
            <v-alert v-if="adjustError" type="error" variant="tonal" density="compact" class="mb-3">{{ adjustError }}</v-alert>
            <div class="text-body-2 text-medium-emphasis mb-3">
              Customer: <strong>{{ selectedCard.partnerName || 'Anonymous' }}</strong> · Expires: {{ formatDate(selectedCard.expirationDate) }}
            </div>
            <v-row v-if="canManage" dense class="mb-3">
              <v-col cols="12" sm="4">
                <v-text-field
                  v-model.number="adjustDelta"
                  type="number"
                  label="Adjust (+/- IDR)"
                  variant="outlined"
                  density="compact"
                  hide-details="auto"
                />
              </v-col>
              <v-col cols="12" sm="5">
                <v-text-field
                  v-model="adjustDesc"
                  label="Reason / description"
                  variant="outlined"
                  density="compact"
                  hide-details="auto"
                />
              </v-col>
              <v-col cols="12" sm="3" class="d-flex align-center">
                <v-btn color="primary" variant="flat" class="text-none" block :loading="adjustBusy" @click="submitCardAdjust">
                  Apply
                </v-btn>
              </v-col>
            </v-row>
            <v-table density="compact">
              <thead>
                <tr>
                  <th>Date</th>
                  <th>Description</th>
                  <th class="text-right">Issued</th>
                  <th class="text-right">Used</th>
                </tr>
              </thead>
              <tbody>
                <tr v-for="h in selectedCard.histories ?? []" :key="h.id">
                  <td>{{ h.createdAt.slice(0, 10) }}</td>
                  <td>{{ h.description }}</td>
                  <td class="text-right text-success">{{ formatIdr(h.issued) }}</td>
                  <td class="text-right text-error">{{ formatIdr(h.used) }}</td>
                </tr>
              </tbody>
            </v-table>
          </v-card-text>
          <v-card-actions class="px-5 py-3 border-t d-flex justify-end">
            <v-btn color="secondary" variant="tonal" class="text-none" @click="cardDialog = false">Close</v-btn>
          </v-card-actions>
        </v-card>
      </v-dialog>
    </template>
  </div>
</template>

<style scoped>
.config-grid {
  align-items: start;
  row-gap: 6px;
}

.inline-radio-row {
  display: flex;
  align-items: center;
  flex-wrap: nowrap;
  gap: 12px;
}

.inline-radio-label {
  font-size: 13px;
  font-weight: 500;
  color: var(--erp-text-secondary);
  white-space: nowrap;
  flex-shrink: 0;
}

.inline-radio-group {
  flex: 1 1 auto;
  min-width: 0;
}

.inline-radio-group :deep(.v-selection-control-group--inline) {
  flex-wrap: nowrap;
  gap: 6px;
}

.odoo-tabs {
  border-bottom: 1px solid var(--erp-border);
}

.odoo-tabs :deep(.v-tab) {
  text-transform: none;
  font-weight: 500;
  letter-spacing: 0;
}

.odoo-tabs :deep(.v-tab--selected) {
  font-weight: 600;
  border-bottom: 2px solid rgb(var(--v-theme-primary));
}
</style>
