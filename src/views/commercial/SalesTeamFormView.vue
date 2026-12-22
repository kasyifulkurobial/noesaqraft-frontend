<script setup lang="ts">
import { computed, onMounted, ref } from 'vue';
import { useRoute } from 'vue-router';
import { commercialApi } from '@/features/commercial/api';
import type { CreateSalesTeamDto, SalesTeamAcceptEmailsFrom } from '@nusa-erp/core-manifest';
import { useAuthStore } from '@/stores/auth';
import { useRecordForm } from '@/composables/useRecordForm';
import { useRecordTitle } from '@/composables/useRecordTitle';
import RecordHeader from '@/components/common/RecordHeader.vue';
import RecordFormDialogs from '@/components/common/RecordFormDialogs.vue';
import RecordFormBody from '@/components/common/RecordFormBody.vue';
import MoneyField from '@/components/common/MoneyField.vue';
import NumberField from '@/components/common/NumberField.vue';
import { INT_MAX } from '@/components/common/number-limits';
import LoadingState from '@/components/common/LoadingState.vue';
import EmptyState from '@/components/common/EmptyState.vue';

interface CompanyUserOption {
  id: string;
  fullName: string;
  email: string;
}

const MAX_TARGET = 9_999_999_999_999;

const ACCEPT_EMAILS_OPTIONS: Array<{ title: string; value: SalesTeamAcceptEmailsFrom }> = [
  { title: 'Everyone', value: 'EVERYONE' },
  { title: 'Authenticated Partners', value: 'PARTNERS' },
  { title: 'Followers Only', value: 'FOLLOWERS' },
  { title: 'Authenticated Employees', value: 'EMPLOYEES' },
];

const route = useRoute();
const auth = useAuthStore();
const base = route.path.startsWith('/crm') ? '/crm/sales-teams' : '/sales/teams';
const id = computed(() => (route.params.id && route.params.id !== 'new' ? String(route.params.id) : undefined));
const isEdit = computed(() => Boolean(id.value));
const canManage = computed(() => auth.hasPermission('sales.manage') || auth.hasPermission('crm.manage'));

const form = ref({
  name: '',
  leaderId: null as string | null,
  invoicingTarget: 0 as number | null,
  sequence: 10 as number | null,
  isActive: true,
  useOpportunities: true,
  useLeads: true,
  emailAlias: '' as string,
  acceptEmailsFrom: 'EVERYONE' as SalesTeamAcceptEmailsFrom,
  assignmentEnabled: false,
  assignmentDomain: '' as string,
  assignmentMax: 30 as number | null,
  memberIds: [] as string[],
});

const users = ref<CompanyUserOption[]>([]);
const savedName = ref('');
const companyName = ref<string>(auth.activeCompany?.name ?? 'All companies');
const activeTab = ref<'members'>('members');
const memberPickerOpen = ref(false);
const memberSearch = ref('');
const pendingMemberIds = ref<string[]>([]);

const loading = ref(true);
const loadError = ref<string | null>(null);
const showErrors = ref(false);

const errors = computed(() => {
  const f = form.value;
  const name = f.name.trim();
  return {
    name: !name ? 'Enter the team name' : name.length > 120 ? 'The name can have at most 120 characters' : '',
    invoicingTarget:
      f.invoicingTarget === null
        ? 'Enter a target (0 for none)'
        : f.invoicingTarget < 0 || f.invoicingTarget > MAX_TARGET
          ? 'The target must be between 0 and 9.999.999.999.999'
          : '',
    sequence:
      f.sequence === null || !Number.isInteger(f.sequence) || f.sequence < 0
        ? 'Enter a whole number, 0 or more'
        : '',
    assignmentMax:
      f.assignmentEnabled && (f.assignmentMax === null || !Number.isInteger(f.assignmentMax) || f.assignmentMax < 0)
        ? 'Enter a whole number, 0 or more'
        : '',
  };
});
const shown = (key: keyof typeof errors.value) => (showErrors.value ? errors.value[key] : '');

const companyDomainPreview = computed(() => {
  const raw = (companyName.value || 'company')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '')
    .slice(0, 24);
  return `${raw || 'company'}.co.id`;
});

const selectedMembers = computed<CompanyUserOption[]>(() =>
  form.value.memberIds.map((uid) => {
    const found = users.value.find((u) => u.id === uid);
    return found ?? { id: uid, fullName: 'Team member', email: '' };
  }),
);

