<script setup lang="ts">
import { computed, onMounted, ref } from 'vue';
import { useRoute } from 'vue-router';
import type {
  CreateQuotationTemplateInput,
  FinancialJournalDto,
  MailTemplateDto,
  ProductListItemDto,
  QuotationTemplateLineDto,
  SalesOrderLineType,
  SubscriptionPlanDto,
} from '@nusa-erp/core-manifest';
import { salesApiService } from '@/features/sales/api/sales.service';
import { invoicingApi } from '@/features/invoicing/api/invoicing.service';
import { useProductsStore } from '@/stores/products';
import { useAuthStore } from '@/stores/auth';
import { useModuleRegistryStore } from '@/stores/moduleRegistry';
import { useRecordForm } from '@/composables/useRecordForm';
import { useRecordTitle } from '@/composables/useRecordTitle';
import RecordHeader from '@/components/common/RecordHeader.vue';
import RecordFormDialogs from '@/components/common/RecordFormDialogs.vue';
import RecordFormBody from '@/components/common/RecordFormBody.vue';
import ProductSelect from '@/components/common/ProductSelect.vue';
import NumberField from '@/components/common/NumberField.vue';
import { AMOUNT_MAX, QUANTITY_DECIMALS, QUANTITY_MAX } from '@/components/common/number-limits';
import LoadingState from '@/components/common/LoadingState.vue';
import EmptyState from '@/components/common/EmptyState.vue';

const LIST_PATH = '/sales/quotation-templates';
const MAX_VALIDITY_DAYS = 3650;
const lineTypeOptions = [
  { title: 'Product', value: 'PRODUCT' },
  { title: 'Section', value: 'SECTION' },
  { title: 'Note', value: 'NOTE' },
];

interface TemplateLineRow {
  key: number;
  lineType: SalesOrderLineType;
  productId: string | null;
  productLabel: string | null;
  name: string;
  quantity: number | null;
  uomId: string | null;
  unitPrice: number | null;
  discountPercent: number | null;
  isOptional: boolean;
}

const route = useRoute();
const auth = useAuthStore();
const moduleRegistry = useModuleRegistryStore();
const productsStore = useProductsStore();
const id = computed(() => (route.params.id && route.params.id !== 'new' ? String(route.params.id) : undefined));
const isEdit = computed(() => Boolean(id.value));
const canManage = computed(() => auth.hasPermission('sales.manage'));

let nextKey = 1;
const blankLine = (lineType: SalesOrderLineType, isOptional = false): TemplateLineRow => ({
  key: nextKey++,
  lineType,
  productId: null,
  productLabel: null,
  name: '',
  quantity: lineType === 'PRODUCT' ? 1 : null,
  uomId: null,
  unitPrice: lineType === 'PRODUCT' ? 0 : null,
  discountPercent: 0,
  isOptional,
});

const form = ref({
  name: '',
  validityDays: 30 as number | null,
  subscriptionPlanId: null as string | null,
  journalId: null as string | null,
  quoteCalculator: '' as string,
  mailTemplateId: null as string | null,
  requireSignature: false,
  requirePayment: false,
  prepaymentPercent: 100 as number | null,
  confirmationEmailSubject: '',
  confirmationEmailBody: '',
  isActive: true,
  notes: '',
  termsAndConditions: '',
  lines: [] as TemplateLineRow[],
});
const activeTab = ref<'lines' | 'optional' | 'terms'>('lines');
const savedName = ref('');
const companyName = ref(auth.activeCompany?.name ?? 'Active company');
const subscriptionPlans = ref<SubscriptionPlanDto[]>([]);
const salesJournals = ref<FinancialJournalDto[]>([]);
const mailTemplates = ref<MailTemplateDto[]>([]);
const quoteCalculatorPresets = [
  'Shipping & Assembly costs',
  'Margin & Commission calculator',
  'Tiered Volume Pricing',
];
const mailDialogOpen = ref(false);
const mailDialogSaving = ref(false);
const mailDialogError = ref<string | null>(null);
const newMailDraft = ref({ name: '', subject: '', body: '' });
const loading = ref(true);
const loadError = ref<string | null>(null);
const showErrors = ref(false);
const uomOptions = computed(() => productsStore.uoms.map((u) => ({ id: u.id, displayName: `${u.name} (${u.symbol})` })));

