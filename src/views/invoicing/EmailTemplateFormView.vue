<script setup lang="ts">
/** Email template form (Odoo "Email Templates"): text with placeholders, files sent along, owner and description. */
import { computed, onMounted, ref } from 'vue';
import { useRoute } from 'vue-router';
import type { FollowUpPartnerDto, MailTemplateAttachmentDto, MailTemplateDto } from '@nusa-erp/core-manifest';
import { mailTemplatesApi } from '@/features/collaboration/mail-templates.service';
import { analyticApiService } from '@/features/accounting/api/analytic.service';
import { formatDate, formatIdr } from '@/features/accounting/accounting.meta';
import { useAuthStore } from '@/stores/auth';
import { useRecordForm } from '@/composables/useRecordForm';
import { useRecordTitle } from '@/composables/useRecordTitle';
import RecordHeader, { type RecordAction } from '@/components/common/RecordHeader.vue';
import RecordFormDialogs from '@/components/common/RecordFormDialogs.vue';
import RecordFormBody from '@/components/common/RecordFormBody.vue';
import ConfirmDialog from '@/components/common/ConfirmDialog.vue';
import LoadingState from '@/components/common/LoadingState.vue';
import EmptyState from '@/components/common/EmptyState.vue';

const PLACEHOLDERS = ['partner', 'company', 'amount', 'invoices'].map((k) => `{{${k}}}`);
const APPLIES_TO: Record<string, string> = { 'res.partner': 'Contact', 'sales.order': 'Sales Order' };

const route = useRoute();
const auth = useAuthStore();
const id = computed(() => route.params.id as string | undefined);
const isEdit = computed(() => Boolean(id.value));
const canManage = computed(() => auth.hasPermission('invoicing.manage') || auth.hasPermission('accounting.followups.manage'));

// '' stands for "no owner": Vuetify treats null as nothing selected
const form = ref({ name: '', subject: '', body: '', description: '', ownerId: '' });
const saved = ref<MailTemplateDto | null>(null);
const users = ref<Array<{ id: string; fullName: string }>>([]);
const files = ref<MailTemplateAttachmentDto[]>([]);
const fileError = ref<string | null>(null);
const uploading = ref(false);
const fileInput = ref<HTMLInputElement | null>(null);
const activeTab = ref<'body' | 'options'>('body');
const loading = ref(true);
const loadError = ref<string | null>(null);
const showErrors = ref(false);
const resetOpen = ref(false);

const owners = computed(() => [{ id: '', fullName: 'Shared with all users' }, ...users.value]);
const errors = computed(() => ({
  name: form.value.name.trim() ? '' : 'Enter a template name',
  subject: form.value.subject.trim() ? '' : 'Enter a subject',
  body: form.value.body.trim() ? '' : 'Enter a message',
}));

const recordForm = useRecordForm(form, {
  listPath: '/invoicing/follow-up-levels',
  recordPath: (rid) => `/invoicing/email-templates/${rid}`,
  canManage,
  isEdit,
  save,
});

useRecordTitle(() => saved.value?.name ?? '', true);

function apply(t: MailTemplateDto) {
  saved.value = t;
  form.value = { name: t.name, subject: t.subject, body: t.body, description: t.description ?? '', ownerId: t.ownerId ?? '' };
  recordForm.markClean();
}

onMounted(async () => {
  try {
    users.value = (await analyticApiService.followUpOptions().catch(() => ({ users: [] }))).users;
    if (id.value) {
      apply(await mailTemplatesApi.getMailTemplateById(id.value));
      files.value = await mailTemplatesApi.getAttachments(id.value);
    }
  } catch (err) {
    loadError.value = err instanceof Error ? err.message : 'The email template could not be loaded';
  } finally {
    loading.value = false;
  }
});

async function save() {
  showErrors.value = true;
  if (Object.values(errors.value).some(Boolean)) {
    activeTab.value = 'body';
    return;
  }
  const f = form.value;
  const payload = { name: f.name.trim(), subject: f.subject.trim(), body: f.body.trim(), description: f.description.trim() || null, ownerId: f.ownerId || null };
  await recordForm.commit(async () => {
    const t = isEdit.value
      ? await mailTemplatesApi.updateMailTemplate(id.value!, payload)
      : await mailTemplatesApi.createMailTemplate({ ...payload, model: 'res.partner' });
    apply(t);
    return { id: t.id, title: t.name };
  });
}

async function reset() {
  resetOpen.value = false;
  await recordForm.commit(async () => {
    const t = await mailTemplatesApi.resetMailTemplate(id.value!);
    apply(t);
    return { id: t.id, title: t.name };
  });
}

// ---------------------------------------------------------------- files