const availableUsersToAdd = computed(() => {
  const existing = new Set(form.value.memberIds);
  const q = memberSearch.value.trim().toLowerCase();
  return users.value.filter((u) => {
    if (existing.has(u.id)) return false;
    return !q || u.fullName.toLowerCase().includes(q) || u.email.toLowerCase().includes(q);
  });
});

function initialsOf(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return 'TM';
  if (parts.length === 1) return parts[0]!.slice(0, 2).toUpperCase();
  return `${parts[0]![0] ?? ''}${parts[parts.length - 1]![0] ?? ''}`.toUpperCase();
}

function openMemberPicker() {
  if (recordForm.readonly.value) return;
  memberSearch.value = '';
  pendingMemberIds.value = [];
  memberPickerOpen.value = true;
}

function togglePendingMember(userId: string) {
  if (pendingMemberIds.value.includes(userId)) {
    pendingMemberIds.value = pendingMemberIds.value.filter((x) => x !== userId);
  } else {
    pendingMemberIds.value = [...pendingMemberIds.value, userId];
  }
}

function confirmAddMembers() {
  if (pendingMemberIds.value.length > 0) {
    const next = new Set(form.value.memberIds);
    for (const uid of pendingMemberIds.value) next.add(uid);
    form.value.memberIds = Array.from(next);
  }
  memberPickerOpen.value = false;
}

function removeMember(userId: string) {
  if (recordForm.readonly.value) return;
  form.value.memberIds = form.value.memberIds.filter((x) => x !== userId);
}

const recordForm = useRecordForm(form, {
  listPath: base,
  recordPath: (rid) => `${base}/${rid}`,
  canManage,
  isEdit,
  save,
});

useRecordTitle(() => savedName.value, true);

onMounted(async () => {
  try {
    users.value = await commercialApi.getCompanyUsers();
    if (id.value) {
      const team = await commercialApi.getSalesTeam(id.value);
      savedName.value = team.name;
      companyName.value = team.companyName || auth.activeCompany?.name || 'All companies';
      form.value = {
        name: team.name,
        leaderId: team.leaderId,
        invoicingTarget: Math.round(parseFloat(team.invoicingTarget) || 0),
        sequence: team.sequence,
        isActive: team.isActive,
        useOpportunities: team.useOpportunities ?? true,
        useLeads: team.useLeads ?? true,
        emailAlias: team.emailAlias ?? '',
        acceptEmailsFrom: team.acceptEmailsFrom ?? 'EVERYONE',
        assignmentEnabled: team.assignmentEnabled ?? false,
        assignmentDomain: team.assignmentDomain ?? '',
        assignmentMax: team.assignmentMax ?? 30,
        memberIds: (team.members ?? []).map((m) => m.userId),
      };
      recordForm.markClean();
    }
  } catch (err) {
    loadError.value = err instanceof Error ? err.message : 'The sales team could not be loaded';
  } finally {
    loading.value = false;
  }
});

async function save() {
  showErrors.value = true;
  if (Object.values(errors.value).some(Boolean)) return;
  const f = form.value;
  const payload: CreateSalesTeamDto = {
    name: f.name.trim(),
    leaderId: f.leaderId,
    invoicingTarget: f.invoicingTarget ?? 0,
    sequence: f.sequence ?? 0,
    isActive: f.isActive,
    useOpportunities: f.useOpportunities,
    useLeads: f.useLeads,
    emailAlias: f.emailAlias.trim() || null,
    acceptEmailsFrom: f.acceptEmailsFrom,
    assignmentEnabled: f.assignmentEnabled,
    assignmentDomain: f.assignmentDomain.trim() || null,
    assignmentMax: f.assignmentMax ?? 30,
    memberIds: f.memberIds,
  };
  await recordForm.commit(async () => {
    const saved = isEdit.value
      ? await commercialApi.updateSalesTeam(id.value!, payload)
      : await commercialApi.createSalesTeam(payload);
    savedName.value = saved.name;
    return { id: saved.id, title: saved.name };
  });
}
</script>

