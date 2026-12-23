<script setup lang="ts">
import { computed, onMounted, ref } from 'vue';
import { useRoute } from 'vue-router';
import type {
  CommissionAchievementType,
  CommissionPeriodicity,
  CommissionPlanAchievementDto,
  CommissionPlanDto,
  CommissionPlanLevelDto,
  CommissionPlanState,
  CommissionPlanTargetDto,
  CommissionPlanType,
  CommissionPlanUserDto,
  CommissionUserType,
  CreateCommissionPlanInput,
  ProductCategoryDto,
  ProductListItemDto,
  SalesTeamDto,
} from '@nusa-erp/core-manifest';
import { salesApiService } from '@/features/sales/api/sales.service';
import { commercialApi } from '@/features/commercial/api';
import { useProductsStore } from '@/stores/products';
import { useAuthStore } from '@/stores/auth';
import { useRecordForm } from '@/composables/useRecordForm';
import { useRecordTitle } from '@/composables/useRecordTitle';
import RecordHeader, { type RecordAction } from '@/components/common/RecordHeader.vue';
import RecordFormDialogs from '@/components/common/RecordFormDialogs.vue';
import RecordFormBody from '@/components/common/RecordFormBody.vue';
import AppDatePicker from '@/components/common/AppDatePicker.vue';
import MoneyField from '@/components/common/MoneyField.vue';
import LoadingState from '@/components/common/LoadingState.vue';
import EmptyState from '@/components/common/EmptyState.vue';

const LIST_PATH = '/sales/commissions/plans';
const route = useRoute();
const auth = useAuthStore();
const productsStore = useProductsStore();

const id = computed(() => (route.params.id && route.params.id !== 'new' ? String(route.params.id) : undefined));
const isEdit = computed(() => Boolean(id.value));
const canManage = computed(() => auth.hasPermission('sales.manage'));

const year = new Date().getFullYear();
const form = ref({
  name: '',
  state: 'DRAFT' as CommissionPlanState,
  isActive: true,
  planType: 'TARGET' as CommissionPlanType,
  userType: 'PERSON' as CommissionUserType,
  teamId: null as string | null,
  commissionAmount: 5000000 as number | null,
  dateFrom: `${year}-01-01`,
  dateTo: `${year}-12-31`,
  periodicity: 'MONTH' as CommissionPeriodicity,
  levels: [
    { sequence: 10, targetRate: 0, amount: 0, amountRate: 0 },
    { sequence: 20, targetRate: 50, amount: 2500000, amountRate: 50 },
    { sequence: 30, targetRate: 100, amount: 5000000, amountRate: 100 },
    { sequence: 40, targetRate: 120, amount: 7500000, amountRate: 150 },
  ] as CommissionPlanLevelDto[],
  targets: [] as CommissionPlanTargetDto[],
  achievements: [
    { achievementType: 'AMOUNT_INVOICED', rate: 100, productId: null, productCategoryId: null },
  ] as CommissionPlanAchievementDto[],
  users: [] as CommissionPlanUserDto[],
});

const savedName = ref('');
const companyName = ref(auth.activeCompany?.name ?? 'Active company');
const users = ref<Array<{ id: string; fullName: string; email: string }>>([]);
const teams = ref<SalesTeamDto[]>([]);
const categories = ref<ProductCategoryDto[]>([]);
const activeTab = ref<'commissions' | 'targets' | 'achievements' | 'salespeople'>('targets');
const loading = ref(true);
const loadError = ref<string | null>(null);
const showErrors = ref(false);
const actionBusy = ref(false);

const achievementTypeOptions: Array<{ title: string; value: CommissionAchievementType }> = [
  { title: 'Amount Invoiced', value: 'AMOUNT_INVOICED' },
  { title: 'Amount Sold', value: 'AMOUNT_SOLD' },
  { title: 'Quantity Invoiced', value: 'QTY_INVOICED' },
  { title: 'Quantity Sold', value: 'QTY_SOLD' },
];

