<script setup lang="ts">
import { computed, onMounted, ref, watch } from 'vue';
import { useRoute, useRouter } from 'vue-router';
import {
  COUNTRIES,
  TAX_CATEGORY_CODES,
  computeTaxedLine,
  describeTaxRule,
  type FinancialAccountDto,
  type FiscalPositionDto,
  type TaxCodeDto,
  type TaxExigibility,
  type TaxScope,
  type TaxSupplyScope,
} from '@nusa-erp/core-manifest';
import { useAuthStore } from '@/stores/auth';
import { taxesApi } from '@/features/taxes/taxes.service';
import { invoicingApi } from '@/features/invoicing/api/invoicing.service';
import { formatIdr } from '@/features/invoicing/invoicing.meta';
import { useWorkspaceStore } from '@/stores/workspace';
import { useLeaveGuard } from '@/composables/useLeaveGuard';
import { useTabBack } from '@/composables/useTabNavigation';
import RecordHeader, { type RecordAction } from '@/components/common/RecordHeader.vue';
import ConfirmDialog from '@/components/common/ConfirmDialog.vue';
import LoadingState from '@/components/common/LoadingState.vue';
import RecordFormBody from '@/components/common/RecordFormBody.vue';

const route = useRoute();
const router = useRouter();
const workspace = useWorkspaceStore();
const tabBack = useTabBack();
const auth = useAuthStore();
const canManage = computed(() => auth.hasPermission('invoicing.manage'));

const id = computed(() => route.params.id as string | undefined);
const isEdit = computed(() => Boolean(id.value));

const code = ref('');
const name = ref('');
const scope = ref<TaxScope>('SALE');
const rate = ref<number | null>(12);
const dppNumerator = ref<number | null>(11);
const dppDenominator = ref<number | null>(12);
const priceIncluded = ref(false);
const isActive = ref(true);
const inUse = ref(false);
const supplyScope = ref<TaxSupplyScope | null>(null);
const fiscalPositionIds = ref<string[]>([]);
const originalTaxIds = ref<string[]>([]);
// Tax lines of each document type; '' = the PPN account. Both sides must end up with the same percentages (Odoo)
interface DistributionRow {
  percent: number | null;
  accountId: string;
}
const invoiceLines = ref<DistributionRow[]>([{ percent: 100, accountId: '' }]);
const refundLines = ref<DistributionRow[]>([{ percent: 100, accountId: '' }]);
const invoiceLabel = ref('');
const description = ref('');
const taxGroup = ref('');
const countryCode = ref<string | null>('ID');
const categoryCode = ref<string | null>(null);
const legalNotes = ref('');
const affectBase = ref(false);
const exigibility = ref<TaxExigibility>('ON_INVOICE');
const cashBasisAccountId = ref<string | null>(null);
const positions = ref<FiscalPositionDto[]>([]);
const allTaxes = ref<TaxCodeDto[]>([]);
const editing = ref(false);

const tab = ref('definition');
const accounts = ref<FinancialAccountDto[]>([]);
const vatAccount = computed(() => accounts.value.find((a) => a.role === (scope.value === 'SALE' ? 'VAT_OUTPUT' : 'VAT_INPUT')));
const postableAccounts = computed(() => accounts.value.filter((a) => a.isActive && a.role !== 'RECEIVABLE' && a.role !== 'PAYABLE' && a.id !== vatAccount.value?.id));
const transitionItems = computed(() => postableAccounts.value.map((a) => ({ value: a.id, title: `${a.code} ${a.name}` })));
const countryItems = COUNTRIES.map((c) => ({ value: c.code, title: c.name }));
const categoryItems = TAX_CATEGORY_CODES.map((c) => ({ value: c.code, title: `${c.code} · ${c.name}` }));
const accountItems = computed(() => [
  { value: '', title: vatAccount.value ? `${vatAccount.value.code} ${vatAccount.value.name} (default)` : 'PPN account (default)' },
  ...postableAccounts.value.map((a) => ({ value: a.id, title: `${a.code} ${a.name}` })),
]);
const positionItems = computed(() => positions.value.map((p) => ({ value: p.id, title: p.name })));
const taxItems = computed(() => allTaxes.value.filter((t) => t.scope === scope.value && t.id !== id.value).map((t) => ({ value: t.id, title: `${t.code} · ${t.name}` })));
const priceIncludeItems = [
  { value: false, title: 'Tax excluded' },
  { value: true, title: 'Tax included' },
];
const supplyItems = [
  { value: 'GOODS', title: 'Goods' },
  { value: 'SERVICE', title: 'Services' },
];
const percentTotal = (rows: DistributionRow[]) => rows.reduce((acc, l) => acc + Math.round((l.percent ?? 0) * 100), 0) / 100;

