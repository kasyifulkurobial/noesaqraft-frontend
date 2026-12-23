<script setup lang="ts">
import { ref, computed, onMounted } from 'vue';
import { useRouter } from 'vue-router';
import type { SubscriptionListItemDto, SubscriptionSummaryKpiDto, SubscriptionPlanDto, SubscriptionCloseReasonDto } from '@nusa-erp/core-manifest';
import { salesApiService } from '@/features/sales/api/sales.service';
import { useWorkspaceStore } from '@/stores/workspace';
import { useAuthStore } from '@/stores/auth';
import PageHeader from '@/components/common/PageHeader.vue';
import DataTable, { type DataTableColumn } from '@/components/common/DataTable.vue';
import KanbanBoard from '@/components/common/KanbanBoard.vue';
import ViewSwitcher, { type ViewMode } from '@/components/common/ViewSwitcher.vue';
import PaginationControl from '@/components/fragments/PaginationControl.vue';
import ConfirmDialog from '@/components/common/ConfirmDialog.vue';
import SearchField from '@/components/fragments/SearchField.vue';
import FilterToolbar, { type FilterOption } from '@/components/fragments/FilterToolbar.vue';
import ErpStatusChip from '@/components/erp/ErpStatusChip.vue';
import { useConfirmAction } from '@/features/sales/composables/useConfirmAction';
import { subscriptionStateChip } from '@/features/sales/subscription-state';

const router = useRouter();
const workspaceStore = useWorkspaceStore();
const authStore = useAuthStore();
const canCreateSubscription = computed(() => authStore.hasPermission('sales.create'));
const canManageSubscriptions = computed(() => authStore.hasPermission('sales.manage') || authStore.hasPermission('invoicing.manage'));

const currentViewMode = ref<ViewMode>('list');
const isLoading = ref(false);
const loadError = ref<string | null>(null);
const subscriptions = ref<SubscriptionListItemDto[]>([]);
const totalCount = ref(0);
const currentPage = ref(1);
const pageSize = ref(20);
const searchQuery = ref('');

const kpis = ref<SubscriptionSummaryKpiDto>({
  activeSubscriptionsCount: 0,
  totalMrr: '0.00',
  totalArr: '0.00',
  churnedSubscriptionsCount: 0,
  pausedSubscriptionsCount: 0,
});

type FilterPreset = 'all' | 'IN_PROGRESS' | 'PAUSED' | 'CLOSED';
const activePreset = ref<FilterPreset>('all');
const filterOptions: FilterOption[] = [
  { id: 'all', label: 'All' },
  { id: 'IN_PROGRESS', label: 'In Progress' },
  { id: 'PAUSED', label: 'Paused' },
  { id: 'CLOSED', label: 'Closed' },
  { id: 'RENEWED', label: 'Renewed' },
];

const kanbanColumns = [
  { key: 'IN_PROGRESS', label: 'In Progress', tone: 'var(--erp-primary)' },
  { key: 'PAUSED', label: 'Paused', tone: 'var(--erp-status-warning)' },
  { key: 'CLOSED', label: 'Closed / Churned', tone: 'var(--erp-text-secondary)' },
  { key: 'RENEWED', label: 'Renewed', tone: 'var(--erp-text-secondary)' },
];
const columnOf = (s: SubscriptionListItemDto) => s.subscriptionState;

const columns: DataTableColumn[] = [
  { key: 'documentNumber', label: 'Contract Number', width: '160px', sortable: true },
  { key: 'customerName', label: 'Customer', sortable: true },
  { key: 'planName', label: 'Plan / Frequency', width: '150px' },
  { key: 'recurringMonthly', label: 'Recurring MRR', width: '150px', sortable: true },
  { key: 'nextInvoiceDate', label: 'Next Invoice', width: '140px', sortable: true },
  { key: 'subscriptionState', label: 'State', width: '130px' },
  { key: 'invoicesCount', label: 'Invoices', width: '100px' },
];