const periodicityOptions: Array<{ title: string; value: CommissionPeriodicity }> = [
  { title: 'Monthly', value: 'MONTH' },
  { title: 'Quarterly', value: 'QUARTER' },
  { title: 'Yearly', value: 'YEAR' },
];

const productOptions = computed(() =>
  (productsStore.products ?? []).map((p: ProductListItemDto) => ({ id: p.id, name: p.name })),
);

const errors = computed(() => ({
  name: form.value.name.trim() ? '' : 'Plan name is required',
  dateFrom: form.value.dateFrom ? '' : 'Start date is required',
  dateTo: !form.value.dateTo
    ? 'End date is required'
    : form.value.dateFrom && form.value.dateTo < form.value.dateFrom
      ? 'End date must be on or after Start date'
      : '',
}));

function applyPlan(p: CommissionPlanDto) {
  savedName.value = p.name;
  companyName.value = p.companyName || auth.activeCompany?.name || 'Active company';
  form.value = {
    name: p.name,
    state: p.state,
    isActive: p.isActive,
    planType: p.planType,
    userType: p.userType,
    teamId: p.teamId ?? null,
    commissionAmount: p.commissionAmount,
    dateFrom: p.dateFrom.slice(0, 10),
    dateTo: p.dateTo.slice(0, 10),
    periodicity: p.periodicity,
    levels: (p.levels ?? []).map((l) => ({ ...l })),
    targets: (p.targets ?? []).map((t) => ({
      ...t,
      dateFrom: t.dateFrom.slice(0, 10),
      dateTo: t.dateTo.slice(0, 10),
      paymentDate: t.paymentDate.slice(0, 10),
    })),
    achievements: (p.achievements ?? []).map((a) => ({ ...a })),
    users: (p.users ?? []).map((u) => ({
      ...u,
      dateFrom: u.dateFrom ? u.dateFrom.slice(0, 10) : '',
      dateTo: u.dateTo ? u.dateTo.slice(0, 10) : '',
    })),
  };
  if (p.planType === 'TARGET' && activeTab.value === 'targets' && p.levels.length > 0) {
    activeTab.value = 'commissions';
  }
}

const recordForm = useRecordForm(form, {
  listPath: LIST_PATH,
  recordPath: (rid) => `${LIST_PATH}/${rid}`,
  canManage,
  isEdit,
  save,
});

const statusBadge = computed(() => {
  if (form.value.state === 'APPROVED') return { label: 'Approved', color: '#166534', bg: '#DCFCE7' };
  if (form.value.state === 'DONE') return { label: 'Done', color: '#1D4ED8', bg: '#DBEAFE' };
  if (form.value.state === 'CANCEL') return { label: 'Cancelled', color: '#991B1B', bg: '#FEE2E2' };
  return { label: 'Draft', color: '#475569', bg: '#F1F5F9' };
});

async function runWorkflow(action: 'approve' | 'done' | 'cancel' | 'draft' | 'regenerate') {
  if (!id.value) return;
  actionBusy.value = true;
  recordForm.error.value = null;
  try {
    const saved =
      action === 'approve'
        ? await salesApiService.approveCommissionPlan(id.value)
        : action === 'done'
          ? await salesApiService.markCommissionPlanDone(id.value)
          : action === 'cancel'
            ? await salesApiService.cancelCommissionPlan(id.value)
            : action === 'draft'
              ? await salesApiService.resetCommissionPlanDraft(id.value)
              : await salesApiService.regenerateCommissionTargets(id.value);
    applyPlan(saved);
    recordForm.markClean();
  } catch (err) {
    recordForm.error.value = err instanceof Error ? err.message : 'Action failed';
  } finally {
    actionBusy.value = false;
  }
}