const fieldErrors = computed(() => {
  const name = form.value.name.trim();
  const days = form.value.validityDays;
  const prepay = form.value.prepaymentPercent;
  return {
    name: !name ? 'Enter the template name' : name.length > 150 ? 'The name can have at most 150 characters' : '',
    validityDays:
      days !== null && Number.isInteger(days) && days >= 1 && days <= MAX_VALIDITY_DAYS
        ? ''
        : `Enter a whole number of days from 1 to ${MAX_VALIDITY_DAYS}`,
    prepaymentPercent:
      form.value.requirePayment && (prepay === null || prepay <= 0 || prepay > 100)
        ? 'Enter a prepayment percentage between 1 and 100'
        : '',
  };
});

function lineError(l: TemplateLineRow): string {
  if (l.lineType === 'PRODUCT') {
    if (!l.productId) return 'Choose a product or remove the empty line';
    if (l.quantity === null || l.quantity <= 0) return 'Enter a quantity above 0';
    if (l.unitPrice !== null && l.unitPrice < 0) return 'The unit price cannot be negative';
    if (l.discountPercent === null || l.discountPercent < 0 || l.discountPercent > 100) {
      return 'The discount must be between 0 and 100';
    }
    return '';
  }
  return l.name.trim() ? '' : `Enter the ${l.lineType === 'SECTION' ? 'section title' : 'note'} or remove the empty line`;
}

const linesProblem = computed(() =>
  form.value.lines.map((l, i) => ({ i, isOptional: l.isOptional, message: lineError(l) })).find((x) => x.message),
);

const standardLines = computed(() =>
  form.value.lines.map((line, idx) => ({ line, idx })).filter((x) => !x.line.isOptional),
);

const optionalLines = computed(() =>
  form.value.lines.map((line, idx) => ({ line, idx })).filter((x) => x.line.isOptional),
);

const recordForm = useRecordForm(form, {
  listPath: LIST_PATH,
  recordPath: (rid) => `${LIST_PATH}/${rid}`,
  canManage,
  isEdit,
  save,
});

useRecordTitle(() => savedName.value, true);

function addLine(type: SalesOrderLineType, isOptional = false) {
  form.value.lines.push(blankLine(type, isOptional));
}

function removeLine(index: number) {
  form.value.lines.splice(index, 1);
}

function moveLineWithinBucket(index: number, direction: -1 | 1, isOptional: boolean) {
  const bucket = form.value.lines
    .map((l, i) => ({ l, i }))
    .filter((x) => x.l.isOptional === isOptional)
    .map((x) => x.i);
  const pos = bucket.indexOf(index);
  if (pos === -1) return;
  const swapPos = pos + direction;
  if (swapPos < 0 || swapPos >= bucket.length) return;
  const targetIdx = bucket[swapPos]!;
  const next = [...form.value.lines];
  const tmp = next[index]!;
  next[index] = next[targetIdx]!;
  next[targetIdx] = tmp;
  form.value.lines = next;
}

function pickProduct(line: TemplateLineRow, productId: string | null) {
  line.productId = productId;
  line.productLabel = null;
}

function applyProduct(line: TemplateLineRow, product: ProductListItemDto | null) {
  if (!product) return;
  if (!line.name.trim()) line.name = product.name;
  line.unitPrice = product.salePrice ? Number(product.salePrice) : 0;
  line.uomId = product.baseUomId || line.uomId;
}

const selectedMailTemplate = computed(() =>
  mailTemplates.value.find((m) => m.id === form.value.mailTemplateId) ?? null,
);

function openCreateMailTemplate() {
  mailDialogError.value = null;
  newMailDraft.value = {
    name: form.value.name.trim() ? `${form.value.name.trim()} — Confirmation` : '',
    subject: form.value.confirmationEmailSubject.trim() || 'Your Order {{ object.name }} has been confirmed',
    body: form.value.confirmationEmailBody.trim() || 'Dear Customer,\n\nThank you for confirming your order. Our team is preparing your items.\n\nBest regards,',
  };
  mailDialogOpen.value = true;
}