// Close Subscription Dialog State
const isCloseDialogOpen = ref(false);
const closeTargetId = ref<string | null>(null);
const selectedCloseReasonId = ref<string>('');
const closeReasonDetail = ref<string>('');
const closeReasons = ref<SubscriptionCloseReasonDto[]>([]);

const isClosing = ref(false);
const closeError = ref<string | null>(null);
const confirm = useConfirmAction();

function formatCurrency(amount: string | number) {
  const num = typeof amount === 'string' ? parseFloat(amount) : amount;
  if (isNaN(num)) return 'Rp 0';
  return new Intl.NumberFormat('id-ID', {
    style: 'currency',
    currency: 'IDR',
    minimumFractionDigits: 0,
  }).format(num);
}

function formatDate(dateStr: string | null) {
  if (!dateStr) return '—';
  try {
    return new Date(dateStr).toLocaleDateString('en-GB', {
      day: 'numeric',
      month: 'short',
      year: 'numeric',
    });
  } catch {
    return dateStr;
  }
}

async function loadData() {
  isLoading.value = true;
  try {
    const [listRes, kpiRes, reasonsRes] = await Promise.all([
      salesApiService.getSubscriptions({
        search: searchQuery.value.trim() || undefined,
        subscriptionState: activePreset.value !== 'all' ? activePreset.value : undefined,
        page: currentPage.value,
        limit: pageSize.value,
      }),
      salesApiService.getSubscriptionKpis(),
      salesApiService.getSubscriptionCloseReasons(),
    ]);

    subscriptions.value = listRes.data || [];
    totalCount.value = listRes.meta?.total || 0;
    kpis.value = kpiRes;
    closeReasons.value = reasonsRes.filter((r) => r.isActive);
    loadError.value = null;
  } catch (error: any) {
    loadError.value = error?.message || 'Subscriptions could not be loaded.';
  } finally {
    isLoading.value = false;
  }
}

function handlePresetChange(preset: string) {
  activePreset.value = preset as FilterPreset;
  currentPage.value = 1;
  loadData();
}

function handleSearch(q: string) {
  searchQuery.value = q;
  currentPage.value = 1;
  loadData();
}

function navigateToDetail(sub: SubscriptionListItemDto) {
  workspaceStore.openTab({
    moduleId: 'sales',
    viewId: 'sales-order-detail',
    recordId: sub.id,
    title: sub.documentNumber,
    path: `/sales/orders/${sub.id}`,
  });
  router.push(`/sales/orders/${sub.id}`);
}

function createNewSubscription() {
  workspaceStore.openTab({
    moduleId: 'sales',
    viewId: 'sales-quotation-new',
    title: 'New Subscription Quote',
    path: '/sales/quotations/new?subscription=true',
  });
  router.push('/sales/quotations/new?subscription=true');
}

// Subscription Actions
function promptPause(sub: SubscriptionListItemDto) {
  confirm.ask('Pause Subscription', `Are you sure you want to pause contract ${sub.documentNumber}? Recurring invoicing will be halted.`, async () => {
    await salesApiService.pauseSubscription(sub.id);
    await loadData();
  });
}

function promptResume(sub: SubscriptionListItemDto) {
  confirm.ask('Resume Subscription', `Resume subscription ${sub.documentNumber}? Recurring billing will reactivate.`, async () => {
    await salesApiService.resumeSubscription(sub.id);
    await loadData();
  });
}

function promptGenerateInvoice(sub: SubscriptionListItemDto) {
  confirm.ask('Generate Next Cycle Invoice', `Generate customer draft invoice for contract ${sub.documentNumber} and advance the next invoice date?`, async () => {
    await salesApiService.generateSubscriptionInvoice(sub.id);
    await loadData();
  });
}

