<script setup lang="ts">
import { computed, onMounted, ref, watch } from 'vue';
import type { VendorProductPriceDto } from '@nusa-erp/core-manifest';
import { purchaseApiService } from '@/features/purchase/api/purchase.service';
import { useProductsStore } from '@/stores/products';
import { useAuthStore } from '@/stores/auth';
import ContactSelect from '@/components/common/ContactSelect.vue';
import MoneyField from '@/components/common/MoneyField.vue';
import AppDatePicker from '@/components/common/AppDatePicker.vue';
import ConfirmDialog from '@/components/common/ConfirmDialog.vue';
import ErpStatusChip from '@/components/erp/ErpStatusChip.vue';

const props = withDefaults(
  defineProps<{
    productId: string;
    defaultUomId?: string;
    canBePurchased?: boolean;
    readonly?: boolean;
  }>(),
  {
    defaultUomId: '',
    canBePurchased: true,
    readonly: false,
  },
);

const productsStore = useProductsStore();
const authStore = useAuthStore();

const canRead = computed(() => authStore.hasPermission('purchase.read'));
const canManage = computed(
  () =>
    !props.readonly &&
    (authStore.hasPermission('purchase.pricelists.manage') || authStore.hasPermission('purchase.manage')),
);

const vendors = ref<VendorProductPriceDto[]>([]);
const loading = ref(false);
const error = ref<string | null>(null);

const isModalOpen = ref(false);
const isEditing = ref(false);
const editingId = ref<string | null>(null);
const modalLoading = ref(false);
const modalError = ref<string | null>(null);

const form = ref({
  vendorId: null as string | null,
  uomId: '' as string,
  minQuantity: 1,
  unitPrice: 0 as number | null,
  leadTimeDays: 1,
  validFrom: null as string | null,
  validTo: null as string | null,
  isActive: true,
});

const isDeleteOpen = ref(false);
const deletingRow = ref<VendorProductPriceDto | null>(null);
const deleteLoading = ref(false);

const uomOptions = computed(() =>
  productsStore.uoms
    .filter((u) => u.isActive || u.id === form.value.uomId)
    .map((u) => ({ value: u.id, title: `${u.name} (${u.symbol})` })),
);

async function loadVendors() {
  if (!props.productId || !canRead.value) {
    vendors.value = [];
    return;
  }
  loading.value = true;
  error.value = null;
  try {
    vendors.value = await purchaseApiService.getPricelists({ productId: props.productId });
  } catch (err: any) {
    error.value = err?.message || 'Could not load vendor pricelists';
  } finally {
    loading.value = false;
  }
}

async function ensureUomsLoaded() {
  if (productsStore.uoms.length === 0) {
    await productsStore.fetchUoms();
  }
}

async function openAddModal() {
  await ensureUomsLoaded();
  isEditing.value = false;
  editingId.value = null;
  modalError.value = null;
  form.value = {
    vendorId: null,
    uomId: props.defaultUomId || productsStore.uoms[0]?.id || '',
    minQuantity: 1,
    unitPrice: 0,
    leadTimeDays: 1,
    validFrom: null,
    validTo: null,
    isActive: true,
  };
  isModalOpen.value = true;
}

async function openEditModal(row: VendorProductPriceDto) {
  await ensureUomsLoaded();
  isEditing.value = true;
  editingId.value = row.id;
  modalError.value = null;
  form.value = {
    vendorId: row.vendorId,
    uomId: row.uomId,
    minQuantity: Number(row.minQuantity) || 1,
    unitPrice: Number(row.unitPrice) || 0,
    leadTimeDays: row.leadTimeDays ?? 1,
    validFrom: row.validFrom ? row.validFrom.substring(0, 10) : null,
    validTo: row.validTo ? row.validTo.substring(0, 10) : null,
    isActive: row.isActive,
  };
  isModalOpen.value = true;
}

async function submitModal() {
  if (!isEditing.value && !form.value.vendorId) {
    modalError.value = 'Select a vendor';
    return;
  }
  if (!form.value.uomId) {
    modalError.value = 'Select a unit';
    return;
  }
  if (!form.value.minQuantity || form.value.minQuantity <= 0) {
    modalError.value = 'Minimum quantity must be greater than zero';
    return;
  }
  if (form.value.unitPrice === null || form.value.unitPrice < 0) {
    modalError.value = 'Unit price cannot be negative';
    return;
  }

  modalLoading.value = true;
  modalError.value = null;
  try {
    if (isEditing.value && editingId.value) {
      await purchaseApiService.updatePricelist(editingId.value, {
        uomId: form.value.uomId,
        minQuantity: Number(form.value.minQuantity),
        unitPrice: Number(form.value.unitPrice),
        leadTimeDays: Number(form.value.leadTimeDays) || 0,
        validFrom: form.value.validFrom || null,
        validTo: form.value.validTo || null,
        isActive: form.value.isActive,
      });
    } else {
      await purchaseApiService.createPricelist({
        vendorId: form.value.vendorId!,
        productId: props.productId,
        uomId: form.value.uomId,
        minQuantity: Number(form.value.minQuantity),
        unitPrice: Number(form.value.unitPrice),
        leadTimeDays: Number(form.value.leadTimeDays) || 0,
        validFrom: form.value.validFrom || null,
        validTo: form.value.validTo || null,
        isActive: form.value.isActive,
      });
    }
    isModalOpen.value = false;
    await loadVendors();
  } catch (err: any) {
    modalError.value = err?.message || 'Could not save vendor price';
  } finally {
    modalLoading.value = false;
  }
}

