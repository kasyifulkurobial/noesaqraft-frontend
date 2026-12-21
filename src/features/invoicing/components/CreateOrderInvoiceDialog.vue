<script setup lang="ts">
import { computed, ref, watch } from 'vue';
import type { SalesInvoiceKind } from '@nusa-erp/core-manifest';
import { useModuleRegistryStore } from '@/stores/moduleRegistry';
import { invoicingApi } from '../api/invoicing.service';
import { useInvoicingNavigation } from '../composables/useInvoicingNavigation';
import { formatIdr, newKey } from '../invoicing.meta';

/** Compact options dialog; the created draft opens in the full-page invoice form. */
const props = defineProps<{ modelValue: boolean; kind: 'sales' | 'purchase'; orderId: string; orderTotal: string }>();
const emit = defineEmits<{ (e: 'update:modelValue', value: boolean): void; (e: 'created'): void }>();

const registry = useModuleRegistryStore();
const nav = useInvoicingNavigation();
const invoiceKind = ref<SalesInvoiceKind>('REGULAR');
const basis = ref<'ORDERED' | 'SHIPPED'>('ORDERED');
const percent = ref<number | null>(30);
const amount = ref<number | null>(null);
const saving = ref(false);
const error = ref<string | null>(null);
let requestKey = newKey();

const inventoryInstalled = computed(() => registry.isModuleInstalled('inventory'));

/**
 * Without Inventory every line is billed as ordered. With it the server bills goods by their own product policy
 * (delivered or received quantity, otherwise ordered), unless "all goods" asks for the delivered or received quantity.
 */
const basisItems = computed(() => {
  const sales = props.kind === 'sales';
  if (!inventoryInstalled.value) return [{ value: 'ORDERED', title: 'Ordered quantity' }];
  return [
    { value: 'ORDERED', title: `As set on each product (${sales ? 'delivered or ordered' : 'received or ordered'})` },
    { value: 'SHIPPED', title: `${sales ? 'Delivered' : 'Received'} quantity of all goods` },
  ];
});
const basisHint = computed(() => {
  const sales = props.kind === 'sales';
  if (!inventoryInstalled.value) return 'Install Inventory to bill goods by what was delivered or received.';
  return basis.value === 'ORDERED'
    ? `Goods whose product policy is ${sales ? 'delivered' : 'received'} quantities are billed as ${sales ? 'delivered' : 'received'}, all other lines as ordered.`
    : `All goods are billed as ${sales ? 'delivered' : 'received'}; services stay as ordered.`;
});
const preview = computed(() =>
  invoiceKind.value === 'DOWN_PAYMENT_PERCENT' && percent.value ? (Number(props.orderTotal) * percent.value) / 100 : amount.value ?? 0,
);

watch(
  () => props.modelValue,
  (open) => {
    if (!open) return;
    requestKey = newKey();
    error.value = null;
  },
);

async function submit() {
  error.value = null;
  saving.value = true;
  try {
    const res =
      props.kind === 'sales'
        ? await invoicingApi.invoiceSalesOrder(props.orderId, {
            kind: invoiceKind.value,
            basis: basis.value === 'SHIPPED' ? 'DELIVERED' : 'ORDERED',
            ...(invoiceKind.value === 'DOWN_PAYMENT_PERCENT' ? { percent: percent.value ?? undefined } : {}),
            ...(invoiceKind.value === 'DOWN_PAYMENT_FIXED' ? { amount: amount.value ?? undefined } : {}),
            requestKey,
          })
        : await invoicingApi.billPurchaseOrder(props.orderId, { basis: basis.value === 'SHIPPED' ? 'RECEIVED' : 'ORDERED', requestKey });
    emit('created');
    emit('update:modelValue', false);
    nav.editInvoice(res.invoice);
  } catch (err) {
    error.value = err instanceof Error ? err.message : 'The draft could not be created';
  } finally {
    saving.value = false;
  }
}
</script>

<template>
  <v-dialog :model-value="modelValue" max-width="500" persistent @update:model-value="emit('update:modelValue', $event)">
    <v-card class="dialog-card" rounded="lg">
      <v-card-title class="dialog-title">{{ kind === 'sales' ? 'Create invoice from order' : 'Create vendor bill from order' }}</v-card-title>
      <v-card-text>
        <v-alert v-if="error" type="error" variant="tonal" density="compact" class="mb-3">{{ error }}</v-alert>
        <v-radio-group v-if="kind === 'sales'" v-model="invoiceKind" density="compact" hide-details class="mb-2">
          <v-radio value="REGULAR" label="Regular invoice (remaining quantities, posted down payments are deducted automatically)" />
          <v-radio value="DOWN_PAYMENT_PERCENT" label="Down payment: percentage of the order total" />
          <v-radio value="DOWN_PAYMENT_FIXED" label="Down payment: fixed amount" />
        </v-radio-group>

        <v-text-field
          v-if="kind === 'sales' && invoiceKind === 'DOWN_PAYMENT_PERCENT'"
          v-model.number="percent"
          type="number"
          min="0.01"
          max="100"
          suffix="%"
          label="Percentage"
          density="comfortable"
          variant="outlined"
          :hint="`Order total ${formatIdr(orderTotal)} → down payment ${formatIdr(preview)}`"
          persistent-hint
        />
        <v-text-field
          v-if="kind === 'sales' && invoiceKind === 'DOWN_PAYMENT_FIXED'"
          v-model.number="amount"
          type="number"
          min="0.01"
          prefix="Rp"
          label="Down payment amount"
          density="comfortable"
          variant="outlined"
          :hint="`Order total ${formatIdr(orderTotal)}`"
          persistent-hint
        />

        <template v-if="kind === 'purchase' || invoiceKind === 'REGULAR'">
          <v-select
            v-model="basis"
            :items="basisItems"
            :disabled="!inventoryInstalled"
            label="Invoicing basis"
            density="comfortable"
            variant="outlined"
            class="mt-2"
          />
          <p class="hint">{{ basisHint }}</p>
        </template>
        <p class="hint">A draft is created for review and is not posted right away. Quantities already invoiced are not invoiced again.</p>
      </v-card-text>
      <v-card-actions class="dialog-actions">
        <v-spacer />
        <v-btn variant="text" class="text-none" :disabled="saving" @click="emit('update:modelValue', false)">Discard</v-btn>
        <v-btn color="primary" elevation="0" class="text-none" :loading="saving" @click="submit">Create draft</v-btn>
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

.hint {
  font-size: 12px;
  color: var(--erp-text-secondary);
  margin: 8px 0 0;
}

.dialog-actions {
  border-top: 1px solid var(--erp-divider);
  padding: 8px 16px 12px;
}
</style>