const loading = ref(false);
const saving = ref(false);
const error = ref<string | null>(null);
const errors = ref<Record<string, string>>({});
const isDirty = ref(false);
const discardOpen = ref(false);
const leaveGuard = useLeaveGuard(isDirty, discardOpen);
watch([code, name, scope, rate, dppNumerator, dppDenominator, priceIncluded, isActive, supplyScope, fiscalPositionIds, originalTaxIds, invoiceLines, refundLines, invoiceLabel, description, taxGroup, countryCode, categoryCode, legalNotes, affectBase, exigibility, cashBasisAccountId], () => (isDirty.value = true), { deep: true });

const scopeItems = [
  { value: 'SALE', title: 'Sales' },
  { value: 'PURCHASE', title: 'Purchases' },
];

const rule = computed(() => ({ rate: rate.value ?? 0, dppNumerator: dppNumerator.value || 1, dppDenominator: dppDenominator.value || 1, priceIncluded: priceIncluded.value }));
/** Worked example with the same calculation the documents use. */
const example = computed(() => {
  try {
    return computeTaxedLine({ quantity: 1, unitPrice: 1_000_000, tax: rule.value });
  } catch {
    return null;
  }
});

async function load() {
  loading.value = true;
  try {
    allTaxes.value = await taxesApi.list({ includeInactive: true });
    if (!isEdit.value) return;
    const found = allTaxes.value.find((c) => c.id === id.value);
    if (!found) throw new Error('Tax code not found');
    code.value = found.code;
    name.value = found.name;
    scope.value = found.scope;
    rate.value = Number(found.rate);
    dppNumerator.value = found.dppNumerator;
    dppDenominator.value = found.dppDenominator;
    priceIncluded.value = found.priceIncluded;
    isActive.value = found.isActive;
    inUse.value = found.inUse;
    supplyScope.value = found.supplyScope;
    fiscalPositionIds.value = [...found.fiscalPositionIds];
    originalTaxIds.value = [...found.originalTaxIds];
    const rows = (list: TaxCodeDto['distribution']['invoice']) => list.map((l) => ({ percent: l.percent, accountId: l.accountId ?? '' }));
    invoiceLines.value = rows(found.distribution.invoice);
    refundLines.value = rows(found.distribution.refund);
    invoiceLabel.value = found.invoiceLabel ?? '';
    description.value = found.description ?? '';
    taxGroup.value = found.taxGroup ?? '';
    countryCode.value = found.countryCode;
    categoryCode.value = found.categoryCode;
    legalNotes.value = found.legalNotes ?? '';
    affectBase.value = found.affectBase;
    exigibility.value = found.exigibility;
    cashBasisAccountId.value = found.cashBasisAccountId;
    workspace.updateTabTitle(`invoicing:tax-edit:${found.id}`, found.code);
  } catch (err) {
    error.value = err instanceof Error ? err.message : 'The tax code could not be loaded';
  } finally {
    loading.value = false;
    setTimeout(() => (isDirty.value = false));
  }
}

onMounted(() => {
  editing.value = !isEdit.value;
  invoicingApi.getAccounts().then((rows) => (accounts.value = rows)).catch(() => {});
  taxesApi.listFiscalPositions().then((rows) => (positions.value = rows)).catch(() => {});
  return load();
});

const documents = computed(() => [
  { key: 'invoice', title: 'Distribution for invoices', rows: invoiceLines.value },
  { key: 'refund', title: 'Distribution for refunds', rows: refundLines.value },
]);

/** A new line takes what is left to reach 100% */
function addLine(rows: DistributionRow[]) {
  rows.push({ percent: Math.max(0, Math.round((100 - percentTotal(rows)) * 100) / 100) || null, accountId: '' });
}

