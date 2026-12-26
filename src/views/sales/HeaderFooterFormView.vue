<script setup lang="ts">
import { computed, onMounted, ref } from 'vue';
import { useRoute } from 'vue-router';
import type {
  CreateQuotationDocumentInput,
  QuotationDocumentType,
  QuotationTemplateDto,
} from '@nusa-erp/core-manifest';
import { salesApiService } from '@/features/sales/api/sales.service';
import { uploadSizeError } from '@/lib/upload';
import { useAuthStore } from '@/stores/auth';
import { useRecordForm } from '@/composables/useRecordForm';
import { useRecordTitle } from '@/composables/useRecordTitle';
import RecordHeader from '@/components/common/RecordHeader.vue';
import RecordFormDialogs from '@/components/common/RecordFormDialogs.vue';
import RecordFormBody from '@/components/common/RecordFormBody.vue';
import NumberField from '@/components/common/NumberField.vue';
import { INT_MAX } from '@/components/common/number-limits';
import LoadingState from '@/components/common/LoadingState.vue';
import EmptyState from '@/components/common/EmptyState.vue';

const LIST_PATH = '/sales/headers-footers';
const TYPE_OPTIONS: Array<{ title: string; value: QuotationDocumentType }> = [
  { title: 'Header', value: 'HEADER' },
  { title: 'Footer', value: 'FOOTER' },
];

const route = useRoute();
const auth = useAuthStore();
const id = computed(() => (route.params.id && route.params.id !== 'new' ? String(route.params.id) : undefined));
const isEdit = computed(() => Boolean(id.value));
const canManage = computed(() => auth.hasPermission('sales.manage'));

const form = ref({
  name: '',
  companyId: (auth.activeCompanyId ?? null) as string | null,
  documentType: 'HEADER' as QuotationDocumentType,
  sequence: 10 as number | null,
  isActive: true,
  addByDefault: false,
  fileName: null as string | null,
  mimeType: null as string | null,
  fileDataBase64: undefined as string | null | undefined,
  htmlContent: '',
  quotationTemplateIds: [] as string[],
});

const hasExistingPdf = ref(false);
const savedName = ref('');
const templates = ref<QuotationTemplateDto[]>([]);
const activeTab = ref<'content'>('content');
const loading = ref(true);
const loadError = ref<string | null>(null);
const showErrors = ref(false);
const pdfError = ref('');

const companyOptions = computed(() =>
  auth.companies.map((c) => ({ id: c.companyId, name: c.companyName })),
);

const errors = computed(() => ({
  name: form.value.name.trim() ? '' : 'Enter the document name',
  sequence: form.value.sequence === null || !Number.isInteger(form.value.sequence) || form.value.sequence < 0 ? 'Enter a whole number, 0 or more' : '',
}));
const shown = (key: keyof typeof errors.value) => (showErrors.value ? errors.value[key] : '');

const recordForm = useRecordForm(form, {
  listPath: LIST_PATH,
  recordPath: (rid) => `${LIST_PATH}/${rid}`,
  canManage,
  isEdit,
  save,
});

useRecordTitle(() => savedName.value, true);

function onPdfSelected(files: File | File[] | null) {
  const file = Array.isArray(files) ? files[0] : files;
  pdfError.value = (file && uploadSizeError(file)) || '';
  if (!file || pdfError.value) return;
  form.value.fileName = file.name;
  form.value.mimeType = file.type || 'application/pdf';
  if (!form.value.name.trim()) {
    form.value.name = file.name.replace(/\.pdf$/i, '');
  }
  const reader = new FileReader();
  reader.onload = () => {
    form.value.fileDataBase64 = typeof reader.result === 'string' ? reader.result : null;
    hasExistingPdf.value = true;
  };
  reader.readAsDataURL(file);
}

onMounted(async () => {
  try {
    const [tpls, doc] = await Promise.all([
      salesApiService.getQuotationTemplates().catch(() => [] as QuotationTemplateDto[]),
      id.value ? salesApiService.getHeaderFooterById(id.value) : Promise.resolve(null),
    ]);
    templates.value = tpls;
    if (doc) {
      savedName.value = doc.name;
      hasExistingPdf.value = doc.hasPdf;
      form.value = {
        name: doc.name,
        companyId: doc.companyId ?? null,
        documentType: doc.documentType,
        sequence: doc.sequence,
        isActive: doc.isActive,
        addByDefault: doc.addByDefault,
        fileName: doc.fileName,
        mimeType: doc.mimeType,
        fileDataBase64: undefined,
        htmlContent: doc.htmlContent ?? '',
        quotationTemplateIds: [...doc.quotationTemplateIds],
      };
      recordForm.markClean();
    }
  } catch (err) {
    loadError.value = err instanceof Error ? err.message : 'The header/footer could not be loaded';
  } finally {
    loading.value = false;
  }
});

async function save() {
  showErrors.value = true;
  if (Object.values(errors.value).some(Boolean)) return;

  const f = form.value;
  const payload: CreateQuotationDocumentInput = {
    name: f.name.trim(),
    companyId: f.companyId || null,
    documentType: f.documentType,
    sequence: f.sequence ?? 10,
    isActive: f.isActive,
    addByDefault: f.addByDefault,
    fileName: f.fileName,
    mimeType: f.mimeType,
    ...(f.fileDataBase64 !== undefined ? { fileDataBase64: f.fileDataBase64 } : {}),
    htmlContent: f.htmlContent.trim() || null,
    quotationTemplateIds: f.quotationTemplateIds,
  };

  await recordForm.commit(async () => {
    const saved = isEdit.value
      ? await salesApiService.updateHeaderFooter(id.value!, payload)
      : await salesApiService.createHeaderFooter(payload);
    savedName.value = saved.name;
    hasExistingPdf.value = saved.hasPdf;
    return { id: saved.id, title: saved.name };
  });
}
</script>

