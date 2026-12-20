<script setup lang="ts">
import { computed } from 'vue';
import ConfirmDialog from '@/components/common/ConfirmDialog.vue';
import { useSalesStore } from '@/stores/sales';
import { useAuthStore } from '@/stores/auth';
import { creditLimitDialogMessage } from '@/features/sales/credit-limit';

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
const message = computed(() => creditLimitDialogMessage(sales.creditBlock?.message ?? '', canOverride.value, 'Confirm anyway'));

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