async function submitNewMailTemplate() {
  mailDialogError.value = null;
  if (!newMailDraft.value.name.trim() || !newMailDraft.value.subject.trim() || !newMailDraft.value.body.trim()) {
    mailDialogError.value = 'Enter template name, subject and email body';
    return;
  }
  mailDialogSaving.value = true;
  try {
    const created = await salesApiService.createMailTemplate({
      name: newMailDraft.value.name.trim(),
      model: 'sales.order',
      subject: newMailDraft.value.subject.trim(),
      body: newMailDraft.value.body.trim(),
    });
    mailTemplates.value = [...mailTemplates.value, created].sort((a, b) => a.name.localeCompare(b.name));
    form.value.mailTemplateId = created.id;
    form.value.confirmationEmailSubject = created.subject;
    form.value.confirmationEmailBody = created.body;
    mailDialogOpen.value = false;
  } catch (err) {
    mailDialogError.value = err instanceof Error ? err.message : 'Could not create email template';
  } finally {
    mailDialogSaving.value = false;
  }
}

function onSelectMailTemplate(tplId: string | null) {
  form.value.mailTemplateId = tplId;
  const tpl = mailTemplates.value.find((m) => m.id === tplId);
  if (tpl) {
    form.value.confirmationEmailSubject = tpl.subject;
    form.value.confirmationEmailBody = tpl.body;
  }
}

onMounted(async () => {
  try {
    const [, plans, journals, mails] = await Promise.all([
      !productsStore.uoms.length ? productsStore.fetchUoms() : Promise.resolve(),
      salesApiService.getSubscriptionPlans().catch(() => [] as SubscriptionPlanDto[]),
      moduleRegistry.isModuleInstalled('invoicing')
        ? invoicingApi.getJournals().catch(() => [] as FinancialJournalDto[])
        : Promise.resolve([] as FinancialJournalDto[]),
      salesApiService.getMailTemplates('sales.order').catch(() => [] as MailTemplateDto[]),
    ]);
    subscriptionPlans.value = plans.filter((p) => p.isActive);
    salesJournals.value = journals.filter((j) => j.type === 'SALES' && j.isActive);
    mailTemplates.value = mails;

    if (id.value) {
      const data = await salesApiService.getQuotationTemplateById(id.value);
      const lines: QuotationTemplateLineDto[] = data.lines ?? [];
      savedName.value = data.name;
      companyName.value = data.companyName || auth.activeCompany?.name || 'Active company';
      form.value = {
        name: data.name,
        validityDays: data.validityDays,
        subscriptionPlanId: data.subscriptionPlanId ?? null,
        journalId: data.journalId ?? null,
        quoteCalculator: data.quoteCalculator ?? '',
        mailTemplateId: data.mailTemplateId ?? null,
        requireSignature: Boolean(data.requireSignature),
        requirePayment: Boolean(data.requirePayment),
        prepaymentPercent: data.prepaymentPercent !== null && data.prepaymentPercent !== undefined ? Number(data.prepaymentPercent) : 100,
        confirmationEmailSubject: data.confirmationEmailSubject ?? '',
        confirmationEmailBody: data.confirmationEmailBody ?? '',
        isActive: data.isActive,
        notes: data.notes ?? '',
        termsAndConditions: data.termsAndConditions ?? '',
        lines: lines.map((l) => ({
          key: nextKey++,
          lineType: l.lineType || 'PRODUCT',
          productId: l.productId,
          productLabel: l.productId
            ? l.productSku
              ? `[${l.productSku}] ${l.productName ?? l.name}`
              : (l.productName ?? l.name)
            : null,
          name: l.name,
          quantity: l.lineType === 'PRODUCT' ? Number(l.quantity) : null,
          uomId: l.uomId,
          unitPrice: l.unitPrice === null ? null : Number(l.unitPrice),
          discountPercent: Number(l.discountPercent) || 0,
          isOptional: Boolean(l.isOptional),
        })),
      };
      recordForm.markClean();
    }
  } catch (err) {
    loadError.value = err instanceof Error ? err.message : 'The quotation template could not be loaded';
  } finally {
    loading.value = false;
  }
});