<template>
  <div class="wp-page pa-4 pa-md-6">
    <LoadingState v-if="loading" :rows="3" :columns="3" />
    <EmptyState v-else-if="loadError" icon="mdi-alert-circle-outline" title="The header/footer could not be loaded" :description="loadError" />

    <template v-else>
      <RecordHeader
        :title="isEdit ? savedName : 'New header / footer'"
        :subtitle="isEdit ? undefined : 'Attach a PDF cover page or footer banner to quotations and templates.'"
        :status="!form.isActive ? { label: 'Archived', color: 'var(--erp-text-secondary)', bg: 'var(--erp-surface-raised)' } : null"
        :actions="recordForm.actions.value"
      />

      <v-alert v-if="recordForm.error.value" type="error" variant="tonal" density="compact" class="mb-4" closable @click:close="recordForm.error.value = null">
        {{ recordForm.error.value }}
      </v-alert>

      <RecordFormBody :readonly="recordForm.readonly.value" @submit="save">
        <v-card variant="outlined">
          <div class="pa-4 pa-md-6">
            <h2 class="wp-section-title">Document details</h2>
            <v-row>
              <v-col cols="12" md="6">
                <v-row>
                  <v-col cols="12">
                    <v-text-field
                      v-model="form.name"
                      label="Name *"
                      placeholder="e.g. Company Profile Cover / Standard Footer"
                      variant="outlined"
                      density="comfortable"
                      maxlength="200"
                      hide-details="auto"
                      :error-messages="shown('name')"
                    />
                  </v-col>
                  <v-col cols="12">
                    <v-autocomplete
                      v-model="form.documentType"
                      :items="TYPE_OPTIONS"
                      label="Document type *"
                      variant="outlined"
                      density="comfortable"
                      hide-details="auto"
                    />
                  </v-col>
                  <v-col cols="12">
                    <v-file-input
                      v-if="!recordForm.readonly.value"
                      accept="application/pdf"
                      label="Upload PDF file"
                      :placeholder="form.fileName || 'Choose a .pdf document...'"
                      prepend-icon=""
                      prepend-inner-icon="mdi-file-pdf-box"
                      variant="outlined"
                      density="comfortable"
                      hide-details="auto"
                      :error-messages="pdfError"
                      @update:model-value="onPdfSelected"
                    />
                    <v-text-field
                      v-else
                      :model-value="form.fileName || (hasExistingPdf ? 'PDF uploaded' : 'No PDF uploaded')"
                      label="PDF document"
                      variant="outlined"
                      density="comfortable"
                      readonly
                      hide-details
                    />
                  </v-col>
                  <v-col cols="12" class="py-1">
                    <v-checkbox
                      v-model="form.addByDefault"
                      label="Add by default on new quotes"
                      color="primary"
                      density="compact"
                      hide-details
                    />
                  </v-col>
                </v-row>
              </v-col>

              <v-col cols="12" md="6">
                <v-row>
                  <v-col cols="12">
                    <v-autocomplete
                      v-model="form.quotationTemplateIds"
                      :items="templates"
                      item-title="name"
                      item-value="id"
                      label="Quotation templates"
                      placeholder="Link to quotation templates..."
                      multiple
                      chips
                      closable-chips
                      variant="outlined"
                      density="comfortable"
                      hide-details="auto"
                    />
                  </v-col>
                  <v-col cols="12">
                    <v-autocomplete
                      v-model="form.companyId"
                      :items="companyOptions"
                      item-title="name"
                      item-value="id"
                      label="Company"
                      placeholder="Visible to all"
                      clearable
                      variant="outlined"
                      density="comfortable"
                      hide-details="auto"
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
                </v-row>
              </v-col>
            </v-row>
          </div>

          <v-divider />

          <v-tabs v-model="activeTab" density="comfortable" color="primary" class="px-4">
            <v-tab value="content">Content &amp; Preview</v-tab>
          </v-tabs>
          <v-divider />

          <v-window v-model="activeTab" class="pa-4 pa-md-6">
            <v-window-item value="content">
              <div v-if="isEdit && hasExistingPdf" class="mb-4">
                <v-btn
                  variant="outlined"
                  color="primary"
                  size="small"
                  class="text-none"
                  prepend-icon="mdi-open-in-new"
                  :href="salesApiService.getHeaderFooterPdfUrl(id!)"
                  target="_blank"
                >
                  Open uploaded PDF ({{ form.fileName || 'document.pdf' }})
                </v-btn>
              </div>
              <v-textarea
                v-model="form.htmlContent"
                label="Header / footer text content (optional)"
                placeholder="Optional text or clause inserted when rendering quotes..."
                rows="4"
                variant="outlined"
                density="comfortable"
                hide-details="auto"
              />
            </v-window-item>
          </v-window>
        </v-card>
      </RecordFormBody>
    </template>

    <RecordFormDialogs
      v-model:discard-open="recordForm.discardOpen.value"
      v-model:delete-open="recordForm.deleteOpen.value"
      v-model:notice="recordForm.notice.value"
      :deleting="recordForm.deleting.value"
      :delete-message="`Delete header/footer &quot;${savedName}&quot;?`"
      @confirm-discard="recordForm.confirmDiscard"
      @confirm-delete="recordForm.erase(() => salesApiService.deleteHeaderFooter(id!))"
    />
  </div>
</template>
