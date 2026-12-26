<script setup lang="ts">
import { computed, onMounted, ref } from 'vue';
import { useRoute } from 'vue-router';
import type { DunningLevelDto, FollowUpOptionsDto } from '@nusa-erp/core-manifest';
import { analyticApiService } from '@/features/accounting/api/analytic.service';
import { useAuthStore } from '@/stores/auth';
import { useRecordForm } from '@/composables/useRecordForm';
import { useRecordTitle } from '@/composables/useRecordTitle';
import { useRouteTab } from '@/composables/useRouteTab';
import RecordHeader, { type RecordAction } from '@/components/common/RecordHeader.vue';
import RecordFormDialogs from '@/components/common/RecordFormDialogs.vue';
import RecordFormBody from '@/components/common/RecordFormBody.vue';
import LoadingState from '@/components/common/LoadingState.vue';
import EmptyState from '@/components/common/EmptyState.vue';
import EmailTemplatePicker from './EmailTemplatePicker.vue';

const LIST_PATH = '/invoicing/follow-up-levels';
/** What a template made from here starts with. Reminders are Indonesian. */
const NEW_TEMPLATE = {
  subject: 'Pengingat pembayaran faktur jatuh tempo',
  body: 'Yth. {{partner}},\n\nKami mengingatkan bahwa faktur berikut telah melewati jatuh tempo dengan total {{amount}}:\n\n{{invoices}}\n\nTerima kasih.\n\nHormat kami,\n{{company}}',
};

const route = useRoute();
const openRoute = useRouteTab();
const auth = useAuthStore();
const id = computed(() => route.params.id as string | undefined);
const isEdit = computed(() => Boolean(id.value));
const canManage = computed(() => auth.hasPermission('invoicing.manage') || auth.hasPermission('accounting.followups.manage'));

const form = ref({
  name: '',
  delayDays: 15 as number | null,
  sendEmail: true,
  printLetter: true,
  isAutomatic: false,
  attachInvoices: false,
  followerIds: [] as string[],
  mailTemplateId: null as string | null,
  createActivity: false,
  activityTypeId: null as string | null,
  activityUserId: '' as string,
  activitySummary: '',
  activityNote: '',
});
const saved = ref<DunningLevelDto | null>(null);
const options = ref<FollowUpOptionsDto>({ users: [], activityTypes: [] });
const activeTab = ref<'notification' | 'activity'>('notification');
const loading = ref(true);
const loadError = ref<string | null>(null);
const showErrors = ref(false);

const errors = computed(() => ({
  name: form.value.name.trim() ? '' : 'Enter a description',
  delayDays: form.value.delayDays !== null && Number.isInteger(form.value.delayDays) && form.value.delayDays >= 0 && form.value.delayDays <= 3650 ? '' : 'Enter a whole number of days, 0 to 3650',
  mailTemplateId: form.value.sendEmail && !form.value.mailTemplateId ? 'Choose an email template' : '',
  activityTypeId: form.value.createActivity && !form.value.activityTypeId ? 'Choose the activity type' : '',
}));

// '' stands for "no fixed user": Vuetify treats null as nothing selected
const responsibleOptions = computed(() => [{ id: '', fullName: 'Salesperson of the invoice' }, ...options.value.users]);

const recordForm = useRecordForm(form, {
  listPath: LIST_PATH,
  recordPath: (rid) => `${LIST_PATH}/${rid}`,
  canManage,
  isEdit,
  save,
});

useRecordTitle(() => saved.value?.name ?? '', true);

function fill(l: DunningLevelDto) {
  form.value = {
    name: l.name,
    delayDays: l.delayDays,
    sendEmail: l.sendEmail,
    printLetter: l.printLetter,
    isAutomatic: l.isAutomatic,
    attachInvoices: l.attachInvoices,
    followerIds: [...l.followerIds],
    mailTemplateId: l.mailTemplateId,
    createActivity: l.createActivity,
    activityTypeId: l.activityTypeId,
    activityUserId: l.activityUserId ?? '',
    activitySummary: l.activitySummary ?? '',
    activityNote: l.activityNote ?? '',
  };
}

function apply(l: DunningLevelDto) {
  saved.value = l;
  fill(l);
  recordForm.markClean();
}