function promptDelete(row: VendorProductPriceDto) {
  deletingRow.value = row;
  isDeleteOpen.value = true;
}

async function confirmDelete() {
  if (!deletingRow.value) return;
  deleteLoading.value = true;
  error.value = null;
  try {
    await purchaseApiService.deletePricelist(deletingRow.value.id);
    isDeleteOpen.value = false;
    deletingRow.value = null;
    await loadVendors();
  } catch (err: any) {
    error.value = err?.message || 'Could not delete vendor price';
    isDeleteOpen.value = false;
  } finally {
    deleteLoading.value = false;
  }
}

function formatMoney(amount: number, currencyCode = 'IDR'): string {
  const curr = (currencyCode || 'IDR').toUpperCase();
  try {
    return new Intl.NumberFormat('id-ID', {
      style: 'currency',
      currency: curr,
      maximumFractionDigits: curr === 'IDR' ? 0 : 2,
    }).format(amount);
  } catch {
    return `${curr} ${amount.toLocaleString('id-ID')}`;
  }
}

const formatDate = (d: string | null | undefined) =>
  d ? new Date(d).toLocaleDateString('en-GB', { year: 'numeric', month: 'short', day: 'numeric' }) : '—';

onMounted(loadVendors);
watch(() => props.productId, loadVendors);
</script>