async function attach(event: Event) {
  const input = event.target as HTMLInputElement;
  const file = input.files?.[0];
  input.value = '';
  if (!file) return;
  fileError.value = null;
  uploading.value = true;
  try {
    const fileData = await new Promise<string>((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => resolve(String(reader.result));
      reader.onerror = () => reject(new Error('The file could not be read'));
      reader.readAsDataURL(file);
    });
    files.value = [...files.value, await mailTemplatesApi.addAttachment(id.value!, { fileName: file.name, fileData, fileSize: file.size })];
  } catch (err) {
    fileError.value = err instanceof Error ? err.message : 'The file could not be attached';
  } finally {
    uploading.value = false;
  }
}

async function download(f: MailTemplateAttachmentDto) {
  fileError.value = null;
  try {
    const full = await mailTemplatesApi.getAttachment(id.value!, f.id);
    if (!full.fileData.startsWith('data:')) throw new Error('The file cannot be downloaded');
    const link = document.createElement('a');
    link.href = full.fileData;
    link.download = full.fileName;
    link.click();
  } catch (err) {
    fileError.value = err instanceof Error ? err.message : 'The file cannot be downloaded';
  }
}

async function removeFile(f: MailTemplateAttachmentDto) {
  fileError.value = null;
  try {
    await mailTemplatesApi.deleteAttachment(id.value!, f.id);
    files.value = files.value.filter((x) => x.id !== f.id);
  } catch (err) {
    fileError.value = err instanceof Error ? err.message : 'The file could not be removed';
  }
}

// ---------------------------------------------------------------- preview

const previewOpen = ref(false);
const customers = ref<FollowUpPartnerDto[]>([]);
const previewPartner = ref('');
const sample: Pick<FollowUpPartnerDto, 'partnerName' | 'overdueAmount' | 'invoices'> = {
  partnerName: 'PT Contoh Pelanggan',
  overdueAmount: 1500000,
  invoices: [{ id: '', documentNumber: 'INV/2026/0001', dueDate: new Date().toISOString(), daysOverdue: 15, amountDue: 1500000 }],
};
const previewChoices = computed(() => [{ partnerId: '', partnerName: 'Sample data' }, ...customers.value]);
const preview = computed(() => {
  const who = customers.value.find((c) => c.partnerId === previewPartner.value) ?? sample;
  const lines = who.invoices.map((i) => `- ${i.documentNumber}, jatuh tempo ${formatDate(i.dueDate)}, sisa ${formatIdr(String(i.amountDue))}`).join('\n');
  const fill = (text: string, invoices: string) =>
    text
      .replace(/{{partner}}/g, who.partnerName)
      .replace(/{{company}}/g, auth.activeCompany?.name ?? '')
      .replace(/{{amount}}/g, formatIdr(String(who.overdueAmount)))
      .replace(/{{invoices}}/g, invoices);
  return { subject: fill(form.value.subject, ''), body: fill(form.value.body, lines) };
});

async function openPreview() {
  previewPartner.value = '';
  previewOpen.value = true;
  customers.value = await analyticApiService.followUps().catch(() => []);
}

const actions = computed<RecordAction[]>(() => {
  const base = recordForm.actions.value;
  if (recordForm.editing.value) return base;
  const [edit, ...remove] = base;
  return [
    ...(edit ? [edit] : []),
    { id: 'preview', label: 'Preview', icon: 'mdi-eye-outline', onClick: () => void openPreview() },
    ...(canManage.value && saved.value?.canReset ? [{ id: 'reset', label: 'Reset Template', icon: 'mdi-backup-restore', onClick: () => (resetOpen.value = true) }] : []),
    ...remove,
  ];
});
</script>