async function save() {
  showErrors.value = true;
  if (Object.values(fieldErrors.value).some(Boolean)) return;
  if (linesProblem.value) {
    activeTab.value = linesProblem.value.isOptional ? 'optional' : 'lines';
    return;
  }
  const f = form.value;
  const ordered = [...f.lines.filter((l) => !l.isOptional), ...f.lines.filter((l) => l.isOptional)];
  const payload: CreateQuotationTemplateInput = {
    name: f.name.trim(),
    validityDays: f.validityDays!,
    subscriptionPlanId: f.subscriptionPlanId || null,
    journalId: f.journalId || null,
    quoteCalculator: f.quoteCalculator?.trim() || null,
    mailTemplateId: f.mailTemplateId || null,
    requireSignature: f.requireSignature,
    requirePayment: f.requirePayment,
    prepaymentPercent: f.requirePayment ? Number(f.prepaymentPercent ?? 100) : 100,
    confirmationEmailSubject: f.confirmationEmailSubject.trim() || null,
    confirmationEmailBody: f.confirmationEmailBody.trim() || null,
    notes: f.notes.trim() || null,
    termsAndConditions: f.termsAndConditions.trim() || null,
    isActive: f.isActive,
    lines: ordered.map((l, i) => ({
      sequence: (i + 1) * 10,
      lineType: l.lineType,
      productId: l.lineType === 'PRODUCT' ? l.productId : null,
      name: l.name.trim(),
      quantity: l.lineType === 'PRODUCT' ? l.quantity! : 0,
      uomId: l.lineType === 'PRODUCT' ? l.uomId : null,
      unitPrice: l.lineType === 'PRODUCT' ? l.unitPrice : null,
      discountPercent: l.lineType === 'PRODUCT' ? l.discountPercent! : 0,
      isOptional: l.lineType === 'PRODUCT' && l.isOptional,
    })),
  };
  await recordForm.commit(async () => {
    const saved = isEdit.value
      ? await salesApiService.updateQuotationTemplate(id.value!, payload)
      : await salesApiService.createQuotationTemplate(payload);
    savedName.value = saved.name;
    return { id: saved.id, title: saved.name };
  });
}
</script>

