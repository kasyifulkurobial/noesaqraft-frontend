<script setup lang="ts">
import { ref, watch } from 'vue';
import type { InvoiceDetailDto } from '@nusa-erp/core-manifest';
import { contactsApiService } from '@/features/contacts/contacts.service';
import { useAuthStore } from '@/stores/auth';
import { invoicingApi } from '../api/invoicing.service';
import { formatIdr } from '../invoicing.meta';

/** Emails a posted invoice or credit note to the customer; the text is in Indonesian like the printed document */
const props = defineProps<{ modelValue: boolean; document: InvoiceDetailDto }>();
const emit = defineEmits<{ 'update:modelValue': [value: boolean]; sent: [email: string] }>();

const auth = useAuthStore();
const recipientEmail = ref('');
const recipientName = ref('');
const subject = ref('');
const bodyText = ref('');
const attachPdf = ref(true);
const sending = ref(false);
const error = ref<string | null>(null);

watch(
  () => props.modelValue,
  async (open) => {
    if (!open) return;
    const d = props.document;
    const kind = d.documentType === 'CUSTOMER_CREDIT_NOTE' ? 'nota kredit' : 'faktur';
    const due = Number(d.amountDue) > 0 && kind === 'faktur' ? `\nSisa tagihan: ${formatIdr(d.amountDue)}${d.dueDate ? `, jatuh tempo ${new Date(d.dueDate).toLocaleDateString('id-ID', { day: 'numeric', month: 'long', year: 'numeric' })}` : ''}` : '';
    error.value = null;
    attachPdf.value = true;
    recipientEmail.value = '';
    recipientName.value = d.partnerName;
    subject.value = `${kind === 'faktur' ? 'Faktur' : 'Nota Kredit'} ${d.documentNumber} - ${auth.activeCompany?.name ?? ''}`;
    bodyText.value = `Kepada Yth. ${d.partnerName},\n\nTerlampir kami sampaikan ${kind} nomor ${d.documentNumber}.\n\nTotal: ${formatIdr(d.totalAmount)}${due}\n\nTerima kasih atas kerja sama Anda.\n\nSalam hormat,\n${auth.activeCompany?.name ?? ''}`;
    const contact = await contactsApiService.getContactById(d.partnerId).catch(() => null);
    if (!recipientEmail.value) recipientEmail.value = contact?.email ?? '';
  },
);

async function send() {
  if (!recipientEmail.value.trim() || !subject.value.trim() || !bodyText.value.trim()) return void (error.value = 'Fill in the recipient, the subject and the message');
  sending.value = true;
  error.value = null;
  try {
    await invoicingApi.sendInvoice(props.document.id, {
      recipientEmail: recipientEmail.value.trim(),
      recipientName: recipientName.value.trim() || undefined,
      subject: subject.value.trim(),
      bodyText: bodyText.value,
      attachPdf: attachPdf.value,
    });
    emit('sent', recipientEmail.value.trim());
    emit('update:modelValue', false);
  } catch (err) {
    error.value = err instanceof Error ? err.message : 'The email could not be sent';
  } finally {
    sending.value = false;
  }
}
</script>

<template>
  <v-dialog :model-value="modelValue" max-width="600" persistent scrollable @update:model-value="emit('update:modelValue', $event)" @keydown.esc="!sending && emit('update:modelValue', false)">
    <v-card class="dialog-card" rounded="lg">
      <v-card-title class="dialog-title">Send {{ document.documentNumber }}</v-card-title>
      <v-card-text>
        <v-alert v-if="error" type="error" variant="tonal" density="compact" class="mb-3">{{ error }}</v-alert>
        <div class="grid">
          <v-text-field v-model="recipientEmail" type="email" label="To *" placeholder="customer@example.com" maxlength="255" density="comfortable" variant="outlined" hide-details />
          <v-text-field v-model="recipientName" label="Name" maxlength="255" density="comfortable" variant="outlined" hide-details />
        </div>
        <v-text-field v-model="subject" label="Subject *" maxlength="255" density="comfortable" variant="outlined" hide-details class="mt-3" />
        <v-textarea v-model="bodyText" label="Message *" rows="9" maxlength="5000" density="comfortable" variant="outlined" hide-details class="mt-3" />
        <v-checkbox v-model="attachPdf" label="Attach the PDF" color="primary" density="compact" hide-details class="mt-1" />
      </v-card-text>
      <v-card-actions>
        <v-spacer />
        <v-btn variant="text" class="text-none" :disabled="sending" @click="emit('update:modelValue', false)">Discard</v-btn>
        <v-btn color="primary" variant="flat" class="text-none" prepend-icon="mdi-send-outline" :loading="sending" @click="send">Send</v-btn>
      </v-card-actions>
    </v-card>
  </v-dialog>
</template>

<style scoped>
.dialog-card {
  border: 1px solid var(--erp-border);
  padding: 8px;
}

.dialog-title {
  font-size: 16px;
  font-weight: 600;
  color: var(--erp-text-primary);
}

.grid {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(220px, 1fr));
  gap: 12px;
}
</style>