function promptRenew(sub: SubscriptionListItemDto) {
  confirm.ask('Renew Subscription', `Create a renewal quotation linked to parent contract ${sub.documentNumber}?`, async () => {
    const res = await salesApiService.renewSubscription(sub.id);
    if (res?.id) {
      workspaceStore.openTab({
        moduleId: 'sales',
        viewId: 'sales-order-detail',
        recordId: res.id,
        title: res.documentNumber,
        path: `/sales/orders/${res.id}`,
      });
      router.push(`/sales/orders/${res.id}`);
    } else {
      await loadData();
    }
  });
}

function openCloseDialog(sub: SubscriptionListItemDto) {
  closeTargetId.value = sub.id;
  selectedCloseReasonId.value = '';
  closeReasonDetail.value = '';
  closeError.value = null;
  isCloseDialogOpen.value = true;
}

async function executeCloseSubscription() {
  if (!closeTargetId.value || !selectedCloseReasonId.value || isClosing.value) return;
  isClosing.value = true;
  closeError.value = null;
  try {
    await salesApiService.closeSubscription(closeTargetId.value, {
      closeReasonId: selectedCloseReasonId.value,
      closeReasonDetail: closeReasonDetail.value.trim() || undefined,
    });
    isCloseDialogOpen.value = false;
    await loadData();
  } catch (error: any) {
    closeError.value = error?.message || 'The contract could not be closed.';
  } finally {
    isClosing.value = false;
  }
}

onMounted(loadData);
</script>

