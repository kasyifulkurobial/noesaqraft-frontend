<script setup lang="ts">
import { computed, onMounted, ref } from 'vue';
import {
  describeWithholdingTax,
  type FinancialAccountDto,
  type WithholdingTaxCodeDto,
} from '@nusa-erp/core-manifest';
import DataTable, { type DataTableColumn } from '@/components/common/DataTable.vue';
import PageHeader from '@/components/common/PageHeader.vue';
import { useRequest } from '@/composables/useRequest';
import { useAuthStore } from '@/stores/auth';
import { invoicingApi } from '@/features/invoicing/api/invoicing.service';
import { formatIdr, WITHHOLDING_TYPE_LABELS } from '@/features/invoicing/invoicing.meta';
import { roleLabel } from '@/features/accounting/accounting.meta';
import { useInvoicingNavigation } from '@/features/invoicing/composables/useInvoicingNavigation';
import { taxesApi } from '@/features/taxes/taxes.service';
import ErpStatusChip from '@/components/erp/ErpStatusChip.vue';

const auth = useAuthStore();
const canManage = computed(() => auth.hasPermission('invoicing.manage'));
const accounts = useRequest(() => invoicingApi.getAccounts());
const withholdingTaxes = useRequest(() => taxesApi.listWithholding({ includeInactive: true }));
onMounted(() =>
  Promise.all([
    accounts.run(),
    withholdingTaxes.run(),
  ]),
);

const nav = useInvoicingNavigation();
const withholdingColumns: DataTableColumn[] = [
  { key: 'code', label: 'Code', width: '140px' },
  { key: 'name', label: 'Name' },
  { key: 'taxType', label: 'Pasal PPh', width: '160px' },
  { key: 'taxObjectCode', label: 'Kode Objek Pajak', width: '150px' },
  { key: 'scope', label: 'Scope', width: '130px' },
  { key: 'rule', label: 'Rate', width: '120px' },
  { key: 'isActive', label: 'Status', width: '110px' },
];
const openWhtNew = () => nav.open('/invoicing/withholding-taxes/new', 'New PPh code', 'mdi-plus-box-outline', 'wht-new');
const openWht = (c: WithholdingTaxCodeDto) => nav.open(`/invoicing/withholding-taxes/${c.id}/edit`, `Edit ${c.code}`, 'mdi-pencil-outline', 'wht-edit', c.id);
const openPaymentTerms = () => nav.open('/invoicing/payment-terms', 'Payment Terms', 'mdi-calendar-clock-outline', 'payment-terms');

const ROLE_LABELS: Record<string, string> = {
  CASH: 'Cash',
  BANK: 'Bank',
  RECEIVABLE: 'Accounts receivable',
  INVENTORY_ASSET: 'Inventory asset / Persediaan Barang Dagang (1200)',
  STOCK_PURCHASE_CLEARING: 'Goods purchase clearing / Pembelian Belum Dinilai (1300)',
  COGS: 'Cost of goods sold / Harga Pokok Penjualan (5000)',
  INVENTORY_ADJUSTMENT: 'Inventory adjustment gain/loss / Selisih Persediaan (5300)',
  INVENTORY_REVALUATION: 'Inventory revaluation (standard price or costing method change) / Selisih Revaluasi Persediaan (5310)',
  PAYABLE: 'Accounts payable',
  CUSTOMER_DOWN_PAYMENT: 'Customer down payment liability',
  SALES_REVENUE: 'Sales revenue',
  PURCHASE_EXPENSE: 'Service and non-catalogue purchase expense',
  PURCHASE_PRICE_DIFFERENCE: 'Purchase price difference, standard cost / Selisih Harga Pembelian (5110)',
  VAT_OUTPUT: 'Output VAT (PPN Keluaran)',
  VAT_INPUT: 'Input VAT (PPN Masukan, creditable)',
  WITHHOLDING_PAYABLE_23: 'Utang PPh Pasal 23 (2320)',
  WITHHOLDING_PAYABLE_4_2: 'Utang PPh Final Pasal 4(2) (2330)',
  WITHHOLDING_PAYABLE_21: 'Utang PPh Pasal 21 (2340)',
  WITHHOLDING_PAYABLE_22: 'Utang PPh Pasal 22 (2350)',
  PREPAID_TAX_23: 'PPh 23 Dibayar di Muka (1420)',
  PREPAID_TAX_4_2: 'PPh Final 4(2) Dipotong Pihak Lain (1430)',
  PREPAID_TAX_22: 'PPh 22 Dibayar di Muka (1440)',
};
const TYPE_LABELS = { ASSET: 'Asset', LIABILITY: 'Liability', EQUITY: 'Equity', INCOME: 'Income', EXPENSE: 'Expense' } as const;

const accountColumns: DataTableColumn[] = [
  { key: 'code', label: 'Code', width: '90px' },
  { key: 'name', label: 'Account name' },
  { key: 'type', label: 'Type', width: '120px' },
  { key: 'role', label: 'System role' },
  { key: 'balance', label: 'Balance (D − C)', width: '170px' },
];
// Rename account (small inline edit)
const editing = ref<FinancialAccountDto | null>(null);
const editName = ref('');
const formError = ref<string | null>(null);
const saving = ref(false);