<template>
  <div class="wp-page pa-4 pa-md-6">
    <LoadingState v-if="loading" :rows="3" :columns="2" />
    <EmptyState v-else-if="loadError" icon="mdi-alert-circle-outline" title="The email template could not be loaded" :description="loadError" />

    <template v-else>
      <RecordHeader :title="isEdit ? (saved?.name ?? '') : 'New email template'" :actions="actions" />

      <v-alert v-if="recordForm.error.value" type="error" variant="tonal" density="compact" class="mb-4" closable @click:close="recordForm.error.value = null">
        {{ recordForm.error.value }}
      </v-alert>

      <RecordFormBody :readonly="recordForm.readonly.value" @submit="save">
        <v-card variant="outlined" class="pa-4">
          <v-text-field v-model="form.name" label="Template Name *" maxlength="150" variant="outlined" class="name" :error-messages="showErrors ? errors.name : ''" />
          <div class="applies">
            <span class="wp-muted">Applies to</span>
            <span>{{ APPLIES_TO[saved?.model ?? 'res.partner'] ?? saved?.model }}</span>
          </div>
          <v-text-field v-model="form.subject" label="Subject *" maxlength="255" variant="outlined" density="compact" :error-messages="showErrors ? errors.subject : ''" />

          <v-tabs v-model="activeTab" density="comfortable" color="primary" class="mb-4">
            <v-tab value="body" class="text-none">Body</v-tab>
            <v-tab value="options" class="text-none">Options</v-tab>
          </v-tabs>

          <div v-show="activeTab === 'body'">
            <div v-if="!recordForm.readonly.value" class="placeholders">
              <span class="wp-muted">Insert:</span>
              <v-chip v-for="p in PLACEHOLDERS" :key="p" size="small" @click="form.body += p">{{ p }}</v-chip>
            </div>
            <v-textarea v-model="form.body" aria-label="Body" rows="10" auto-grow maxlength="10000" variant="outlined" density="compact" hide-details="auto" :error-messages="showErrors ? errors.body : ''" />
          </div>

          <div v-show="activeTab === 'options'" class="columns">
            <section aria-label="Attachments">
              <h2 class="wp-section-title">Attachments</h2>
              <v-alert v-if="fileError" type="error" variant="tonal" density="compact" class="mb-2" closable @click:close="fileError = null">{{ fileError }}</v-alert>
              <p v-if="!isEdit" class="wp-muted">Save the template first to add files.</p>
              <template v-else>
                <div class="files">
                  <v-chip v-for="f in files" :key="f.id" prepend-icon="mdi-paperclip" :closable="!recordForm.readonly.value" :close-label="`Remove ${f.fileName}`" @click="download(f)" @click:close="removeFile(f)">{{ f.fileName }}</v-chip>
                  <span v-if="!files.length" class="wp-muted">None</span>
                </div>
                <template v-if="!recordForm.readonly.value">
                  <v-btn variant="tonal" class="text-none mt-2" prepend-icon="mdi-paperclip" :loading="uploading" @click="fileInput?.click()">Attach file</v-btn>
                  <p class="wp-muted mt-1">Files are added and removed right away, without Save.</p>
                  <input ref="fileInput" type="file" hidden @change="attach" />
                </template>
              </template>
            </section>
            <section aria-label="Usage">
              <v-autocomplete v-model="form.ownerId" :items="owners" item-title="fullName" item-value="id" label="Owner" variant="outlined" density="compact" hide-details class="mb-3" />
              <v-textarea v-model="form.description" label="Template Description" placeholder="Describe when this template should be used" rows="2" auto-grow maxlength="255" variant="outlined" density="compact" hide-details />
            </section>
          </div>
        </v-card>
      </RecordFormBody>
    </template>

    <v-dialog v-model="previewOpen" max-width="720">
      <v-card title="Preview">
        <v-card-text>
          <v-select v-model="previewPartner" :items="previewChoices" item-title="partnerName" item-value="partnerId" label="Customer" variant="outlined" density="compact" />
          <p class="wp-muted">Subject</p>
          <p class="wp-strong mb-3">{{ preview.subject }}</p>
          <div class="preview-body">{{ preview.body }}</div>
          <div v-if="files.length" class="files mt-3">
            <v-chip v-for="f in files" :key="f.id" size="small" prepend-icon="mdi-paperclip">{{ f.fileName }}</v-chip>
          </div>
        </v-card-text>
        <v-card-actions>
          <v-btn variant="text" class="text-none" @click="previewOpen = false">Close</v-btn>
        </v-card-actions>
      </v-card>
    </v-dialog>

    <ConfirmDialog
      v-model="resetOpen"
      title="Reset template?"
      message="The subject and body go back to the text this template was created with. Your changes to them are lost."
      confirm-text="Reset Template"
      @confirm="reset"
    />

    <RecordFormDialogs
      v-model:discard-open="recordForm.discardOpen.value"
      v-model:delete-open="recordForm.deleteOpen.value"
      v-model:notice="recordForm.notice.value"
      :deleting="recordForm.deleting.value"
      :delete-message="`Delete the email template &quot;${saved?.name}&quot;? This cannot be undone.`"
      @confirm-discard="recordForm.confirmDiscard"
      @confirm-delete="recordForm.erase(() => mailTemplatesApi.deleteMailTemplate(id!))"
    />
  </div>
</template>

<style scoped>
.name :deep(input) {
  font-size: 22px;
  font-weight: 600;
}
.applies {
  display: flex;
  gap: 12px;
  margin-bottom: 16px;
}
.placeholders,
.files {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 8px;
}
.placeholders {
  margin-bottom: 8px;
}
.columns {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(320px, 1fr));
  gap: 16px 24px;
  align-items: start;
}
.preview-body {
  white-space: pre-wrap;
}
</style>