const headerActions = computed<RecordAction[]>(() => {
  const list = [...recordForm.actions.value].map((a) =>
    a.id === 'edit' && (form.value.state === 'DRAFT' || form.value.state === 'APPROVED')
      ? { ...a, primary: false }
      : a,
  );
  if (!isEdit.value || !recordForm.readonly.value || !canManage.value) return list;
  const extra: RecordAction[] = [];
  if (form.value.state === 'DRAFT') {
    extra.push({ id: 'approve', label: 'Approve', icon: 'mdi-check', primary: true, loading: actionBusy.value, onClick: () => runWorkflow('approve') });
  }
  if (form.value.state === 'APPROVED') {
    extra.push({ id: 'done', label: 'Mark Done', icon: 'mdi-check-all', primary: true, loading: actionBusy.value, onClick: () => runWorkflow('done') });
  }
  if (form.value.state !== 'CANCEL' && form.value.state !== 'DONE') {
    extra.push({ id: 'cancel', label: 'Cancel', icon: 'mdi-close-circle-outline', danger: true, loading: actionBusy.value, onClick: () => runWorkflow('cancel') });
  }
  if (form.value.state === 'CANCEL' || form.value.state === 'DONE') {
    extra.push({ id: 'draft', label: 'Reset to Draft', icon: 'mdi-restore', secondary: true, loading: actionBusy.value, onClick: () => runWorkflow('draft') });
  }
  return [...extra, ...list];
});

useRecordTitle(() => savedName.value, true);

onMounted(async () => {
  try {
    await Promise.all([
      productsStore.fetchProducts({ isActive: true, limit: 100 }).catch(() => {}),
      productsStore.fetchCategories().catch(() => {}),
    ]);
    categories.value = productsStore.categories ?? [];
    const [uList, tList] = await Promise.all([
      commercialApi.getCompanyUsers().catch(() => []),
      commercialApi.listSalesTeams().catch(() => []),
    ]);
    users.value = uList;
    teams.value = tList;
    if (id.value) {
      const plan = await salesApiService.getCommissionPlan(id.value);
      applyPlan(plan);
      recordForm.markClean();
    } else {
      activeTab.value = 'commissions';
    }
  } catch (err) {
    loadError.value = err instanceof Error ? err.message : 'Commission plan could not be loaded';
  } finally {
    loading.value = false;
  }
});

function addLevel() {
  const otc = form.value.commissionAmount ?? 0;
  form.value.levels.push({
    sequence: (form.value.levels.length + 1) * 10,
    targetRate: 100,
    amount: otc,
    amountRate: 100,
  });
}

function addAchievement() {
  form.value.achievements.push({
    achievementType: 'AMOUNT_INVOICED',
    rate: form.value.planType === 'TARGET' ? 100 : 5,
    productId: null,
    productCategoryId: null,
  });
}

function addUser() {
  const firstAvailable = users.value.find((u) => !form.value.users.some((pu) => pu.userId === u.id));
  if (!firstAvailable) return;
  form.value.users.push({ userId: firstAvailable.id, dateFrom: '', dateTo: '' });
}

async function save() {
  showErrors.value = true;
  if (Object.values(errors.value).some(Boolean)) return;
  const f = form.value;
  const payload: CreateCommissionPlanInput = {
    name: f.name.trim(),
    isActive: f.isActive,
    planType: f.planType,
    userType: f.userType,
    teamId: f.userType === 'TEAM' ? f.teamId : null,
    commissionAmount: f.commissionAmount ?? 0,
    dateFrom: f.dateFrom,
    dateTo: f.dateTo,
    periodicity: f.periodicity,
    levels: f.levels.map((l, idx) => ({
      sequence: l.sequence ?? (idx + 1) * 10,
      targetRate: Number(l.targetRate ?? 0),
      amount: Number(l.amount ?? 0),
      amountRate: Number(l.amountRate ?? 0),
    })),
    targets: f.targets.map((t) => ({
      name: t.name,
      dateFrom: t.dateFrom,
      dateTo: t.dateTo,
      paymentDate: t.paymentDate,
      amount: Number(t.amount ?? 0),
      paymentAmount: Number(t.paymentAmount ?? 0),
    })),
    achievements: f.achievements.map((a) => ({
      achievementType: a.achievementType,
      rate: Number(a.rate ?? 0),
      productId: a.productId || null,
      productCategoryId: a.productCategoryId || null,
    })),
    users: f.users.map((u) => ({
      userId: u.userId,
      dateFrom: u.dateFrom || null,
      dateTo: u.dateTo || null,
    })),
  };

  await recordForm.commit(async () => {
    const saved = isEdit.value
      ? await salesApiService.updateCommissionPlan(id.value!, payload)
      : await salesApiService.createCommissionPlan(payload);
    applyPlan(saved);
    return { id: saved.id, title: saved.name };
  });
}
</script>

