<script setup lang="ts">
import { computed, onMounted, ref } from 'vue';
import { useRoute } from 'vue-router';
import { commercialApi } from '@/features/commercial/api';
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

const MAX_TARGET = 9_999_999_999_999;

const route = useRoute();
const auth = useAuthStore();
const base = route.path.startsWith('/crm') ? '/crm/sales-teams' : '/sales/teams';
const id = computed(() => route.params.id as string | undefined);
const isEdit = computed(() => Boolean(id.value));
const canManage = computed(() => auth.hasPermission('sales.manage') || auth.hasPermission('crm.manage'));

const form = ref({
  name: '',
  leaderId: null as string | null,
  invoicingTarget: 0 as number | null,
  sequence: 10 as number | null,
  isActive: true,
  memberIds: [] as string[],
});
const users = ref<Array<{ id: string; fullName: string }>>([]);
const savedName = ref('');
const loading = ref(true);
const loadError = ref<string | null>(null);
const showErrors = ref(false);

const errors = computed(() => {
  const f = form.value;
  const name = f.name.trim();
  return {
    name: !name ? 'Enter the team name' : name.length > 120 ? 'The name can have at most 120 characters' : '',
    invoicingTarget:
      f.invoicingTarget === null ? 'Enter a target (0 for none)' : f.invoicingTarget < 0 || f.invoicingTarget > MAX_TARGET ? 'The target must be between 0 and 9.999.999.999.999' : '',
    sequence: f.sequence === null || !Number.isInteger(f.sequence) || f.sequence < 0 ? 'Enter a whole number, 0 or more' : '',
  };
});
const shown = (key: keyof typeof errors.value) => (showErrors.value ? errors.value[key] : '');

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
      form.value = {
        name: team.name,
        leaderId: team.leaderId,
        invoicingTarget: Math.round(parseFloat(team.invoicingTarget) || 0),
        sequence: team.sequence,
        isActive: team.isActive,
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
  const payload = {
    name: f.name.trim(),
    leaderId: f.leaderId,
    invoicingTarget: f.invoicingTarget ?? 0,
    sequence: f.sequence ?? 0,
    isActive: f.isActive,
    memberIds: f.memberIds,
  };
  await recordForm.commit(async () => {
    const saved = isEdit.value ? await commercialApi.updateSalesTeam(id.value!, payload) : await commercialApi.createSalesTeam(payload);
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
        :subtitle="isEdit ? undefined : 'Set the leader, the monthly invoicing target and the members of the team.'"
        :actions="recordForm.actions.value"
      />

      <v-alert v-if="recordForm.error.value" type="error" variant="tonal" density="compact" class="mb-4" closable @click:close="recordForm.error.value = null">
        {{ recordForm.error.value }}
      </v-alert>

      <RecordFormBody :readonly="recordForm.readonly.value" @submit="save">
        <v-card variant="outlined" class="pa-4 mb-4">
          <h2 class="wp-section-title">Team details</h2>
          <div class="wp-form-grid">
            <v-text-field
              v-model="form.name"
              label="Team name *"
              placeholder="e.g. Inbound sales, Enterprise B2B"
              variant="outlined"
              density="comfortable"
              maxlength="120"
              :error-messages="shown('name')"
            />
            <v-select
              v-model="form.leaderId"
              :items="users"
              item-title="fullName"
              item-value="id"
              label="Team leader"
              variant="outlined"
              density="comfortable"
              clearable
            />
            <MoneyField
              v-model="form.invoicingTarget"
              label="Monthly invoicing target"
              variant="outlined"
              density="comfortable"
              :error-messages="shown('invoicingTarget')"
            />
            <NumberField v-model="form.sequence" label="Sequence" integer nullable :min="0" :max="INT_MAX" :error-messages="shown('sequence')" />
            <v-switch v-model="form.isActive" label="Active" color="primary" density="comfortable" hide-details />
          </div>
        </v-card>

        <v-card variant="outlined" class="pa-4 mb-4">
          <h2 class="wp-section-title">Team members</h2>
          <p class="wp-hint mb-3">Active company users who belong to this team.</p>
          <v-select
            v-model="form.memberIds"
            :items="users"
            item-title="fullName"
            item-value="id"
            label="Members"
            multiple
            chips
            closable-chips
            variant="outlined"
            density="comfortable"
          />
        </v-card>
      </RecordFormBody>
    </template>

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