function startEdit(a: FinancialAccountDto) {
  if (!canManage.value) return;
  editing.value = a;
  editName.value = a.name;
}

async function saveName() {
  if (!editing.value || editName.value.trim().length < 2) return;
  saving.value = true;
  formError.value = null;
  try {
    accounts.data.value = await invoicingApi.renameAccount(editing.value.id, editName.value.trim());
    editing.value = null;
  } catch (err) {
    formError.value = err instanceof Error ? err.message : 'The account could not be renamed';
  } finally {
    saving.value = false;
  }
}

</script>

<template>
  <div class="fin-page pa-4 pa-md-6">
    <PageHeader
      title="Accounts & Withholding"
      subtitle="Operational accounts and PPh withholding codes. The full chart of accounts is managed in Accounting."
    />
    <v-alert v-if="formError" type="error" variant="tonal" density="compact" class="mb-4" closable @click:close="formError = null">{{ formError }}</v-alert>

    <h2 class="section-title">Accounts</h2>
    <DataTable :columns="accountColumns" :rows="accounts.data.value ?? []" :loading="accounts.loading.value" hide-pagination :clickable-rows="canManage" class="mb-2" @row-click="startEdit">
      <template #cell:code="{ item }"><span class="strong">{{ item.code }}</span></template>
      <template #cell:name="{ item }">
        <div v-if="editing?.id === item.id" class="inline-edit" @click.stop>
          <v-text-field v-model="editName" density="compact" variant="outlined" hide-details autofocus aria-label="Account name" @keydown.enter="saveName" @keydown.esc="editing = null" />
          <v-btn size="small" color="primary" elevation="0" class="text-none" :loading="saving" @click="saveName">Save</v-btn>
          <v-btn size="small" variant="text" class="text-none" @click="editing = null">Discard</v-btn>
        </div>
        <template v-else>{{ item.name }}</template>
      </template>
      <template #cell:type="{ item }">{{ TYPE_LABELS[item.type as keyof typeof TYPE_LABELS] }}</template>
      <template #cell:role="{ item }"><span class="muted">{{ item.role ? ROLE_LABELS[item.role] ?? roleLabel(item.role) : 'Additional cash or bank journal' }}</span></template>
      <template #cell:balance="{ item }"><span class="num">{{ item.balance == null ? '-' : formatIdr(item.balance) }}</span></template>
    </DataTable>
    <p class="hint mb-6">{{ canManage ? 'Click a row to rename the account. Account codes and roles cannot be changed.' : 'Only users with the invoicing.manage permission can change the configuration.' }}</p>

    <div class="section-head">
      <h2 class="section-title">Withholding Taxes (PPh 23 / 4(2) / 21 / 22)</h2>
      <v-btn v-if="canManage" color="primary" elevation="0" class="text-none" prepend-icon="mdi-plus" @click="openWhtNew">New withholding tax</v-btn>
    </div>
    <DataTable :columns="withholdingColumns" :rows="withholdingTaxes.data.value ?? []" :loading="withholdingTaxes.loading.value" hide-pagination :clickable-rows="canManage" @row-click="openWht">
      <template #cell:code="{ item }"><span class="strong">{{ item.code }}</span></template>
      <template #cell:taxType="{ item }">{{ WITHHOLDING_TYPE_LABELS[item.taxType as keyof typeof WITHHOLDING_TYPE_LABELS] ?? item.taxType }}</template>
      <template #cell:taxObjectCode="{ item }"><span class="num">{{ item.taxObjectCode }}</span></template>
      <template #cell:scope="{ item }">{{ item.scope === 'SALE' ? 'Sales (Customer)' : 'Purchases (Vendor)' }}</template>
      <template #cell:rule="{ item }"><span class="num">{{ describeWithholdingTax(item) }}</span></template>
      <template #cell:isActive="{ item }"><ErpStatusChip :status="item.isActive ? 'active' : 'inactive'" /></template>
    </DataTable>
    <p class="hint">PPh withholding is calculated on the untaxed gross amount (before PPN) and deducted from the payable/receivable total. Posting a bill or invoice with PPh automatically creates a Bukti Potong record.</p>

    <div class="section-head mt-6">
      <h2 class="section-title">Payment Terms</h2>
      <v-btn color="primary" variant="outlined" elevation="0" class="text-none" prepend-icon="mdi-calendar-clock-outline" @click="openPaymentTerms">
        Manage Payment Terms
      </v-btn>
    </div>
    <p class="hint">Define customer credit terms, installments, and payment schedules (Immediate, Net 15/30, 2 Installments).</p>
  </div>
</template>

<style scoped>
.fin-page {
  background-color: var(--erp-background);
  min-height: 100%;
}

.section-title {
  font-size: 15px;
  font-weight: 600;
  color: var(--erp-text-primary);
  margin: 0 0 12px;
}

.strong {
  font-weight: 600;
}

.num {
  font-variant-numeric: tabular-nums;
}

.muted {
  font-size: 12px;
  color: var(--erp-text-secondary);
}

.hint {
  font-size: 12px;
  color: var(--erp-text-secondary);
}

.section-head {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: 8px 16px;
  margin-bottom: 12px;
}

.section-head .section-title {
  margin: 0;
}

.inline-edit {
  display: flex;
  align-items: center;
  gap: 8px;
}
</style>