<template>
  <div class="wp-page pa-4 pa-md-6">
    <LoadingState v-if="loading" :rows="3" :columns="3" />
    <EmptyState v-else-if="loadError" icon="mdi-alert-circle-outline" title="The sales team could not be loaded" :description="loadError" />

    <template v-else>
      <RecordHeader
        :title="isEdit ? savedName : 'New sales team'"
        :subtitle="isEdit ? undefined : 'Set the team details, email alias, pipeline scope and members.'"
        :status="!form.isActive ? { label: 'Archived', color: 'var(--erp-text-secondary)', bg: 'var(--erp-surface-raised)' } : null"
        :actions="recordForm.actions.value"
      />

      <v-alert v-if="recordForm.error.value" type="error" variant="tonal" density="compact" class="mb-4" closable @click:close="recordForm.error.value = null">
        {{ recordForm.error.value }}
      </v-alert>

      <RecordFormBody :readonly="recordForm.readonly.value" @submit="save">
        <v-card variant="outlined">
          <div class="pa-4 pa-md-6">
            <v-row>
              <v-col cols="12" md="6">
                <h2 class="wp-section-title">Team details</h2>
                <v-row>
                  <v-col cols="12">
                    <v-text-field
                      v-model="form.name"
                      label="Team name *"
                      placeholder="e.g. Direct Sales, Enterprise B2B"
                      variant="outlined"
                      density="comfortable"
                      maxlength="120"
                      hide-details="auto"
                      :error-messages="shown('name')"
                    />
                  </v-col>
                  <v-col cols="12" class="py-1">
                    <div class="d-flex flex-wrap ga-6">
                      <v-checkbox
                        v-model="form.useOpportunities"
                        label="Pipeline"
                        color="primary"
                        density="compact"
                        hide-details
                      />
                      <v-checkbox
                        v-model="form.useLeads"
                        label="Leads"
                        color="primary"
                        density="compact"
                        hide-details
                      />
                    </div>
                  </v-col>
                  <v-col cols="12">
                    <v-autocomplete
                      v-model="form.leaderId"
                      :items="users"
                      item-title="fullName"
                      item-value="id"
                      label="Team leader"
                      variant="outlined"
                      density="comfortable"
                      clearable
                      hide-details="auto"
                    />
                  </v-col>
                  <v-col cols="12">
                    <v-text-field
                      v-model="form.emailAlias"
                      label="Email alias"
                      placeholder="e.g. sales"
                      :suffix="`@${companyDomainPreview}`"
                      variant="outlined"
                      density="comfortable"
                      :hint="recordForm.readonly.value ? undefined : 'Incoming emails to this alias create leads or opportunities.'"
                      hide-details="auto"
                    />
                  </v-col>
                  <v-col cols="12">
                    <v-autocomplete
                      v-model="form.acceptEmailsFrom"
                      :items="ACCEPT_EMAILS_OPTIONS"
                      item-title="title"
                      item-value="value"
                      label="Accept emails from"
                      variant="outlined"
                      density="comfortable"
                      hide-details="auto"
                    />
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
                </v-row>
              </v-col>

              <v-col cols="12" md="6">
                <h2 class="wp-section-title">Targets &amp; assignment</h2>
                <v-row>
                  <v-col cols="12">
                    <MoneyField
                      v-model="form.invoicingTarget"
                      label="Monthly invoicing target"
                      variant="outlined"
                      density="comfortable"
                      hide-details="auto"
                      :error-messages="shown('invoicingTarget')"
                    />
                  </v-col>
                  <v-col cols="12">
                    <NumberField
                      v-model="form.sequence"
                      label="Sequence"
                      integer
                      nullable
                      :min="0"
                      :max="INT_MAX"
                      variant="outlined"
                      density="comfortable"
                      hide-details="auto"
                      :error-messages="shown('sequence')"
                    />
                  </v-col>
                  <v-col cols="12" class="py-1">
                    <v-switch v-model="form.isActive" label="Active" color="primary" density="comfortable" hide-details />
                  </v-col>
                  <v-col cols="12" class="py-1">
                    <v-switch
                      v-model="form.assignmentEnabled"
                      label="Lead auto-assignment rules"
                      color="primary"
                      density="comfortable"
                      hide-details
                    />
                  </v-col>
                  <template v-if="form.assignmentEnabled">
                    <v-col cols="12">
                      <NumberField
                        v-model="form.assignmentMax"
                        label="Max monthly leads"
                        integer
                        nullable
                        :min="0"
                        :max="10000"
                        variant="outlined"
                        density="comfortable"
                        hide-details="auto"
                        :error-messages="shown('assignmentMax')"
                      />
                    </v-col>
                    <v-col cols="12">
                      <v-text-field
                        v-model="form.assignmentDomain"
                        label="Assignment domain filter"
                        placeholder="e.g. country=ID"
                        variant="outlined"
                        density="comfortable"
                        hide-details="auto"
                      />
                    </v-col>
                  </template>
                </v-row>
              </v-col>
            </v-row>
          </div>

          <v-divider />

          <v-tabs v-model="activeTab" density="comfortable" color="primary" class="px-4">
            <v-tab value="members">Members ({{ selectedMembers.length }})</v-tab>
          </v-tabs>
          <v-divider />

          <v-window v-model="activeTab" class="pa-4 pa-md-6">
            <v-window-item value="members">
              <div v-if="selectedMembers.length === 0 && recordForm.readonly.value" class="wp-muted py-2">
                No salespersons assigned to this team yet.
              </div>

              <v-row v-else dense>
                <v-col v-for="member in selectedMembers" :key="member.id" cols="12" sm="6" md="4">
                  <v-card variant="outlined" class="pa-3 d-flex align-center ga-3">
                    <v-avatar color="primary" variant="tonal" size="40" rounded="lg">
                      <span class="text-caption font-weight-bold">{{ initialsOf(member.fullName) }}</span>
                    </v-avatar>
                    <div class="flex-grow-1 overflow-hidden">
                      <div class="text-body-2 font-weight-medium text-truncate" :title="member.fullName">
                        {{ member.fullName }}
                      </div>
                      <div class="text-caption text-medium-emphasis text-truncate" :title="member.email || 'Active company user'">
                        {{ member.email || 'Active company user' }}
                      </div>
                    </div>
                    <v-btn
                      v-if="!recordForm.readonly.value"
                      icon="mdi-close"
                      size="x-small"
                      variant="text"
                      aria-label="Remove member"
                      @click="removeMember(member.id)"
                    />
                  </v-card>
                </v-col>
              </v-row>

              <div v-if="!recordForm.readonly.value" class="mt-4">
                <v-btn
                  variant="outlined"
                  color="primary"
                  size="small"
                  class="text-none"
                  prepend-icon="mdi-account-plus-outline"
                  @click="openMemberPicker"
                >
                  Add salespersons
                </v-btn>
              </div>
            </v-window-item>
          </v-window>
        </v-card>
      </RecordFormBody>
    </template>

    <v-dialog v-model="memberPickerOpen" max-width="540">
      <v-card>
        <v-card-title class="d-flex align-center justify-space-between px-5 pt-4 pb-2">
          <span class="text-subtitle-1 font-weight-bold">Add salespersons</span>
          <v-btn icon="mdi-close" size="small" variant="text" @click="memberPickerOpen = false" />
        </v-card-title>
        <v-card-text class="px-5 pt-2 pb-4">
          <v-text-field
            v-model="memberSearch"
            placeholder="Search by name or email..."
            prepend-inner-icon="mdi-magnify"
            variant="outlined"
            density="compact"
            clearable
            hide-details
            class="mb-3"
          />

          <div v-if="availableUsersToAdd.length === 0" class="wp-muted py-6 text-center">
            All active company users are already in this team, or none match your search.
          </div>

          <v-list v-else density="compact" max-height="320" class="border rounded">
            <v-list-item
              v-for="user in availableUsersToAdd"
              :key="user.id"
              @click="togglePendingMember(user.id)"
            >
              <template #prepend>
                <v-checkbox-btn :model-value="pendingMemberIds.includes(user.id)" color="primary" />
              </template>
              <v-list-item-title class="text-body-2 font-weight-medium">{{ user.fullName }}</v-list-item-title>
              <v-list-item-subtitle class="text-caption">{{ user.email }}</v-list-item-subtitle>
            </v-list-item>
          </v-list>
        </v-card-text>
        <v-card-actions class="px-5 pb-4 pt-0 justify-end ga-2">
          <v-btn variant="text" class="text-none" @click="memberPickerOpen = false">Cancel</v-btn>
          <v-btn
            color="primary"
            variant="flat"
            class="text-none"
            :disabled="pendingMemberIds.length === 0"
            @click="confirmAddMembers"
          >
            Add {{ pendingMemberIds.length > 0 ? `(${pendingMemberIds.length})` : '' }}
          </v-btn>
        </v-card-actions>
      </v-card>
    </v-dialog>

    <RecordFormDialogs
      v-model:discard-open="recordForm.discardOpen.value"
      v-model:delete-open="recordForm.deleteOpen.value"
      v-model:notice="recordForm.notice.value"
      :deleting="recordForm.deleting.value"
      :delete-message="`Delete the sales team &quot;${savedName}&quot;? This cannot be undone.`"
      @confirm-discard="recordForm.confirmDiscard"
      @confirm-delete="recordForm.erase(() => commercialApi.deleteSalesTeam(id!))"
    />
  </div>
</template>