function validate(): boolean {
  errors.value = {};
  if (!isEdit.value && !/^[A-Za-z0-9-]{2,20}$/.test(code.value.trim())) errors.value.code = '2–20 characters: letters, digits or hyphens';
  if (name.value.trim().length < 2) errors.value.name = 'Name is required';
  if (rate.value === null || rate.value < 0 || rate.value > 100) errors.value.rate = 'Rate must be 0–100%';
  if (!dppNumerator.value || !dppDenominator.value || dppNumerator.value < 1 || dppDenominator.value < 1) errors.value.dpp = 'Numerator and denominator must be at least 1';
  else if (dppNumerator.value > dppDenominator.value) errors.value.dpp = 'The DPP factor cannot be greater than 1';
  if (errors.value.dpp) tab.value = 'advanced';
  const percents = (rows: DistributionRow[]) => rows.map((l) => l.percent).join('/');
  if (documents.value.some((d) => d.rows.some((l) => !l.percent || l.percent <= 0) || percentTotal(d.rows) !== 100)) {
    errors.value.distribution = 'Every line needs a percentage above 0, and each table must add up to 100%';
  } else if (percents(invoiceLines.value) !== percents(refundLines.value)) {
    errors.value.distribution = 'Invoices and refunds must have the same lines with the same percentages';
  }
  if (errors.value.distribution) tab.value = 'definition';
  if (exigibility.value === 'ON_PAYMENT' && !cashBasisAccountId.value) {
    errors.value.cashBasis = 'Choose the transition account';
    tab.value = 'advanced';
  }
  return Object.keys(errors.value).length === 0;
}

async function backToList() {
  const own = isEdit.value ? `invoicing:tax-edit:${id.value}` : 'invoicing:tax-new';
  const failure = await router.push('/invoicing/taxes');
  if (!failure) workspace.closeTab(own);
}

async function save() {
  error.value = null;
  if (!validate()) return;
  saving.value = true;
  try {
    const amounts = { scope: scope.value, rate: rate.value!, dppNumerator: dppNumerator.value!, dppDenominator: dppDenominator.value!, priceIncluded: priceIncluded.value };
    const settings = {
      supplyScope: supplyScope.value,
      fiscalPositionIds: fiscalPositionIds.value,
      originalTaxIds: fiscalPositionIds.value.length ? originalTaxIds.value : [],
      distribution: {
        invoice: invoiceLines.value.map((l) => ({ percent: l.percent!, accountId: l.accountId || null })),
        refund: refundLines.value.map((l) => ({ percent: l.percent!, accountId: l.accountId || null })),
      },
      invoiceLabel: invoiceLabel.value,
      description: description.value,
      taxGroup: taxGroup.value,
      countryCode: countryCode.value,
      categoryCode: categoryCode.value,
      legalNotes: legalNotes.value,
      affectBase: affectBase.value,
      exigibility: exigibility.value,
      cashBasisAccountId: cashBasisAccountId.value,
    };
    if (isEdit.value) {
      await taxesApi.update(id.value!, { name: name.value.trim(), isActive: isActive.value, ...settings, ...(inUse.value ? {} : amounts) });
      isDirty.value = false;
      editing.value = false;
      await load();
    } else {
      await taxesApi.create({ code: code.value.trim().toUpperCase(), name: name.value.trim(), ...settings, ...amounts });
      isDirty.value = false;
      await backToList();
    }
  } catch (err) {
    error.value = err instanceof Error ? err.message : 'The tax code could not be saved';
  } finally {
    saving.value = false;
  }
}

/** Leaves edit mode; a new tax has nothing to show read-only, so it goes back to the list. */
function endEdit() {
  isDirty.value = false;
  errors.value = {};
  error.value = null;
  if (!isEdit.value) return void tabBack(backToList);
  editing.value = false;
  return load();
}

function discard() {
  if (isDirty.value) discardOpen.value = true;
  else endEdit();
}

function confirmDiscard() {
  if (leaveGuard.leave()) return;
  isDirty.value = false;
  discardOpen.value = false;
  endEdit();
}
const headerActions = computed<RecordAction[]>(() => {
  if (editing.value) {
    return [
      { id: 'save', label: 'Save', icon: 'mdi-content-save-outline', primary: true, loading: saving.value, disabled: loading.value, onClick: save },
      { id: 'discard', label: 'Discard', icon: 'mdi-close', disabled: saving.value, onClick: discard },
    ];
  }
  const back = { id: 'back', label: 'Back', icon: 'mdi-arrow-left', onClick: () => void tabBack(backToList) };
  if (!canManage.value) return [back];
  return [{ id: 'edit', label: 'Edit', icon: 'mdi-pencil-outline', primary: true, disabled: loading.value, onClick: () => (editing.value = true) }, back];
});
</script>