async function find(levelId: string) {
  const level = (await analyticApiService.levels()).find((l) => l.id === levelId);
  if (!level) throw new Error('The follow-up level was not found');
  return level;
}

onMounted(async () => {
  try {
    options.value = await analyticApiService.followUpOptions();
    if (id.value) apply(await find(id.value));
    else if (route.query.duplicate) {
      const source = await find(String(route.query.duplicate));
      // Two levels cannot share a number of days: the copy asks for its own
      fill({ ...source, name: `${source.name} (copy)` });
      form.value.delayDays = null;
    }
  } catch (err) {
    loadError.value = err instanceof Error ? err.message : 'The follow-up level could not be loaded';
  } finally {
    loading.value = false;
  }
});

const isArchived = computed(() => saved.value?.isActive === false);
const archivedChip = { label: 'Archived', color: 'var(--erp-status-error)', bg: 'var(--erp-status-error-bg)' };

async function toggleArchive() {
  const current = saved.value!;
  await recordForm.commit(async () => {
    apply(await analyticApiService.updateLevel(current.id, { isActive: !current.isActive }));
    return { id: current.id, title: current.name };
  });
}

// Read mode of an existing record: Archive and Duplicate join Edit and Delete (RecordHeader puts them under "More")
const actions = computed<RecordAction[]>(() => {
  const base = recordForm.actions.value;
  if (!isEdit.value || recordForm.editing.value || !base.length) return base;
  const [edit, ...remove] = base;
  return [
    edit!,
    { id: 'archive', label: isArchived.value ? 'Unarchive' : 'Archive', icon: isArchived.value ? 'mdi-archive-arrow-up-outline' : 'mdi-archive-outline', secondary: true, onClick: toggleArchive },
    { id: 'duplicate', label: 'Duplicate', icon: 'mdi-content-copy', secondary: true, onClick: () => void openRoute(`${LIST_PATH}/new?duplicate=${id.value}`, 'New follow-up level') },
    ...remove,
  ];
});

/** As in Odoo, an edited level is saved before leaving for the template */
async function openTemplate(templateId: string, name: string) {
  if (recordForm.editing.value && recordForm.isDirty.value) {
    await save();
    if (recordForm.editing.value) return;
  }
  void openRoute(`/invoicing/email-templates/${templateId}`, name);
}

async function save() {
  showErrors.value = true;
  const e = errors.value;
  if (Object.values(e).some(Boolean)) {
    activeTab.value = e.mailTemplateId ? 'notification' : e.activityTypeId ? 'activity' : activeTab.value;
    return;
  }
  const f = form.value;
  const payload = {
    ...f,
    name: f.name.trim(),
    delayDays: f.delayDays!,
    activityUserId: f.activityUserId || null,
    activitySummary: f.activitySummary.trim() || null,
    activityNote: f.activityNote.trim() || null,
  };
  await recordForm.commit(async () => {
    const l = isEdit.value ? await analyticApiService.updateLevel(id.value!, payload) : await analyticApiService.createLevel(payload);
    apply(l);
    return { id: l.id, title: l.name };
  });
}
</script>

