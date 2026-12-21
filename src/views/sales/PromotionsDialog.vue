<script setup lang="ts">
import { ref, watch } from 'vue';
import type { SalesOrderDetailDto, SalesPromotionDto } from '@nusa-erp/core-manifest';
import { salesApiService } from '@/features/sales/api/sales.service';
import ToneChip from '@/components/common/ToneChip.vue';

const props = defineProps<{
  modelValue: boolean;
  orderId: string;
  documentNumber?: string;
}>();

const emit = defineEmits<{
  (e: 'update:modelValue', value: boolean): void;
  (e: 'applied', order: SalesOrderDetailDto): void;
}>();

const APPLIED_TONE = { label: 'Applied', color: 'var(--erp-status-success)', bg: 'var(--erp-status-success-bg)' };

const code = ref('');
const promotions = ref<SalesPromotionDto[]>([]);
const isLoadingList = ref(false);
/** The code or the program being applied: one request at a time */
const busyKey = ref<string | null>(null);
const errorMessage = ref('');

const formatIDR = (value: string | number) =>
  new Intl.NumberFormat('id-ID', { style: 'currency', currency: 'IDR', minimumFractionDigits: 0, maximumFractionDigits: 0 }).format(Number(value) || 0);

async function loadPromotions() {
  isLoadingList.value = true;
  try {
    promotions.value = await salesApiService.getEligiblePrograms(props.orderId);
  } catch (err: any) {
    promotions.value = [];
    errorMessage.value = err.message || 'The promotions could not be loaded.';
  } finally {
    isLoadingList.value = false;
  }
}

watch(
  () => props.modelValue,
  (open) => {
    if (!open) return;
    code.value = '';
    errorMessage.value = '';
    void loadPromotions();
  },
);

async function run(key: string, request: () => Promise<SalesOrderDetailDto>) {
  if (busyKey.value) return;
  busyKey.value = key;
  errorMessage.value = '';
  try {
    const order = await request();
    emit('applied', order);
    code.value = '';
    await loadPromotions();
  } catch (err: any) {
    errorMessage.value = err.message || 'The promotion could not be applied.';
  } finally {
    busyKey.value = null;
  }
}

function applyCode() {
  const value = code.value.trim();
  if (!value) {
    errorMessage.value = 'Enter a promo code.';
    return;
  }
  void run('code', () => salesApiService.applyPromoCode(props.orderId, value));
}

function applyProgram(program: SalesPromotionDto) {
  void run(program.programId, () => salesApiService.applyReward(props.orderId, program.programId));
}

const close = () => emit('update:modelValue', false);
</script>

<template>
  <v-dialog :model-value="modelValue" max-width="520" @update:model-value="emit('update:modelValue', $event)">
    <v-card class="promo-dialog-card rounded-lg pa-4">
      <div class="d-flex align-center mb-3">
        <div class="promo-icon mr-3">
          <v-icon color="primary" size="22">mdi-ticket-percent-outline</v-icon>
        </div>
        <div>
          <h3 class="text-h6 font-weight-bold promo-title mb-0">Promotions</h3>
          <p class="text-caption text-medium-emphasis mb-0">
            <span class="font-weight-medium">{{ documentNumber || '—' }}</span>
          </p>
        </div>
      </div>

      <v-alert v-if="errorMessage" type="error" variant="tonal" density="compact" class="mb-3" role="alert">{{ errorMessage }}</v-alert>

      <form class="d-flex align-start gap-2 mb-4" @submit.prevent="applyCode">
        <v-text-field
          v-model="code"
          label="Promo code"
          placeholder="For example: WELCOME10"
          variant="outlined"
          density="comfortable"
          hide-details
          maxlength="40"
          autocomplete="off"
          :disabled="busyKey !== null"
        />
        <v-btn type="submit" color="primary" variant="flat" class="text-none mt-1" :loading="busyKey === 'code'" :disabled="busyKey !== null && busyKey !== 'code'">Apply</v-btn>
      </form>

      <div class="promo-list-title">Available promotions</div>
      <div v-if="isLoadingList" class="wp-muted py-3">Loading promotions...</div>
      <div v-else-if="promotions.length === 0" class="wp-muted py-3">No promotion applies to this document right now.</div>
      <ul v-else class="promo-list">
        <li v-for="p in promotions" :key="p.programId" class="promo-row">
          <div class="promo-info">
            <div class="wp-strong">{{ p.name }}</div>
            <div class="wp-muted promo-meta">
              {{ p.rewardText }}<template v-if="Number(p.minPurchase) > 0"> · minimum purchase {{ formatIDR(p.minPurchase) }}</template>
            </div>
          </div>
          <ToneChip v-if="p.applied" :tone="APPLIED_TONE" />
          <v-btn
            v-else
            variant="tonal"
            color="primary"
            size="small"
            class="text-none"
            :loading="busyKey === p.programId"
            :disabled="busyKey !== null && busyKey !== p.programId"
            :aria-label="`Apply ${p.name}`"
            @click="applyProgram(p)"
          >
            Apply
          </v-btn>
        </li>
      </ul>

      <v-card-actions class="pa-0 pt-4 justify-end">
        <v-btn variant="text" color="grey-darken-1" class="text-none font-weight-medium px-4" @click="close">Close</v-btn>
      </v-card-actions>
    </v-card>
  </v-dialog>
</template>

<style scoped>
.promo-dialog-card {
  background-color: var(--erp-surface);
  border: 1px solid rgba(0, 0, 0, 0.08);
}

.promo-icon {
  width: 40px;
  height: 40px;
  border-radius: 50%;
  background-color: color-mix(in srgb, var(--erp-action) 12%, transparent);
  display: flex;
  align-items: center;
  justify-content: center;
}

.promo-title {
  color: var(--erp-text-primary);
}

.promo-list-title {
  font-size: 12px;
  font-weight: 600;
  letter-spacing: 0.02em;
  color: var(--erp-text-secondary);
  margin-bottom: 4px;
}

.promo-list {
  list-style: none;
  margin: 0;
  padding: 0;
  max-height: 260px;
  overflow-y: auto;
}

.promo-row {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
  padding: 10px 0;
  border-top: 1px solid var(--erp-divider);
}

.promo-info {
  min-width: 0;
  overflow-wrap: anywhere;
}

.promo-meta {
  font-size: 12px;
}
</style>