<template>
  <div class="wp-page pa-4 pa-md-6">
    <RecordHeader
      :title="isEdit ? name || code : 'New tax'"
      subtitle="Rate and DPP are copied to every document line when it is created; later changes do not alter existing documents."
      :actions="headerActions"
    />

    <LoadingState v-if="loading" :rows="3" :columns="3" />
    <RecordFormBody v-else class="wp-card" :readonly="!editing" @submit="save">
      <v-alert v-if="error" type="error" variant="tonal" density="compact" class="mb-4">{{ error }}</v-alert>
      <v-alert v-if="inUse && editing" type="info" variant="tonal" density="compact" class="mb-4">
        This code is already used on documents. Its rate, DPP and type are locked; create a new code when the rule changes.
      </v-alert>

      <div class="wp-form-grid head-grid">
        <div class="field-stack">
          <v-text-field v-model="name" label="Tax name *" density="comfortable" variant="outlined" maxlength="100" :error-messages="errors.name" hide-details="auto" />
          <v-text-field
            v-model="code"
            label="Code *"
            density="comfortable"
            variant="outlined"
            maxlength="20"
            :readonly="isEdit || !editing"
            :disabled="isEdit && editing"
            :error-messages="errors.code"
            hide-details="auto"
            @update:model-value="(v: string) => (code = v.toUpperCase())"
          />
          <v-text-field model-value="Percentage" label="Tax computation" density="comfortable" variant="outlined" readonly hide-details />
          <v-switch v-if="isEdit" v-model="isActive" color="success" inset label="Active" hide-details />
        </div>
        <div class="field-stack">
          <v-select v-model="scope" :items="scopeItems" label="Tax type *" density="comfortable" variant="outlined" :disabled="inUse && editing" hide-details />
          <v-select v-model="supplyScope" :items="supplyItems" label="Tax scope" placeholder="Goods and services" density="comfortable" variant="outlined" clearable persistent-placeholder hide-details />
          <v-text-field v-model.number="rate" type="number" min="0" max="100" step="0.01" label="Amount *" suffix="%" density="comfortable" variant="outlined" :disabled="inUse && editing" :error-messages="errors.rate" hide-details="auto" />
          <v-select v-model="fiscalPositionIds" :items="positionItems" label="Fiscal position" density="comfortable" variant="outlined" multiple chips hide-details />
          <v-select v-if="fiscalPositionIds.length" v-model="originalTaxIds" :items="taxItems" label="Replaces" hint="In these fiscal positions this tax takes the place of the selected taxes" persistent-hint density="comfortable" variant="outlined" multiple chips />
        </div>
      </div>

      <v-tabs v-model="tab" color="primary" density="compact" class="mt-4 mb-4">
        <v-tab value="definition" class="text-none">Definition</v-tab>
        <v-tab value="advanced" class="text-none">Advanced options</v-tab>
      </v-tabs>

      <div v-show="tab === 'definition'">
        <v-alert v-if="errors.distribution" type="error" variant="tonal" density="compact" class="mb-3">{{ errors.distribution }}</v-alert>
        <div class="wp-form-grid distribution-grid">
          <section v-for="doc in documents" :key="doc.key" :aria-label="doc.title">
            <h2 class="wp-doc-section-title">{{ doc.title }}</h2>
            <v-table density="compact" class="wp-table distribution-table">
              <thead><tr><th class="col-percent">%</th><th class="col-based">Based on</th><th>Account</th><th v-if="editing" class="col-remove"></th></tr></thead>
              <tbody>
                <tr><td></td><td>Base</td><td></td><td v-if="editing"></td></tr>
                <tr v-for="(line, i) in doc.rows" :key="i">
                  <td>
                    <v-text-field v-if="editing" v-model.number="line.percent" type="number" min="0.01" max="100" step="0.01" :aria-label="`${doc.title}: percentage of line ${i + 1}`" density="compact" variant="plain" hide-details />
                    <span v-else class="wp-num">{{ line.percent }}</span>
                  </td>
                  <td>of tax</td>
                  <td>
                    <v-select v-if="editing" v-model="line.accountId" :items="accountItems" :aria-label="`${doc.title}: account of line ${i + 1}`" density="compact" variant="plain" hide-details />
                    <span v-else>{{ accountItems.find((a) => a.value === line.accountId)?.title }}</span>
                  </td>
                  <td v-if="editing"><v-btn v-if="doc.rows.length > 1" icon="mdi-delete-outline" size="small" variant="text" :aria-label="`${doc.title}: remove line ${i + 1}`" @click="doc.rows.splice(i, 1)" /></td>
                </tr>
              </tbody>
            </v-table>
            <v-btn v-if="editing && doc.rows.length < 10" variant="text" color="primary" class="text-none mt-1" prepend-icon="mdi-plus" @click="addLine(doc.rows)">Add a line</v-btn>
            <p v-if="editing" class="wp-hint">Total {{ percentTotal(doc.rows) }}%</p>
          </section>
        </div>
      </div>

      <div v-show="tab === 'advanced'">
        <div class="wp-form-grid head-grid">
          <div class="field-stack">
            <v-text-field v-model="invoiceLabel" label="Label on invoices" maxlength="100" density="comfortable" variant="outlined" hide-details />
            <v-textarea v-model="description" label="Description" rows="2" auto-grow maxlength="500" density="comfortable" variant="outlined" hide-details />
            <v-text-field v-model="taxGroup" label="Tax group" maxlength="60" density="comfortable" variant="outlined" hide-details />
            <v-text-field :model-value="auth.activeCompany?.name ?? ''" label="Company" density="comfortable" variant="outlined" readonly hide-details />
            <v-select v-model="countryCode" :items="countryItems" label="Country" density="comfortable" variant="outlined" clearable hide-details />
            <v-select v-model="categoryCode" :items="categoryItems" label="Tax category code" density="comfortable" variant="outlined" clearable hide-details />
            <v-textarea v-model="legalNotes" label="Legal notes" rows="2" auto-grow maxlength="1000" hint="Printed on invoices that use this tax" persistent-hint density="comfortable" variant="outlined" />
          </div>
          <div class="field-stack">
            <v-select v-model="priceIncluded" :items="priceIncludeItems" label="Included in price" density="comfortable" variant="outlined" hide-details :disabled="inUse && editing" />
            <v-checkbox v-model="affectBase" color="primary" density="compact" label="Affect base of subsequent taxes" hint="A document line takes one tax, so this has no effect yet" persistent-hint />
            <v-radio-group v-model="exigibility" label="Tax exigibility" color="primary" density="compact" hide-details>
              <v-radio label="Based on invoice" value="ON_INVOICE" />
              <v-radio label="Based on payment" value="ON_PAYMENT" />
            </v-radio-group>
            <v-select v-if="exigibility === 'ON_PAYMENT'" v-model="cashBasisAccountId" :items="transitionItems" label="Cash basis transition account *" hint="The tax waits here until the document is paid" persistent-hint density="comfortable" variant="outlined" :error-messages="errors.cashBasis" />
            <div class="wp-form-grid">
              <v-text-field v-model.number="dppNumerator" type="number" min="1" label="DPP: numerator *" density="comfortable" variant="outlined" :disabled="inUse && editing" hide-details="auto" :error-messages="errors.dpp" />
              <v-text-field v-model.number="dppDenominator" type="number" min="1" label="DPP: denominator *" density="comfortable" variant="outlined" :disabled="inUse && editing" hide-details />
            </div>
            <p class="wp-hint">PMK 131/2024: 11/12 for non-luxury goods, 1/1 for luxury goods.</p>
          </div>
        </div>
        <dl v-if="example" class="wp-facts example" aria-label="Calculation example">
          <div><dt>Example price</dt><dd class="wp-num">{{ formatIdr(example.totalAmount) }}</dd></div>
          <div><dt>Untaxed amount</dt><dd class="wp-num">{{ formatIdr(example.untaxedAmount) }}</dd></div>
          <div><dt>DPP (other value)</dt><dd class="wp-num">{{ formatIdr(example.taxBase) }}</dd></div>
          <div><dt>Tax</dt><dd class="wp-num">{{ formatIdr(example.taxAmount) }}</dd></div>
        </dl>
        <p class="wp-hint mt-2">Rule: {{ describeTaxRule(rule) }}. Tax per line is rounded to whole rupiah.</p>
      </div>
    </RecordFormBody>

    <ConfirmDialog
      v-model="discardOpen"
      title="Discard changes?"
      message="The changes to this tax code are not saved."
      confirm-text="Discard changes"
      cancel-text="Stay here"
      color="error"
      icon="mdi-alert-outline"
      @confirm="confirmDiscard"
    />
  </div>
</template>

<style scoped>
.field-stack {
  display: flex;
  flex-direction: column;
  gap: 16px;
  align-self: start;
}

.head-grid {
  grid-template-columns: repeat(auto-fit, minmax(320px, 1fr));
  column-gap: 32px;
}

.distribution-grid {
  grid-template-columns: repeat(auto-fit, minmax(460px, 1fr));
  column-gap: 32px;
}

.distribution-table {
  --wp-min-width: 0;
  border: 1px solid rgba(var(--v-border-color), var(--v-border-opacity));
  border-radius: 6px;
}

.col-percent {
  width: 110px;
}

.col-based {
  width: 90px;
}

.col-remove {
  width: 48px;
}

.example {
  margin-top: 16px;
}
</style>
