<script setup lang="ts">
import { computed, ref, watch } from 'vue';
import type { ContactDetailDto, FollowUpPartnerDto } from '@nusa-erp/core-manifest';
import ConfirmDialog from '@/components/common/ConfirmDialog.vue';
import ToneChip from '@/components/common/ToneChip.vue';
import { analyticApiService } from '@/features/accounting/api/analytic.service';
import { formatIdr } from '@/features/invoicing/invoicing.meta';
import { todayIso } from '@/lib/date';
import { useAuthStore } from '@/stores/auth';

/** Whether a reminder is due for the overdue invoices of the contact, and the button that sends it */
const props = defineProps<{ contact: ContactDetailDto }>();
const auth = useAuthStore();
const canSend = computed(() => auth.hasPermission('invoicing.manage') || auth.hasPermission('accounting.followups.manage'));

/** null = nothing overdue; undefined = not known (still loading, or no access to the balances) */
const row = ref<FollowUpPartnerDto | null>();
const confirmOpen = ref(false);
const sending = ref(false);
const message = ref<{ type: 'success' | 'error'; text: string } | null>(null);

async function load() {
  const { id, name } = props.contact;
  try {
    const found = (await analyticApiService.followUps(name)).find((r) => r.partnerId === id) ?? null;
    if (props.contact.id === id) row.value = found;
  } catch {
    row.value = undefined;
  }
}
watch(() => props.contact.id, () => {
  row.value = undefined;
  message.value = null;
  void load();
}, { immediate: true });

/** The level was already sent for the invoices that are overdue now, or a later day was agreed */
const waiting = computed(() => {
  const r = row.value;
  if (!r) return false;
  const reminded = r.lastReminder?.levelName === r.suggestedLevel?.name && (r.lastReminder?.sentAt ?? '') >= (r.invoices[0]?.dueDate ?? '');
  return reminded || (props.contact.nextFollowUpDate?.slice(0, 10) ?? '') > todayIso();
});
const tone = computed(() => {
  if (!row.value) return { label: 'No action needed', color: 'var(--erp-status-success)', bg: 'var(--erp-status-success-bg)' };
  if (!row.value.suggestedLevel || waiting.value) return { label: 'With overdue invoices', color: 'var(--erp-status-warning)', bg: 'var(--erp-status-warning-bg)' };
  return { label: 'In need of action', color: 'var(--erp-status-error)', bg: 'var(--erp-status-error-bg)' };
});
const blocked = computed(() => {
  if (!row.value?.suggestedLevel) return 'No follow-up level is reached yet';
  return row.value.email ? '' : 'Add an email address to the contact to send a reminder';
});

async function send() {
  sending.value = true;
  try {
    const log = await analyticApiService.sendFollowUp(props.contact.id, {});
    message.value = { type: 'success', text: `Reminder "${log.levelName}" sent to ${log.recipientEmail}.` };
    await load();
  } catch (err) {
    message.value = { type: 'error', text: err instanceof Error ? err.message : 'The reminder could not be sent' };
  } finally {
    sending.value = false;
    confirmOpen.value = false;
  }
}
</script>

<template>
  <div v-if="row !== undefined">
    <div class="line">
      <span class="label">Follow-up status</span>
      <ToneChip :tone="tone" />
      <v-btn v-if="row && canSend" variant="outlined" size="small" class="text-none" prepend-icon="mdi-send-outline" :disabled="Boolean(blocked)" @click="confirmOpen = true">Send</v-btn>
    </div>
    <p v-if="row" class="wp-hint">{{ row.invoiceCount }} overdue, {{ formatIdr(row.overdueAmount) }}, the oldest {{ row.oldestDaysOverdue }} days late.{{ canSend && blocked ? ` ${blocked}.` : '' }}</p>
    <v-alert v-if="message" :type="message.type" variant="tonal" density="compact" class="mt-2">{{ message.text }}</v-alert>
    <ConfirmDialog
      v-model="confirmOpen"
      title="Send this reminder?"
      :message="`${contact.name} will receive the ${row?.suggestedLevel?.name} reminder at ${row?.email}.`"
      confirm-text="Send"
      icon="mdi-send-outline"
      :loading="sending"
      @confirm="send"
    />
  </div>
</template>

<style scoped>
.line {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 8px 12px;
}

.line + .wp-hint {
  margin-top: 8px;
}

.label {
  font-size: 14px;
  color: var(--erp-text-secondary);
}
</style>