<template>
  <div class="wp-page pa-4 pa-md-6">
    <LoadingState v-if="loading" :rows="4" :columns="2" />
    <EmptyState
      v-else-if="loadError"
      icon="mdi-alert-circle-outline"
      title="Commission plan could not be loaded"
      :description="loadError"
    />

    <template v-else>
      <RecordHeader
        :title="isEdit ? savedName : 'New Commission Plan'"
        :subtitle="isEdit ? undefined : 'Configure target thresholds, achievement rules, payout tiers and team assignments.'"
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
            <h2 class="wp-section-title">Plan configuration</h2>
            <v-row>
              <v-col cols="12" md="6">
                <v-row>
                  <v-col cols="12">
                    <v-text-field
                      v-model="form.name"
                      label="Plan Name *"
                      placeholder="e.g. FY 2026 Sales Commission Plan"
                      variant="outlined"
                      density="compact"
                      :error-messages="showErrors && errors.name ? [errors.name] : []"
                    />
                  </v-col>
                  <v-col v-if="form.userType === 'TEAM'" cols="12">
                    <v-autocomplete
                      v-model="form.teamId"
                      :items="teams"
                      item-title="name"
                      item-value="id"
                      label="Sales Team"
                      clearable
                      variant="outlined"
                      density="compact"
                    />
                  </v-col>
                  <v-col v-if="form.planType === 'TARGET'" cols="12">
                    <MoneyField v-model="form.commissionAmount" label="On Target Commission" />
                  </v-col>
                  <v-col cols="12" sm="6">
                    <v-radio-group v-model="form.planType" inline label="Based on" density="compact">
                      <v-radio label="Targets" value="TARGET" />
                      <v-radio label="Achievements" value="ACHIEVE" />
                    </v-radio-group>
                  </v-col>
                  <v-col cols="12" sm="6">
                    <v-radio-group v-model="form.userType" inline label="Per" density="compact">
                      <v-radio label="Salesperson" value="PERSON" />
                      <v-radio label="Sales Team" value="TEAM" />
                    </v-radio-group>
                  </v-col>
                </v-row>
              </v-col>

              <v-col cols="12" md="6">
                <v-row>
                  <v-col cols="12" sm="6">
                    <AppDatePicker v-model="form.dateFrom" label="Effective From *" />
                  </v-col>
                  <v-col cols="12" sm="6">
                    <AppDatePicker v-model="form.dateTo" label="Effective To *" />
                  </v-col>
                  <v-col cols="12" sm="6">
                    <v-autocomplete
                      v-model="form.periodicity"
                      :items="periodicityOptions"
                      item-title="title"
                      item-value="value"
                      label="Periodicity"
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
                    <v-switch v-model="form.isActive" label="Active" color="primary" density="compact" hide-details />
                  </v-col>
                </v-row>
              </v-col>
            </v-row>
          </div>

          <v-divider />

          <v-tabs v-model="activeTab" color="primary" density="compact" class="px-4 pt-2">
            <v-tab v-if="form.planType === 'TARGET'" value="commissions" class="text-none">Commissions</v-tab>
            <v-tab value="targets" class="text-none">Targets ({{ form.targets.length }})</v-tab>
            <v-tab value="achievements" class="text-none">Achievements ({{ form.achievements.length }})</v-tab>
            <v-tab value="salespeople" class="text-none">Sales People ({{ form.users.length }})</v-tab>
          </v-tabs>
          <v-divider />

          <div class="pa-4 pa-md-6">
            <div v-if="activeTab === 'commissions' && form.planType === 'TARGET'">
              <div class="d-flex justify-end mb-2" v-if="!recordForm.readonly.value">
                <v-btn size="small" variant="tonal" color="primary" class="text-none" prepend-icon="mdi-plus" @click="addLevel">
                  Add level
                </v-btn>
              </div>
              <div class="wp-table-scroll">
                <v-table density="compact">
                  <thead>
                    <tr>
                      <th>Target Completion (%)</th>
                      <th>Payout Amount</th>
                      <th>OTC (%)</th>
                      <th v-if="!recordForm.readonly.value" width="60"></th>
                    </tr>
                  </thead>
                  <tbody>
                    <tr v-for="(lvl, idx) in form.levels" :key="idx">
                      <td><v-text-field v-model.number="lvl.targetRate" type="number" variant="outlined" density="compact" hide-details suffix="%" /></td>
                      <td><v-text-field v-model.number="lvl.amount" type="number" variant="outlined" density="compact" hide-details /></td>
                      <td><v-text-field v-model.number="lvl.amountRate" type="number" variant="outlined" density="compact" hide-details suffix="%" /></td>
                      <td v-if="!recordForm.readonly.value">
                        <v-btn icon="mdi-delete-outline" size="x-small" variant="text" color="error" aria-label="Remove level" @click="form.levels.splice(idx, 1)" />
                      </td>
                    </tr>
                  </tbody>
                </v-table>
              </div>
            </div>

            <div v-else-if="activeTab === 'targets'">
              <div class="d-flex justify-end mb-2" v-if="isEdit && recordForm.readonly.value && canManage">
                <v-btn size="small" variant="tonal" color="primary" class="text-none" prepend-icon="mdi-refresh" :loading="actionBusy" @click="runWorkflow('regenerate')">
                  Regenerate Periods
                </v-btn>
              </div>
              <div class="wp-table-scroll">
                <v-table density="compact">
                  <thead>
                    <tr>
                      <th>Name</th>
                      <th>From</th>
                      <th>To</th>
                      <th>Payment Date</th>
                      <th>Target</th>
                      <th>Settled</th>
                    </tr>
                  </thead>
                  <tbody>
                    <tr v-for="(t, idx) in form.targets" :key="idx">
                      <td><v-text-field v-model="t.name" variant="outlined" density="compact" hide-details /></td>
                      <td>{{ t.dateFrom }}</td>
                      <td>{{ t.dateTo }}</td>
                      <td><v-text-field v-model="t.paymentDate" type="date" variant="outlined" density="compact" hide-details /></td>
                      <td><v-text-field v-model.number="t.amount" type="number" variant="outlined" density="compact" hide-details /></td>
                      <td><v-text-field v-model.number="t.paymentAmount" type="number" variant="outlined" density="compact" hide-details /></td>
                    </tr>
                    <tr v-if="form.targets.length === 0">
                      <td colspan="6" class="text-center text-medium-emphasis py-4">
                        Periods are automatically generated from the Effective Period and Periodicity when you save.
                      </td>
                    </tr>
                  </tbody>
                </v-table>
              </div>
            </div>

            <div v-else-if="activeTab === 'achievements'">
              <div class="d-flex justify-end mb-2" v-if="!recordForm.readonly.value">
                <v-btn size="small" variant="tonal" color="primary" class="text-none" prepend-icon="mdi-plus" @click="addAchievement">
                  Add rule
                </v-btn>
              </div>
              <div class="wp-table-scroll">
                <v-table density="compact">
                  <thead>
                    <tr>
                      <th>Type</th>
                      <th>Product</th>
                      <th>Category</th>
                      <th>Rate (%)</th>
                      <th v-if="!recordForm.readonly.value" width="60"></th>
                    </tr>
                  </thead>
                  <tbody>
                    <tr v-for="(ach, idx) in form.achievements" :key="idx">
                      <td>
                        <v-autocomplete
                          v-model="ach.achievementType"
                          :items="achievementTypeOptions"
                          item-title="title"
                          item-value="value"
                          variant="outlined"
                          density="compact"
                          hide-details
                        />
                      </td>
                      <td>
                        <v-autocomplete
                          v-model="ach.productId"
                          :items="productOptions"
                          item-title="name"
                          item-value="id"
                          clearable
                          placeholder="All products"
                          variant="outlined"
                          density="compact"
                          hide-details
                        />
                      </td>
                      <td>
                        <v-autocomplete
                          v-model="ach.productCategoryId"
                          :items="categories"
                          item-title="name"
                          item-value="id"
                          clearable
                          placeholder="All categories"
                          variant="outlined"
                          density="compact"
                          hide-details
                        />
                      </td>
                      <td>
                        <v-text-field v-model.number="ach.rate" type="number" variant="outlined" density="compact" hide-details suffix="%" />
                      </td>
                      <td v-if="!recordForm.readonly.value">
                        <v-btn icon="mdi-delete-outline" size="x-small" variant="text" color="error" aria-label="Remove rule" @click="form.achievements.splice(idx, 1)" />
                      </td>
                    </tr>
                  </tbody>
                </v-table>
              </div>
            </div>

            <div v-else-if="activeTab === 'salespeople'">
              <div class="d-flex justify-end mb-2" v-if="!recordForm.readonly.value">
                <v-btn size="small" variant="tonal" color="primary" class="text-none" prepend-icon="mdi-plus" @click="addUser">
                  Add salesperson
                </v-btn>
              </div>
              <div class="wp-table-scroll">
                <v-table density="compact">
                  <thead>
                    <tr>
                      <th>Salesperson</th>
                      <th>From (optional)</th>
                      <th>To (optional)</th>
                      <th v-if="!recordForm.readonly.value" width="60"></th>
                    </tr>
                  </thead>
                  <tbody>
                    <tr v-for="(u, idx) in form.users" :key="idx">
                      <td>
                        <v-autocomplete
                          v-model="u.userId"
                          :items="users"
                          item-title="fullName"
                          item-value="id"
                          variant="outlined"
                          density="compact"
                          hide-details
                        />
                      </td>
                      <td><v-text-field v-model="u.dateFrom" type="date" variant="outlined" density="compact" hide-details /></td>
                      <td><v-text-field v-model="u.dateTo" type="date" variant="outlined" density="compact" hide-details /></td>
                      <td v-if="!recordForm.readonly.value">
                        <v-btn icon="mdi-delete-outline" size="x-small" variant="text" color="error" aria-label="Remove salesperson" @click="form.users.splice(idx, 1)" />
                      </td>
                    </tr>
                    <tr v-if="form.users.length === 0">
                      <td colspan="4" class="text-center text-medium-emphasis py-4">No salespeople assigned yet.</td>
                    </tr>
                  </tbody>
                </v-table>
              </div>
            </div>
          </div>
        </v-card>
      </RecordFormBody>

      <RecordFormDialogs
        v-model:discard-open="recordForm.discardOpen.value"
        v-model:delete-open="recordForm.deleteOpen.value"
        v-model:notice="recordForm.notice.value"
        :deleting="recordForm.deleting.value"
        :delete-message="`Delete commission plan &quot;${savedName}&quot;?`"
        @confirm-discard="recordForm.confirmDiscard"
        @confirm-delete="recordForm.erase(() => salesApiService.deleteCommissionPlan(id!))"
      />
    </template>
  </div>
</template>
