<script setup lang="ts">
import { computed } from 'vue';
import ConfirmDialog from '@/components/common/ConfirmDialog.vue';
import { useSalesStore } from '@/stores/sales';
import { useAuthStore } from '@/stores/auth';

/** Shown when the credit limit of the customer refused to confirm an order; those with sales.credit.override may confirm anyway. */
const emit = defineEmits<{ (e: 'confirmed'): void }>();
const sales = useSalesStore();
const auth = useAuthStore();

const canOverride = computed(() => auth.hasPermission('sales.credit.override'));
const open = computed({
  get: () => sales.creditBlock !== null,
  set: (value: boolean) => {
    if (!value) sales.creditBlock = null;
  },
});
/** The refusal ends with advice for those who cannot override: the dialog says its own */
const reason = computed(() => (sales.creditBlock?.message ?? '').split(' Ask someone')[0]?.replace(/^Credit limit exceeded:\s*/, '') ?? '');
const message = computed(() =>
  canOverride.value
    ? `${reason.value} Confirm anyway? The override is recorded in the audit log.`
    : `${reason.value} Ask someone with the permission to override the credit limit, or settle part of the receivable first.`,
);

async function onConfirm() {
  const block = sales.creditBlock;
  if (!block || !canOverride.value) {
    open.value = false;
    return;
  }
  try {
    await sales.confirmOrder(block.orderId, true);
    sales.creditBlock = null;
    emit('confirmed');
  } catch {
    // The store keeps the error
  }
}
</script>

<template>
  <ConfirmDialog
    v-model="open"
    title="Credit limit exceeded"
    :message="message"
    :confirm-text="'Confirm anyway'"
    :cancel-text="canOverride ? 'Cancel' : 'Close'"
    :hide-confirm="!canOverride"
    color="warning"
    icon="mdi-credit-card-off-outline"
    :loading="sales.isLoading"
    @confirm="onConfirm"
  />
</template>