<template>
  <section class="wp-doc-section">
    <div class="d-flex align-center justify-space-between mb-3">
      <div>
        <h2 class="wp-doc-section-title mb-0">Vendors</h2>
        <div class="text-caption text-medium-emphasis">
          Supplier prices, minimum order quantities, and delivery lead times used on RFQs and purchase orders.
        </div>
      </div>
      <v-btn
        v-if="canManage && canBePurchased"
        size="small"
        color="primary"
        variant="tonal"
        class="text-none"
        prepend-icon="mdi-plus"
        @click="openAddModal"
      >
        Add vendor
      </v-btn>
    </div>

    <v-alert
      v-if="!canBePurchased"
      type="info"
      variant="tonal"
      density="compact"
      class="mb-3"
    >
      Enable "Can be purchased" on this product to add vendor pricelists.
    </v-alert>

    <v-alert
      v-if="error"
      type="error"
      variant="tonal"
      density="compact"
      class="mb-3"
      closable
      @click:close="error = null"
    >
      {{ error }}
    </v-alert>

    <div v-if="!canRead" class="empty-vendors pa-6 text-center text-medium-emphasis">
      <div class="text-caption">You do not have permission to view purchase vendor pricelists.</div>
    </div>

    <div
      v-else-if="!loading && vendors.length === 0"
      class="empty-vendors pa-6 text-center text-medium-emphasis"
    >
      <v-icon icon="mdi-store-outline" size="36" class="mb-2" />
      <div class="text-body-2 font-weight-medium">No vendor prices yet</div>
      <div class="text-caption">
        Add suppliers and negotiated prices so RFQs and purchase orders pre-fill automatically.
      </div>
    </div>

    <v-table v-else-if="vendors.length > 0" density="comfortable" class="vendors-table">
      <thead>
        <tr>
          <th class="text-left">Vendor</th>
          <th class="text-left">Min. Quantity</th>
          <th class="text-left">Price</th>
          <th class="text-left">Delivery Lead Time</th>
          <th class="text-left">Validity</th>
          <th class="text-left">Status</th>
          <th v-if="canManage" class="text-left" style="width: 110px;">Actions</th>
        </tr>
      </thead>
      <tbody>
        <tr v-for="row in vendors" :key="row.id">
          <td class="text-left font-weight-medium">{{ row.vendorName || '—' }}</td>
          <td class="text-left wp-num">
            {{ Number(row.minQuantity).toLocaleString('id-ID') }}
            <span class="text-caption text-medium-emphasis ml-1">{{ row.uomName || '' }}</span>
          </td>
          <td class="text-left wp-num font-weight-bold">{{ formatMoney(Number(row.unitPrice), row.currencyCode) }}</td>
          <td class="text-left">{{ row.leadTimeDays }} days</td>
          <td class="text-left text-caption text-medium-emphasis">
            {{ row.validFrom || row.validTo ? `${formatDate(row.validFrom)} – ${formatDate(row.validTo)}` : 'Always' }}
          </td>
          <td class="text-left">
            <ErpStatusChip :status="row.isActive ? 'ACTIVE' : 'INACTIVE'" />
          </td>
          <td v-if="canManage" class="text-left">
            <v-btn
              size="x-small"
              variant="text"
              icon="mdi-pencil-outline"
              aria-label="Edit vendor price"
              title="Edit"
              @click="openEditModal(row)"
            />
            <v-btn
              size="x-small"
              variant="text"
              color="error"
              icon="mdi-delete-outline"
              aria-label="Delete vendor price"
              title="Delete"
              @click="promptDelete(row)"
            />
          </td>
        </tr>
      </tbody>
    </v-table>

    <div v-if="loading" class="pa-4 text-center">
      <v-progress-circular indeterminate size="24" color="primary" />
    </div>

    <v-dialog v-model="isModalOpen" max-width="540px" persistent>
      <v-card class="pa-2">
        <v-card-title class="d-flex align-center justify-space-between pt-4 px-4">
          <span class="text-h6">{{ isEditing ? 'Edit vendor price' : 'Add vendor price' }}</span>
          <v-btn icon="mdi-close" variant="text" density="compact" aria-label="Close" @click="isModalOpen = false" />
        </v-card-title>

        <v-card-text class="px-4 py-2">
          <v-alert
            v-if="modalError"
            type="error"
            variant="tonal"
            density="compact"
            class="mb-3"
            closable
            @click:close="modalError = null"
          >
            {{ modalError }}
          </v-alert>

          <v-row dense>
            <v-col cols="12">
              <ContactSelect
                v-model="form.vendorId"
                role="vendor"
                label="Vendor *"
                density="comfortable"
                :disabled="isEditing"
                :clearable="!isEditing"
              />
            </v-col>

            <v-col cols="12" sm="6">
              <v-text-field
                v-model.number="form.minQuantity"
                label="Minimum quantity *"
                type="number"
                min="0.0001"
                step="any"
                variant="outlined"
                density="comfortable"
              />
            </v-col>

            <v-col cols="12" sm="6">
              <v-autocomplete
                v-model="form.uomId"
                :items="uomOptions"
                item-title="title"
                item-value="value"
                label="Unit *"
                variant="outlined"
                density="comfortable"
              />
            </v-col>

            <v-col cols="12" sm="6">
              <MoneyField
                v-model="form.unitPrice"
                label="Unit price *"
                density="comfortable"
                variant="outlined"
              />
            </v-col>

            <v-col cols="12" sm="6">
              <v-text-field
                v-model.number="form.leadTimeDays"
                label="Delivery lead time"
                type="number"
                min="0"
                suffix="days"
                variant="outlined"
                density="comfortable"
              />
            </v-col>

            <v-col cols="12" sm="6">
              <AppDatePicker v-model="form.validFrom" label="Valid from" />
            </v-col>

            <v-col cols="12" sm="6">
              <AppDatePicker v-model="form.validTo" label="Valid to" />
            </v-col>

            <v-col cols="12">
              <v-checkbox
                v-model="form.isActive"
                label="Active"
                density="compact"
                hide-details
                color="primary"
              />
            </v-col>
          </v-row>
        </v-card-text>

        <v-card-actions class="px-4 pb-4">
          <v-spacer />
          <v-btn variant="text" class="text-none" :disabled="modalLoading" @click="isModalOpen = false">Cancel</v-btn>
          <v-btn color="primary" variant="flat" class="text-none" :loading="modalLoading" @click="submitModal">Save</v-btn>
        </v-card-actions>
      </v-card>
    </v-dialog>

    <ConfirmDialog
      v-model="isDeleteOpen"
      title="Delete vendor price?"
      :message="`Remove the price from '${deletingRow?.vendorName ?? ''}'? Existing RFQs and purchase orders will not be affected.`"
      confirm-text="Delete"
      color="error"
      icon="mdi-trash-can-outline"
      :loading="deleteLoading"
      @confirm="confirmDelete"
    />
  </section>
</template>

<style scoped>
.empty-vendors {
  border: 1px dashed rgba(var(--v-border-color), 0.2);
  border-radius: 8px;
  background: rgba(var(--v-theme-surface), 0.4);
}

.vendors-table {
  border: 1px solid rgba(var(--v-border-color), 0.12);
  border-radius: 8px;
}
</style>