<template>
  <div class="wp-page pa-4 pa-md-6">
    <LoadingState v-if="loading" :rows="4" :columns="3" />
    <EmptyState v-else-if="loadError" icon="mdi-alert-circle-outline" title="The quotation template could not be loaded" :description="loadError" />

    <template v-else>
      <RecordHeader
        :title="isEdit ? savedName : 'New quotation template'"
        :subtitle="isEdit ? undefined : 'Preset lines, optional products, recurring plan, confirmation rules and terms.'"
        :status="!form.isActive ? { label: 'Archived', color: 'var(--erp-text-secondary)', bg: 'var(--erp-surface-raised)' } : null"
        :actions="recordForm.actions.value"
      />

      <v-alert v-if="recordForm.error.value" type="error" variant="tonal" density="compact" class="mb-4" closable @click:close="recordForm.error.value = null">
        {{ recordForm.error.value }}
      </v-alert>

      <RecordFormBody :readonly="recordForm.readonly.value" @submit="save">
        <v-card variant="outlined">
          <div class="pa-4 pa-md-6">
            <h2 class="wp-section-title">Template details</h2>
            <v-row>
              <v-col cols="12" md="6">
                <v-row>
                  <v-col cols="12">
                    <v-text-field
                      v-model="form.name"
                      label="Template name *"
                      placeholder="e.g. Standard service package"
                      variant="outlined"
                      density="comfortable"
                      maxlength="150"
                      hide-details="auto"
                      :error-messages="showErrors ? fieldErrors.name : ''"
                    />
                  </v-col>
                  <v-col cols="12">
                    <NumberField
                      v-model="form.validityDays"
                      label="Quotation validity *"
                      suffix="days"
                      integer
                      nullable
                      :min="1"
                      :max="MAX_VALIDITY_DAYS"
                      variant="outlined"
                      density="comfortable"
                      :hint="recordForm.readonly.value ? undefined : 'Days before a quotation made from this template expires'"
                      hide-details="auto"
                      :error-messages="showErrors ? fieldErrors.validityDays : ''"
                    />
                  </v-col>
                  <v-col cols="12">
                    <div class="d-flex align-start ga-2">
                      <v-autocomplete
                        :model-value="form.mailTemplateId"
                        :items="mailTemplates"
                        item-title="name"
                        item-value="id"
                        label="Confirmation Mail"
                        placeholder="Select an email template..."
                        clearable
                        variant="outlined"
                        density="comfortable"
                        hide-details="auto"
                        class="flex-grow-1"
                        @update:model-value="onSelectMailTemplate"
                      />
                      <v-btn
                        v-if="!recordForm.readonly.value"
                        variant="outlined"
                        color="primary"
                        size="large"
                        class="text-none mt-1"
                        prepend-icon="mdi-plus"
                        @click="openCreateMailTemplate"
                      >
                        New
                      </v-btn>
                    </div>
                  </v-col>
                  <v-col cols="12">
                    <v-text-field
                      :model-value="companyName"
                      label="Company"
                      variant="outlined"
                      density="comfortable"
                      readonly
                      hide-details
                    />
                  </v-col>
                  <v-col v-if="salesJournals.length > 0 || form.journalId" cols="12">
                    <v-autocomplete
                      v-model="form.journalId"
                      :items="salesJournals"
                      item-title="name"
                      item-value="id"
                      label="Invoicing journal"
                      placeholder="Default sales journal"
                      variant="outlined"
                      density="comfortable"
                      clearable
                      hide-details="auto"
                    />
                  </v-col>
                </v-row>
              </v-col>

              <v-col cols="12" md="6">
                <v-row>
                  <v-col cols="12">
                    <v-autocomplete
                      v-model="form.subscriptionPlanId"
                      :items="subscriptionPlans"
                      item-title="name"
                      item-value="id"
                      label="Recurring plan"
                      placeholder="None (one-time order)"
                      variant="outlined"
                      density="comfortable"
                      clearable
                      :hint="recordForm.readonly.value ? undefined : 'Quotations using this template default to this recurring billing plan'"
                      hide-details="auto"
                    />
                  </v-col>
                  <v-col cols="12">
                    <v-combobox
                      v-model="form.quoteCalculator"
                      :items="quoteCalculatorPresets"
                      label="Quote calculator"
                      placeholder="e.g. Shipping & Assembly costs"
                      clearable
                      variant="outlined"
                      density="comfortable"
                      hide-details="auto"
                    />
                  </v-col>
                  <v-col cols="12" class="py-1">
                    <v-checkbox
                      v-model="form.requireSignature"
                      label="Online signature"
                      color="primary"
                      density="compact"
                      hide-details
                    />
                  </v-col>
                  <v-col cols="12" class="py-1">
                    <div class="d-flex align-center flex-wrap ga-3">
                      <v-checkbox
                        v-model="form.requirePayment"
                        label="Online payment"
                        color="primary"
                        density="compact"
                        hide-details
                      />
                      <template v-if="form.requirePayment">
                        <span class="text-body-2 text-medium-emphasis">of</span>
                        <div style="width: 120px">
                          <NumberField
                            v-model="form.prepaymentPercent"
                            nullable
                            :min="1"
                            :max="100"
                            suffix="%"
                            variant="outlined"
                            density="compact"
                            :error-messages="showErrors ? fieldErrors.prepaymentPercent : ''"
                            hide-details="auto"
                          />
                        </div>
                      </template>
                    </div>
                  </v-col>
                  <v-col cols="12" class="py-1">
                    <v-switch
                      v-model="form.isActive"
                      label="Active (available when creating a quotation)"
                      color="primary"
                      density="comfortable"
                      hide-details
                    />
                  </v-col>
                </v-row>
              </v-col>
            </v-row>
          </div>

          <v-divider />

          <v-tabs v-model="activeTab" density="comfortable" color="primary" class="px-4">
            <v-tab value="lines">Lines ({{ standardLines.length }})</v-tab>
            <v-tab value="optional">Optional Products ({{ optionalLines.length }})</v-tab>
            <v-tab value="terms">Terms &amp; Conditions</v-tab>
          </v-tabs>
          <v-divider />

          <v-window v-model="activeTab" class="pa-4 pa-md-6">
            <v-window-item value="lines">
              <div class="wp-table-scroll">
                <v-table density="compact" class="wp-table editor">
                  <thead>
                    <tr>
                      <th v-if="!recordForm.readonly.value" style="width: 72px">Order</th>
                      <th style="width: 120px">Type</th>
                      <th style="width: 260px">Product</th>
                      <th>Description</th>
                      <th style="width: 100px">Qty</th>
                      <th style="width: 140px">Unit</th>
                      <th style="width: 130px">Unit price</th>
                      <th style="width: 90px">Disc %</th>
                      <th style="width: 48px"><span class="sr-only">Actions</span></th>
                    </tr>
                  </thead>
                  <tbody>
                    <tr v-for="({ line, idx }, pos) in standardLines" :key="line.key" :class="{ 'is-section': line.lineType === 'SECTION' }">
                      <td v-if="!recordForm.readonly.value">
                        <div class="d-flex align-center">
                          <v-btn icon="mdi-arrow-up" size="x-small" variant="text" aria-label="Move line up" :disabled="pos === 0" @click="moveLineWithinBucket(idx, -1, false)" />
                          <v-btn icon="mdi-arrow-down" size="x-small" variant="text" aria-label="Move line down" :disabled="pos === standardLines.length - 1" @click="moveLineWithinBucket(idx, 1, false)" />
                        </div>
                      </td>
                      <td>
                        <v-autocomplete
                          v-model="line.lineType"
                          :items="lineTypeOptions"
                          variant="outlined"
                          density="compact"
                          hide-details
                          aria-label="Line type"
                        />
                      </td>
                      <template v-if="line.lineType === 'PRODUCT'">
                        <td>
                          <ProductSelect
                            :model-value="line.productId"
                            :label="line.productLabel"
                            usage="sale"
                            placeholder="Product"
                            density="compact"
                            hide-details="auto"
                            :error-messages="showErrors && !line.productId ? 'Choose a product' : ''"
                            @update:model-value="pickProduct(line, $event)"
                            @update:product="applyProduct(line, $event)"
                          />
                        </td>
                        <td><v-text-field v-model="line.name" variant="outlined" density="compact" hide-details aria-label="Description" /></td>
                        <td><NumberField v-model="line.quantity" nullable :min="0.0001" :max="QUANTITY_MAX" :decimals="QUANTITY_DECIMALS" density="compact" hide-details aria-label="Quantity" /></td>
                        <td>
                          <v-autocomplete v-model="line.uomId" :items="uomOptions" item-title="displayName" item-value="id" variant="outlined" density="compact" hide-details aria-label="Unit of measure" />
                        </td>
                        <td><NumberField v-model="line.unitPrice" nullable :min="0" :max="AMOUNT_MAX" density="compact" hide-details aria-label="Unit price" /></td>
                        <td><NumberField v-model="line.discountPercent" nullable :min="0" :max="100" density="compact" hide-details aria-label="Discount percent" /></td>
                      </template>
                      <template v-else>
                        <td colspan="6">
                          <v-text-field
                            v-model="line.name"
                            :placeholder="line.lineType === 'SECTION' ? 'Section title' : 'Note'"
                            variant="outlined"
                            density="compact"
                            hide-details="auto"
                            :aria-label="line.lineType === 'SECTION' ? 'Section title' : 'Note'"
                            :error-messages="showErrors && !line.name.trim() ? lineError(line) : ''"
                          />
                        </td>
                      </template>
                      <td>
                        <v-btn v-if="!recordForm.readonly.value" icon="mdi-close" size="small" variant="text" aria-label="Remove line" @click="removeLine(idx)" />
                      </td>
                    </tr>
                    <tr v-if="!standardLines.length">
                      <td :colspan="recordForm.readonly.value ? 8 : 9" class="wp-muted">No lines yet. Add a product, section or note below.</td>
                    </tr>
                  </tbody>
                </v-table>
              </div>

              <p v-if="showErrors && linesProblem && !linesProblem.isOptional" class="lines-problem mt-3" role="alert">
                <v-icon icon="mdi-alert-circle-outline" size="16" class="mr-1" />Line {{ linesProblem.i + 1 }}: {{ linesProblem.message }}
              </p>

              <div v-if="!recordForm.readonly.value" class="d-flex flex-wrap ga-2 mt-3">
                <v-btn variant="text" color="primary" size="small" class="text-none" prepend-icon="mdi-plus" @click="addLine('PRODUCT', false)">Add a product</v-btn>
                <v-btn variant="text" color="primary" size="small" class="text-none" prepend-icon="mdi-format-title" @click="addLine('SECTION', false)">Add a section</v-btn>
                <v-btn variant="text" color="primary" size="small" class="text-none" prepend-icon="mdi-note-text-outline" @click="addLine('NOTE', false)">Add a note</v-btn>
              </div>
            </v-window-item>

            <v-window-item value="optional">
              <div class="wp-table-scroll">
                <v-table density="compact" class="wp-table editor">
                  <thead>
                    <tr>
                      <th v-if="!recordForm.readonly.value" style="width: 72px">Order</th>
                      <th style="width: 260px">Product</th>
                      <th>Description</th>
                      <th style="width: 100px">Qty</th>
                      <th style="width: 140px">Unit</th>
                      <th style="width: 130px">Unit price</th>
                      <th style="width: 90px">Disc %</th>
                      <th style="width: 48px"><span class="sr-only">Actions</span></th>
                    </tr>
                  </thead>
                  <tbody>
                    <tr v-for="({ line, idx }, pos) in optionalLines" :key="line.key">
                      <td v-if="!recordForm.readonly.value">
                        <div class="d-flex align-center">
                          <v-btn icon="mdi-arrow-up" size="x-small" variant="text" :disabled="pos === 0" @click="moveLineWithinBucket(idx, -1, true)" />
                          <v-btn icon="mdi-arrow-down" size="x-small" variant="text" :disabled="pos === optionalLines.length - 1" @click="moveLineWithinBucket(idx, 1, true)" />
                        </div>
                      </td>
                      <td>
                        <ProductSelect
                          :model-value="line.productId"
                          :label="line.productLabel"
                          usage="sale"
                          placeholder="Product"
                          density="compact"
                          hide-details="auto"
                          :error-messages="showErrors && !line.productId ? 'Choose a product' : ''"
                          @update:model-value="pickProduct(line, $event)"
                          @update:product="applyProduct(line, $event)"
                        />
                      </td>
                      <td><v-text-field v-model="line.name" variant="outlined" density="compact" hide-details aria-label="Description" /></td>
                      <td><NumberField v-model="line.quantity" nullable :min="0.0001" :max="QUANTITY_MAX" :decimals="QUANTITY_DECIMALS" density="compact" hide-details aria-label="Quantity" /></td>
                      <td>
                        <v-autocomplete v-model="line.uomId" :items="uomOptions" item-title="displayName" item-value="id" variant="outlined" density="compact" hide-details aria-label="Unit of measure" />
                      </td>
                      <td><NumberField v-model="line.unitPrice" nullable :min="0" :max="AMOUNT_MAX" density="compact" hide-details aria-label="Unit price" /></td>
                      <td><NumberField v-model="line.discountPercent" nullable :min="0" :max="100" density="compact" hide-details aria-label="Discount percent" /></td>
                      <td>
                        <v-btn v-if="!recordForm.readonly.value" icon="mdi-close" size="small" variant="text" aria-label="Remove optional line" @click="removeLine(idx)" />
                      </td>
                    </tr>
                    <tr v-if="!optionalLines.length">
                      <td :colspan="recordForm.readonly.value ? 7 : 8" class="wp-muted">No optional upsell products configured.</td>
                    </tr>
                  </tbody>
                </v-table>
              </div>

              <p v-if="showErrors && linesProblem && linesProblem.isOptional" class="lines-problem mt-3" role="alert">
                <v-icon icon="mdi-alert-circle-outline" size="16" class="mr-1" />Line {{ linesProblem.i + 1 }}: {{ linesProblem.message }}
              </p>

              <div v-if="!recordForm.readonly.value" class="mt-3">
                <v-btn variant="text" color="primary" size="small" class="text-none" prepend-icon="mdi-plus" @click="addLine('PRODUCT', true)">
                  Add an optional product
                </v-btn>
              </div>
            </v-window-item>

            <v-window-item value="terms">
              <v-textarea
                v-model="form.notes"
                label="Preset notes"
                placeholder="Notes copied to quotations made from this template"
                rows="3"
                variant="outlined"
                density="comfortable"
                class="mb-3"
              />
              <v-textarea
                v-model="form.termsAndConditions"
                label="Preset terms and conditions"
                placeholder="Warranty, delivery time or payment terms"
                rows="4"
                variant="outlined"
                density="comfortable"
              />
            </v-window-item>
          </v-window>
        </v-card>
      </RecordFormBody>
    </template>

    <v-dialog v-model="mailDialogOpen" max-width="620" persistent>
      <v-card>
        <v-card-title class="d-flex align-center justify-space-between pt-4 px-6">
          <span class="text-h6">Create confirmation email template</span>
          <v-btn icon="mdi-close" variant="text" density="compact" @click="mailDialogOpen = false" />
        </v-card-title>
        <v-card-text class="px-6 py-2">
          <v-alert v-if="mailDialogError" type="error" variant="tonal" density="compact" class="mb-3">
            {{ mailDialogError }}
          </v-alert>
          <v-text-field
            v-model="newMailDraft.name"
            label="Template name *"
            placeholder="e.g. Standard Sales Order Confirmation"
            variant="outlined"
            density="comfortable"
            class="mb-3"
          />
          <v-text-field
            v-model="newMailDraft.subject"
            label="Subject *"
            variant="outlined"
            density="comfortable"
            class="mb-3"
          />
          <v-textarea
            v-model="newMailDraft.body"
            label="Email body *"
            rows="5"
            variant="outlined"
            density="comfortable"
          />
        </v-card-text>
        <v-card-actions class="px-6 pb-4">
          <v-spacer />
          <v-btn variant="text" class="text-none" :disabled="mailDialogSaving" @click="mailDialogOpen = false">Cancel</v-btn>
          <v-btn color="primary" variant="flat" class="text-none" :loading="mailDialogSaving" @click="submitNewMailTemplate">
            Save &amp; Select
          </v-btn>
        </v-card-actions>
      </v-card>
    </v-dialog>

    <RecordFormDialogs
      v-model:discard-open="recordForm.discardOpen.value"
      v-model:delete-open="recordForm.deleteOpen.value"
      v-model:notice="recordForm.notice.value"
      :deleting="recordForm.deleting.value"
      :delete-message="`Delete the quotation template &quot;${savedName}&quot;? This cannot be undone.`"
      @confirm-discard="recordForm.confirmDiscard"
      @confirm-delete="recordForm.erase(() => salesApiService.deleteQuotationTemplate(id!))"
    />
  </div>
</template>

<style scoped>
.editor {
  --wp-min-width: 980px;
  --wp-th-pad: 6px 8px;
  --wp-td-pad: 6px 8px;
}
.is-section > td {
  background-color: var(--erp-surface-raised);
}
.lines-problem {
  display: flex;
  align-items: center;
  margin: 0;
  font-size: 13px;
  color: var(--erp-status-error);
}
.sr-only {
  position: absolute;
  width: 1px;
  height: 1px;
  margin: -1px;
  overflow: hidden;
  clip: rect(0, 0, 0, 0);
}
</style>