<template>
  <div class="wp-page subscriptions-page">
    <PageHeader
      title="Sales Subscriptions"
      subtitle="Recurring contract lifecycle, automated recurring billing, MRR analytics and churn management."
    >
      <template v-if="canCreateSubscription" #actions>
        <v-btn
          color="primary"
          class="text-none action-btn"
          elevation="0"
          prepend-icon="mdi-plus"
          @click="createNewSubscription"
        >
          New Subscription
        </v-btn>
      </template>
    </PageHeader>

    <v-alert v-if="loadError" type="error" variant="tonal" density="compact" class="mb-2" closable @click:close="loadError = null">{{ loadError }}</v-alert>
    <v-alert v-if="confirm.error.value" type="error" variant="tonal" density="compact" class="mb-4" closable @click:close="confirm.clearError">{{ confirm.error.value }}</v-alert>

    <!-- Top KPI Analytics Row -->
    <div class="kpi-grid">
      <div class="kpi-card">
        <div class="kpi-label">Active Subscriptions</div>
        <div class="kpi-value wp-num">{{ kpis.activeSubscriptionsCount }}</div>
        <div class="kpi-sub">Contracts in progress</div>
      </div>
      <div class="kpi-card">
        <div class="kpi-label">Monthly Recurring Revenue (MRR)</div>
        <div class="kpi-value wp-num">{{ formatCurrency(kpis.totalMrr) }}</div>
        <div class="kpi-sub">Normalized monthly revenue</div>
      </div>
      <div class="kpi-card">
        <div class="kpi-label">Annual Run Rate (ARR)</div>
        <div class="kpi-value wp-num">{{ formatCurrency(kpis.totalArr) }}</div>
        <div class="kpi-sub">Annualized run rate</div>
      </div>
      <div class="kpi-card">
        <div class="kpi-label">Paused / Churned</div>
        <div class="kpi-value wp-num">{{ kpis.pausedSubscriptionsCount }} / {{ kpis.churnedSubscriptionsCount }}</div>
        <div class="kpi-sub">Contracts paused / closed</div>
      </div>
    </div>

    <!-- Filter & View Controls -->
    <div class="content-toolbar">
      <FilterToolbar
        :options="filterOptions"
        v-model="activePreset"
        @change="handlePresetChange"
      />

      <div class="toolbar-actions">
        <SearchField
          :model-value="searchQuery"
          placeholder="Search contracts or customers..."
          @search="handleSearch"
        />
        <ViewSwitcher v-model="currentViewMode" :available-views="['list', 'kanban']" />
      </div>
    </div>

    <!-- List View Mode -->
    <div v-if="currentViewMode === 'list'" class="table-container">
      <DataTable
        :columns="columns"
        :rows="subscriptions"
        :loading="isLoading"
        :total="totalCount"
        :page="currentPage"
        :limit="pageSize"
        @row-click="navigateToDetail"
        @update:page="(p: number) => { currentPage = p; loadData(); }"
        @update:limit="(l: number) => { pageSize = l; currentPage = 1; loadData(); }"
      >
        <template #cell:documentNumber="{ item }">
          <span class="doc-number">{{ item.documentNumber }}</span>
        </template>

        <template #cell:customerName="{ item }">
          <span class="customer-name">{{ item.customerName }}</span>
        </template>

        <template #cell:planName="{ item }">
          <span class="plan-badge">{{ item.planName || 'Custom Plan' }}</span>
        </template>

        <template #cell:recurringMonthly="{ item }">
          <span v-if="['CLOSED', 'RENEWED'].includes(item.subscriptionState ?? '')" class="date-text">—</span>
          <span v-else class="wp-num">{{ formatCurrency(item.recurringMonthly) }}</span>
        </template>

        <template #cell:nextInvoiceDate="{ item }">
          <span v-if="['CLOSED', 'RENEWED'].includes(item.subscriptionState ?? '')" class="date-text">—</span>
          <span v-else class="date-text wp-num">{{ formatDate(item.nextInvoiceDate) }}</span>
        </template>

        <template #cell:subscriptionState="{ item }">
          <ErpStatusChip v-bind="subscriptionStateChip(item.subscriptionState)" />
        </template>

        <template #cell:invoicesCount="{ item }">
          <span class="wp-num invoice-counter">{{ item.invoicesCount }} inv</span>
        </template>

        <template v-if="canManageSubscriptions" #actions="{ item }">
          <div class="row-actions" @click.stop>
            <v-btn
              v-if="item.subscriptionState === 'IN_PROGRESS'"
              size="x-small"
              variant="text"
              color="primary"
              title="Generate Invoice"
              icon="mdi-receipt-text-plus-outline"
              @click="promptGenerateInvoice(item)"
            />
            <v-btn
              v-if="item.subscriptionState === 'IN_PROGRESS'"
              size="x-small"
              variant="text"
              title="Pause Subscription"
              icon="mdi-pause-circle-outline"
              @click="promptPause(item)"
            />
            <v-btn
              v-if="item.subscriptionState === 'PAUSED'"
              size="x-small"
              variant="text"
              color="primary"
              title="Resume Subscription"
              icon="mdi-play-circle-outline"
              @click="promptResume(item)"
            />
            <v-btn
              v-if="item.subscriptionState === 'IN_PROGRESS' || item.subscriptionState === 'PAUSED'"
              size="x-small"
              variant="text"
              color="error"
              title="Close Subscription"
              icon="mdi-close-circle-outline"
              @click="openCloseDialog(item)"
            />
            <v-btn
              v-if="item.subscriptionState === 'CLOSED'"
              size="x-small"
              variant="text"
              color="primary"
              title="Renew Subscription"
              icon="mdi-autorenew"
              @click="promptRenew(item)"
            />
          </div>
        </template>
      </DataTable>


    </div>

    <!-- Kanban View Mode -->
    <div v-else-if="currentViewMode === 'kanban'" class="kanban-wrapper">
      <KanbanBoard
        disabled
        :columns="kanbanColumns"
        :items="subscriptions"
        :column-of="columnOf"
        @open="navigateToDetail"
      >
        <template #card="{ item }">
          <div class="sub-kanban-card" @click="navigateToDetail(item)">
            <div class="card-header">
              <span class="doc-number">{{ item.documentNumber }}</span>
              <span class="plan-badge-sm">{{ item.planName || 'Plan' }}</span>
            </div>
            <div class="card-customer">{{ item.customerName }}</div>
            <div class="card-metrics">
              <template v-if="!['CLOSED', 'RENEWED'].includes(item.subscriptionState ?? '')">
                <span class="mrr-val wp-num">{{ formatCurrency(item.recurringMonthly) }}/mo</span>
                <span class="date-val wp-num">Next: {{ formatDate(item.nextInvoiceDate) }}</span>
              </template>
              <ErpStatusChip v-else v-bind="subscriptionStateChip(item.subscriptionState)" />
            </div>
            <div class="card-footer" @click.stop>
              <span class="invoices-tag wp-num">{{ item.invoicesCount }} Invoices</span>
              <div v-if="canManageSubscriptions" class="card-btns">
                <v-btn
                  v-if="item.subscriptionState === 'IN_PROGRESS'"
                  size="x-small"
                  variant="outlined"
                  color="primary"
                  class="text-none"
                  @click="promptGenerateInvoice(item)"
                >
                  Invoice
                </v-btn>
                <v-btn
                  v-if="item.subscriptionState === 'CLOSED'"
                  size="x-small"
                  variant="outlined"
                  color="primary"
                  class="text-none"
                  @click="promptRenew(item)"
                >
                  Renew
                </v-btn>
              </div>
            </div>
          </div>
        </template>
      </KanbanBoard>
      <PaginationControl
        v-if="totalCount > 0"
        class="mt-4"
        :total="totalCount"
        :page="currentPage"
        :limit="pageSize"
        :disabled="isLoading"
        @update:page="(p: number) => { currentPage = p; loadData(); }"
        @update:limit="(l: number) => { pageSize = l; currentPage = 1; loadData(); }"
      />
    </div>

    <!-- Close Subscription Dialog -->
    <v-dialog v-model="isCloseDialogOpen" max-width="480px" :persistent="isClosing">
      <v-card class="close-dialog-card">
        <v-card-title class="dialog-title">Close Subscription (Churn)</v-card-title>
        <v-card-text class="dialog-body">
          <p class="dialog-desc">
            Closing this subscription marks the contract as ended and cancels future automated cycle invoices.
          </p>

          <v-alert v-if="closeError" type="error" variant="tonal" density="compact" class="mb-3">{{ closeError }}</v-alert>
          <v-autocomplete
            v-model="selectedCloseReasonId"
            label="Close Reason *"
            :items="closeReasons"
            item-title="name"
            item-value="id"
            variant="outlined"
            density="compact"
            class="mb-3"
          />

          <v-textarea
            v-model="closeReasonDetail"
            label="Notes / Detailed Reason (Optional)"
            variant="outlined"
            density="compact"
            rows="3"
            placeholder="Add context or notes about why the customer is closing this contract..."
          />
        </v-card-text>
        <v-card-actions class="dialog-actions">
          <v-btn variant="text" class="text-none" :disabled="isClosing" @click="isCloseDialogOpen = false">Cancel</v-btn>
          <v-btn
            color="error"
            variant="flat"
            class="text-none"
            :disabled="!selectedCloseReasonId"
            :loading="isClosing"
            @click="executeCloseSubscription"
          >
            Confirm Close
          </v-btn>
        </v-card-actions>
      </v-card>
    </v-dialog>

    <!-- Confirm Action Dialog -->
    <ConfirmDialog
      v-model="confirm.open.value"
      :title="confirm.title.value"
      :message="confirm.message.value"
      confirm-text="Proceed"
      cancel-text="Cancel"
      :loading="confirm.busy.value"
      @confirm="confirm.confirm"
    />
  </div>
