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
    await productsStore.fetchProducts({ isActive: true, limit: 200 });
    const [tpls, custRes] = await Promise.all([
      salesApiService.getMailTemplates(),
      contactsApiService.getContacts({ isCustomer: true, limit: 200 }),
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
  generateBusy.value = true;
  try {
    await salesApiService.generateGiftCards(id.value, {
      mode: generateForm.value.mode,
      quantity: generateForm.value.quantity ?? 1,
      partnerIds: generateForm.value.partnerIds,
      points: generateForm.value.points ?? 0,
      expirationDate: generateForm.value.expirationDate || null,
      description: generateForm.value.description.trim() || null,
    });
    const refreshed = await salesApiService.getGiftCardProgram(id.value);
    applyProgram(refreshed);
    generateDialog.value = false;
  } finally {
    generateBusy.value = false;
  }
}

async function openCardDetail(card: LoyaltyCardDto) {
  selectedCard.value = await salesApiService.getLoyaltyCard(card.id);
  adjustDelta.value = 0;
  adjustDesc.value = '';
  cardDialog.value = true;
}

async function submitCardAdjust() {
  if (!selectedCard.value || !adjustDelta.value) return;
  adjustBusy.value = true;
  try {
    selectedCard.value = await salesApiService.adjustLoyaltyCard(selectedCard.value.id, {
      delta: adjustDelta.value,
      description: adjustDesc.value.trim() || (adjustDelta.value > 0 ? 'Manual top-up' : 'Manual adjustment'),
    });
    adjustDelta.value = 0;
    adjustDesc.value = '';
    if (id.value) {
      const refreshed = await salesApiService.getGiftCardProgram(id.value);
      applyProgram(refreshed);
    }
  } finally {
    adjustBusy.value = false;
  }
}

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
        <v-card variant="outlined">
          <div class="pa-4 pa-md-6">
            <h2 class="wp-section-title">Program configuration</h2>
            <v-row>
              <v-col cols="12" md="6">
                <v-row>
                  <v-col cols="12">
                    <v-text-field
                      v-model="form.name"
                      label="Program Name *"
                      placeholder="e.g. Gift Cards IDR 250k, Nusa eWallet"
                      variant="outlined"
                      density="compact"
                      :error-messages="showErrors && errors.name ? [errors.name] : []"
                    />
                  </v-col>
                  <v-col cols="12">
                    <v-radio-group v-model="form.programType" inline label="Program Type" density="compact">
                      <v-radio v-for="opt in programTypeOptions" :key="opt.value" :label="opt.title" :value="opt.value" />
                    </v-radio-group>
                  </v-col>
                  <v-col cols="12">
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
                      density="compact"
                      hint="Products on sales orders that issue or top up this program"
                      persistent-hint
                    />
                  </v-col>
                </v-row>
              </v-col>

              <v-col cols="12" md="6">
                <v-row>
                  <v-col cols="12" sm="6">
                    <v-text-field
                      v-model="form.portalPointName"
                      label="Currency / Point Label"
                      placeholder="Rp"
                      variant="outlined"
                      density="compact"
                    />
                  </v-col>
                  <v-col cols="12" sm="6">
                    <v-text-field
                      :model-value="companyName"
                      label="Company"
                      variant="outlined"
                      density="compact"
                      readonly
                    />
                  </v-col>
                  <v-col cols="12">
                    <v-autocomplete
                      v-model="form.mailTemplateId"
                      :items="mailTemplates"
                      item-title="name"
                      item-value="id"
                      label="Email Template"
                      clearable
                      variant="outlined"
                      density="compact"
                      placeholder="Default notification template"
                    />
                  </v-col>
                  <v-col cols="12" sm="6">
                    <AppDatePicker v-model="form.startDate" label="Start Date" />
                  </v-col>
                  <v-col cols="12" sm="6">
                    <AppDatePicker v-model="form.endDate" label="End Date" />
                  </v-col>
                  <v-col cols="12">
                    <v-switch v-model="form.isActive" label="Active" color="primary" density="compact" hide-details />
                  </v-col>
                </v-row>
              </v-col>
            </v-row>
          </div>

          <v-divider />

          <v-tabs v-model="activeTab" color="primary" density="compact" class="px-4 pt-2">
            <v-tab value="cards" class="text-none">
              {{ form.programType === 'EWALLET' ? `eWallets (${cards.length})` : `Gift Cards (${cards.length})` }}
            </v-tab>
          </v-tabs>
          <v-divider />

          <div class="pa-4 pa-md-6">
            <div v-if="!isEdit" class="text-body-2 text-medium-emphasis">
              Save this program first, then click <strong>{{ form.programType === 'EWALLET' ? 'Generate eWallet' : 'Generate Gift Cards' }}</strong> to issue codes and balances.
            </div>
            <DataTable
              v-else
              :columns="cardColumns"
              :rows="cards"
              :total="cards.length"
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
        </v-card>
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

      <v-dialog v-model="generateDialog" max-width="540">
        <v-card>
          <v-card-title>{{ form.programType === 'EWALLET' ? 'Generate eWallet' : 'Generate Gift Cards' }}</v-card-title>
          <v-card-text class="pt-3">
            <v-radio-group v-model="generateForm.mode" inline label="For" density="compact">
              <v-radio label="Anonymous Customers" value="ANONYMOUS" />
              <v-radio label="Selected Customers" value="SELECTED" />
            </v-radio-group>
            <NumberField
              v-if="generateForm.mode === 'ANONYMOUS'"
              v-model="generateForm.quantity"
              label="Quantity to generate"
              :min="1"
              :max="500"
              class="mb-3"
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
              density="compact"
              class="mb-3"
            />
            <MoneyField v-model="generateForm.points" label="Value / Balance" class="mb-3" />
            <AppDatePicker v-model="generateForm.expirationDate" label="Valid Until (optional)" class="mb-3" />
            <v-text-field
              v-model="generateForm.description"
              label="History note"
              variant="outlined"
              density="compact"
            />
          </v-card-text>
          <v-card-actions>
            <v-spacer />
            <v-btn variant="text" class="text-none" @click="generateDialog = false">Cancel</v-btn>
            <v-btn color="primary" variant="flat" class="text-none" :loading="generateBusy" @click="submitGenerateCards">
              Generate
            </v-btn>
          </v-card-actions>
        </v-card>
      </v-dialog>

      <v-dialog v-model="cardDialog" max-width="640">
        <v-card v-if="selectedCard">
          <v-card-title class="d-flex align-center justify-space-between">
            <span>{{ selectedCard.code }}</span>
            <ErpStatusChip :status="formatIdr(selectedCard.points)" />
          </v-card-title>
          <v-card-text>
            <div class="text-body-2 text-medium-emphasis mb-3">
              Customer: <strong>{{ selectedCard.partnerName || 'Anonymous' }}</strong> · Expires: {{ formatDate(selectedCard.expirationDate) }}
            </div>
            <v-row v-if="canManage" class="mb-3">
              <v-col cols="12" sm="4">
                <v-text-field
                  v-model.number="adjustDelta"
                  type="number"
                  label="Adjust (+/- IDR)"
                  variant="outlined"
                  density="compact"
                />
              </v-col>
              <v-col cols="12" sm="5">
                <v-text-field
                  v-model="adjustDesc"
                  label="Reason / description"
                  variant="outlined"
                  density="compact"
                />
              </v-col>
              <v-col cols="12" sm="3" class="d-flex align-start">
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
          <v-card-actions>
            <v-spacer />
            <v-btn variant="text" class="text-none" @click="cardDialog = false">Close</v-btn>
          </v-card-actions>
        </v-card>
      </v-dialog>
    </template>
  </div>
</template>