<template>
  <div class="wp-page pa-4 pa-md-6">
    <LoadingState v-if="loading" :rows="3" :columns="2" />
    <EmptyState v-else-if="loadError" icon="mdi-alert-circle-outline" title="The follow-up level could not be loaded" :description="loadError" />

    <template v-else>
      <RecordHeader :title="isEdit ? (saved?.name ?? '') : 'New follow-up level'" :status="isArchived ? archivedChip : null" :actions="actions" />

      <v-alert v-if="recordForm.error.value" type="error" variant="tonal" density="compact" class="mb-4" closable @click:close="recordForm.error.value = null">
        {{ recordForm.error.value }}
      </v-alert>

      <RecordFormBody :readonly="recordForm.readonly.value" @submit="save">
        <v-card variant="outlined" class="pa-4">
          <v-text-field v-model="form.name" label="Description *" placeholder="e.g. 15 days" maxlength="80" variant="outlined" class="name" :error-messages="showErrors ? errors.name : ''" />
          <div class="remind">
            <span>Remind</span>
            <v-text-field v-model.number="form.delayDays" type="number" min="0" step="1" aria-label="Days after due date" variant="outlined" density="compact" hide-details="auto" class="days" :error-messages="showErrors ? errors.delayDays : ''" />
            <span>days after due date</span>
          </div>

          <v-tabs v-model="activeTab" density="comfortable" color="primary" class="mt-2 mb-4">
            <v-tab value="notification" class="text-none">Notification</v-tab>
            <v-tab value="activity" class="text-none">Activity</v-tab>
          </v-tabs>

          <div v-show="activeTab === 'notification'">
            <div class="columns">
              <section aria-label="Actions">
                <h2 class="wp-section-title">Actions</h2>
                <div class="email-row">
                  <v-checkbox v-model="form.sendEmail" label="Email" color="primary" density="compact" hide-details class="flex-grow-0" />
                  <EmailTemplatePicker
                    v-if="form.sendEmail"
                    v-model="form.mailTemplateId"
                    :name="saved?.mailTemplateName"
                    :readonly="recordForm.readonly.value"
                    :error="showErrors ? errors.mailTemplateId : ''"
                    :defaults="NEW_TEMPLATE"
                    @open="openTemplate"
                  />
                </div>
                <v-checkbox :model-value="false" label="SMS (no SMS service connected)" density="compact" hide-details disabled />
                <v-checkbox v-model="form.printLetter" label="Letter (PDF)" color="primary" density="compact" hide-details />
              </section>
              <section aria-label="Options">
                <h2 class="wp-section-title">Options</h2>
                <v-checkbox v-model="form.isAutomatic" label="Automatic: send without anyone clicking" color="primary" density="compact" hide-details />
                <!-- Both belong to the email: without it there is nothing to attach to or copy -->
                <template v-if="form.sendEmail">
                  <v-checkbox v-model="form.attachInvoices" label="Attach invoices" color="primary" density="compact" hide-details />
                  <v-autocomplete
                    v-model="form.followerIds"
                    :items="options.users"
                    item-title="fullName"
                    item-value="id"
                    label="Add followers (get a copy of the email)"
                    multiple
                    chips
                    closable-chips
                    variant="outlined"
                    density="compact"
                    hide-details
                    class="mt-2"
                  />
                </template>
              </section>
            </div>
          </div>

          <div v-show="activeTab === 'activity'">
            <v-checkbox v-model="form.createActivity" label="Schedule activity" color="primary" density="compact" hide-details />
            <template v-if="form.createActivity">
              <div class="columns mt-3">
                <v-autocomplete v-model="form.activityUserId" :items="responsibleOptions" item-title="fullName" item-value="id" label="Responsible" variant="outlined" density="compact" hide-details />
                <v-select v-model="form.activityTypeId" :items="options.activityTypes" item-title="name" item-value="id" label="Activity type *" variant="outlined" density="compact" hide-details="auto" :error-messages="showErrors ? errors.activityTypeId : ''" />
              </div>
              <v-text-field v-model="form.activitySummary" label="Summary" maxlength="200" variant="outlined" density="compact" hide-details class="mt-3" />
              <v-textarea v-model="form.activityNote" label="Activity notes" rows="3" auto-grow maxlength="5000" variant="outlined" density="compact" hide-details class="mt-3" />
            </template>
          </div>
        </v-card>
      </RecordFormBody>
    </template>

    <RecordFormDialogs
      v-model:discard-open="recordForm.discardOpen.value"
      v-model:delete-open="recordForm.deleteOpen.value"
      v-model:notice="recordForm.notice.value"
      :deleting="recordForm.deleting.value"
      :delete-message="`Delete the follow-up level &quot;${saved?.name}&quot;? This cannot be undone.`"
      @confirm-discard="recordForm.confirmDiscard"
      @confirm-delete="recordForm.erase(() => analyticApiService.deleteLevel(id!))"
    />
  </div>
</template>

<style scoped>
.name :deep(input) {
  font-size: 22px;
  font-weight: 600;
}
.remind {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 8px;
}
.remind .days {
  flex: 0 0 120px;
}
.email-row {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 8px 32px;
  min-height: 48px;
}
.columns {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(320px, 1fr));
  gap: 8px 24px;
  align-items: start;
}
</style>