</template>

<style scoped>
.subscriptions-page {
  padding: 24px;
  display: flex;
  flex-direction: column;
  gap: 20px;
}

.kpi-grid {
  display: grid;
  grid-template-columns: repeat(4, 1fr);
  gap: 16px;
}

@media (max-width: 960px) {
  .kpi-grid {
    grid-template-columns: repeat(2, 1fr);
  }
}

@media (max-width: 600px) {
  .kpi-grid {
    grid-template-columns: 1fr;
  }
}

.kpi-card {
  background-color: var(--erp-surface, #ffffff);
  border: 1px solid var(--erp-border, #e2e8f0);
  border-radius: var(--erp-radius-md, 8px);
  padding: 16px;
  display: flex;
  flex-direction: column;
  gap: 6px;
}

.kpi-label {
  font-size: 12px;
  font-weight: 500;
  color: var(--erp-text-secondary, #64748b);
  text-transform: uppercase;
  letter-spacing: 0.5px;
}

.kpi-value {
  font-size: 22px;
  font-weight: 700;
  color: var(--erp-text-primary, #0f172a);
}

.kpi-sub {
  font-size: 12px;
  color: var(--erp-text-secondary, #64748b);
}

.content-toolbar {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 16px;
  flex-wrap: wrap;
}

.toolbar-actions {
  display: flex;
  align-items: center;
  gap: 12px;
}

.table-container {
  background-color: var(--erp-surface, #ffffff);
  border: 1px solid var(--erp-border, #e2e8f0);
  border-radius: var(--erp-radius-md, 8px);
  overflow: hidden;
}

.doc-number {
  font-weight: 600;
  color: var(--erp-primary, #1664C0);
}

.customer-name {
  font-weight: 500;
  color: var(--erp-text-primary, #0f172a);
}

.plan-badge {
  display: inline-block;
  padding: 2px 8px;
  border-radius: 4px;
  background-color: var(--erp-surface-secondary, #f1f5f9);
  color: var(--erp-text-primary, #0f172a);
  font-size: 12px;
  font-weight: 500;
}

.date-text {
  font-size: 13px;
  color: var(--erp-text-secondary, #64748b);
}

.invoice-counter {
  font-size: 12px;
  color: var(--erp-text-secondary, #64748b);
}

.row-actions {
  display: inline-flex;
  gap: 4px;
}

/* Kanban Cards */
.kanban-wrapper {
  min-height: 400px;
}

.sub-kanban-card {
  cursor: pointer;
  padding: 12px;
  display: flex;
  flex-direction: column;
  gap: 8px;
}

.card-header {
  display: flex;
  justify-content: space-between;
  align-items: center;
}

.plan-badge-sm {
  font-size: 10px;
  padding: 2px 6px;
  border-radius: 4px;
  background: var(--erp-surface-secondary, #f1f5f9);
}

.card-customer {
  font-weight: 600;
  font-size: 13px;
  color: var(--erp-text-primary, #0f172a);
}

.card-metrics {
  display: flex;
  justify-content: space-between;
  align-items: center;
  font-size: 12px;
}

.mrr-val {
  font-weight: 700;
  color: var(--erp-primary, #1664C0);
}

.date-val {
  color: var(--erp-text-secondary, #64748b);
  font-size: 11px;
}

.card-footer {
  display: flex;
  justify-content: space-between;
  align-items: center;
  margin-top: 4px;
  padding-top: 8px;
  border-top: 1px solid var(--erp-border, #e2e8f0);
}

.invoices-tag {
  font-size: 11px;
  color: var(--erp-text-secondary, #64748b);
}

.card-btns {
  display: flex;
  gap: 6px;
}

/* Close Dialog */
.close-dialog-card {
  border-radius: var(--erp-radius-md, 8px);
}

.dialog-title {
  font-size: 16px;
  font-weight: 600;
  padding: 16px 20px 8px;
}

.dialog-body {
  padding: 0 20px 16px;
}

.dialog-desc {
  font-size: 13px;
  color: var(--erp-text-secondary, #64748b);
  margin-bottom: 16px;
}

.dialog-actions {
  padding: 12px 20px;
  border-top: 1px solid var(--erp-border, #e2e8f0);
  justify-content: flex-end;
}

.wp-num {
  font-variant-numeric: tabular-nums;
  font-feature-settings: 'tnum' 1;
}
</style>
