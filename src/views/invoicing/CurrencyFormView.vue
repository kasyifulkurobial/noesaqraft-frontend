<script setup lang="ts">
import { computed, onMounted, ref } from 'vue';
import { useRoute } from 'vue-router';
import type { CurrencyDto, CurrencySymbolPosition } from '@nusa-erp/core-manifest';
import RecordHeader, { type RecordAction } from '@/components/common/RecordHeader.vue';
import RecordFormDialogs from '@/components/common/RecordFormDialogs.vue';
import RecordFormBody from '@/components/common/RecordFormBody.vue';
import LoadingState from '@/components/common/LoadingState.vue';
import EmptyState from '@/components/common/EmptyState.vue';
import { useAuthStore } from '@/stores/auth';
import { useRecordForm } from '@/composables/useRecordForm';
import { useRecordTitle } from '@/composables/useRecordTitle';
import { useRouteTab } from '@/composables/useRouteTab';
import { currenciesApi, formatRate } from '@/features/currencies/currencies.api';

const LIST_PATH = '/invoicing/currencies';

const route = useRoute();
const openRoute = useRouteTab();
const auth = useAuthStore();
const id = computed(() => route.params.id as string | undefined);
const isEdit = computed(() => Boolean(id.value));
const canManage = computed(() => auth.hasPermission('invoicing.manage'));

let nextKey = 1;
const form = ref({
  code: '',
  name: '',
  symbol: '',
  unitLabel: '',
  subunitLabel: '',
  position: 'before' as CurrencySymbolPosition,
  isActive: true,
  rates: [] as Array<{ key: number; date: string; rate: number | null }>,
});
const saved = ref<CurrencyDto | null>(null);
const loading = ref(true);
const loadError = ref<string | null>(null);
const showErrors = ref(false);

const companyCurrency = computed(() => saved.value?.companyCurrency ?? auth.activeCompany?.currency ?? 'IDR');
const isCompanyCurrency = computed(() => saved.value?.isCompanyCurrency ?? false);

const errors = computed(() => ({
  code: isEdit.value || /^[A-Z]{3}$/.test(form.value.code) ? '' : 'Enter a code of 3 letters',
  name: form.value.name.trim() ? '' : 'Enter the currency name',
  symbol: form.value.symbol.trim() ? '' : 'Enter the symbol',
}));
const ratesProblem = computed(() => {
  const rates = form.value.rates;
  if (rates.some((r) => !r.date || !r.rate || r.rate <= 0)) return 'Every rate needs a date and a value greater than 0.';
  return new Set(rates.map((r) => r.date)).size === rates.length ? '' : 'Only one rate per date.';
});

const recordForm = useRecordForm(form, {
  listPath: LIST_PATH,
  recordPath: (rid) => `${LIST_PATH}/${rid}`,
  canManage,
  canDelete: computed(() => !isCompanyCurrency.value),
  isEdit,
  save,
});

useRecordTitle(() => saved.value?.code ?? '', true);

const isArchived = computed(() => saved.value?.isActive === false);
const archivedChip = { label: 'Archived', color: 'var(--erp-status-error)', bg: 'var(--erp-status-error-bg)' };

async function toggleArchive() {
  const current = saved.value!;
  await recordForm.commit(async () => {
    apply(await currenciesApi.update(current.id, { isActive: !current.isActive }));
    return { id: current.id, title: current.code };
  });
}

/** Odoo's Duplicate. The code must be unique, so the copy opens unsaved with the code left to type. */
const duplicate = () => void openRoute(`${LIST_PATH}/new?duplicate=${id.value}`, 'New currency');

// Read mode of an existing record: Archive and Duplicate join Edit and Delete (RecordHeader puts them under "More")
const actions = computed<RecordAction[]>(() => {
  const base = recordForm.actions.value;
  if (!isEdit.value || recordForm.editing.value || !base.length) return base;
  const [edit, ...remove] = base;
  const archive: RecordAction = {
    id: 'archive',
    label: isArchived.value ? 'Unarchive' : 'Archive',
    icon: isArchived.value ? 'mdi-archive-arrow-up-outline' : 'mdi-archive-outline',
    secondary: true,
    onClick: toggleArchive,
  };
  return [
    edit!,
    ...(isCompanyCurrency.value ? [] : [archive]),
    { id: 'duplicate', label: 'Duplicate', icon: 'mdi-content-copy', secondary: true, onClick: duplicate },
    ...remove,
  ];
});

function apply(c: CurrencyDto) {
  saved.value = c;
  form.value = {
    code: c.code,
    name: c.name,
    symbol: c.symbol,
    unitLabel: c.unitLabel ?? '',
    subunitLabel: c.subunitLabel ?? '',
    position: c.position,
    isActive: c.isActive,
    rates: (c.rates ?? []).map((r) => ({ key: nextKey++, ...r })),
  };
  recordForm.markClean();
}

onMounted(async () => {
  try {
    if (id.value) apply(await currenciesApi.get(id.value));
    else if (route.query.duplicate) {
      const { name, symbol, unitLabel, subunitLabel, position } = await currenciesApi.get(String(route.query.duplicate));
      form.value = { ...form.value, name, symbol, position, unitLabel: unitLabel ?? '', subunitLabel: subunitLabel ?? '' };
    }
  } catch (err) {
    loadError.value = err instanceof Error ? err.message : 'The currency could not be loaded';
  } finally {
    loading.value = false;
  }
});

function addRate() {
  form.value.rates.unshift({ key: nextKey++, date: new Date().toLocaleDateString('en-CA'), rate: null });
}

async function save() {
  showErrors.value = true;
  if (Object.values(errors.value).some(Boolean) || ratesProblem.value) return;
  const f = form.value;
  const payload = {
    name: f.name.trim(),
    symbol: f.symbol.trim(),
    unitLabel: f.unitLabel.trim() || null,
    subunitLabel: f.subunitLabel.trim() || null,
    position: f.position,
    isActive: f.isActive,
    rates: f.rates.map((r) => ({ date: r.date, rate: r.rate! })),
  };
  await recordForm.commit(async () => {
    const c = isEdit.value ? await currenciesApi.update(id.value!, payload) : await currenciesApi.create({ ...payload, code: f.code });
    apply(c);
    return { id: c.id, title: c.code };
  });
}
</script>

<template>
  <div class="wp-page pa-4 pa-md-6">
    <LoadingState v-if="loading" :rows="3" :columns="2" />
    <EmptyState v-else-if="loadError" icon="mdi-alert-circle-outline" title="The currency could not be loaded" :description="loadError" />

    <template v-else>
      <RecordHeader :title="isEdit ? (saved?.code ?? '') : 'New currency'" :status="isArchived ? archivedChip : null" :actions="actions" />

      <v-alert v-if="recordForm.error.value" type="error" variant="tonal" density="compact" class="mb-4" closable @click:close="recordForm.error.value = null">
        {{ recordForm.error.value }}
      </v-alert>
      <v-alert v-if="isCompanyCurrency" type="info" variant="tonal" density="compact" class="mb-4">This is your company's currency.</v-alert>

      <RecordFormBody :readonly="recordForm.readonly.value" @submit="save">
        <v-card variant="outlined" class="pa-4 mb-4">
          <div class="wp-form-grid">
            <div>
              <v-text-field
                :model-value="form.code"
                label="Currency *"
                maxlength="3"
                variant="outlined"
                :readonly="isEdit || recordForm.readonly.value"
                :hint="isEdit ? '' : 'ISO 4217 code, for example USD'"
                persistent-hint
                :error-messages="showErrors ? errors.code : ''"
                @update:model-value="form.code = String($event).toUpperCase()"
              />
              <v-text-field v-model="form.name" label="Name *" maxlength="100" variant="outlined" :error-messages="showErrors ? errors.name : ''" />
              <v-switch v-model="form.isActive" color="success" base-color="grey-darken-1" inset label="Active" hide-details :readonly="recordForm.readonly.value || isCompanyCurrency" />
            </div>
            <div>
              <v-text-field v-model="form.symbol" label="Symbol *" maxlength="10" variant="outlined" :error-messages="showErrors ? errors.symbol : ''" />
              <v-text-field v-model="form.unitLabel" label="Currency unit" placeholder="e.g. Dollars" persistent-placeholder maxlength="50" variant="outlined" />
              <v-text-field v-model="form.subunitLabel" label="Currency subunit" placeholder="e.g. Cents" persistent-placeholder maxlength="50" variant="outlined" />
              <v-select
                v-model="form.position"
                :items="[{ value: 'before', title: 'Before amount' }, { value: 'after', title: 'After amount' }]"
                label="Symbol position"
                variant="outlined"
                density="comfortable"
              />
            </div>
          </div>
        </v-card>

        <v-card v-if="!isCompanyCurrency" variant="outlined" class="pa-4">
          <div class="d-flex align-center justify-space-between mb-2">
            <h2 class="wp-section-title">Rates</h2>
            <v-btn v-if="!recordForm.readonly.value" variant="text" color="primary" class="text-none" prepend-icon="mdi-plus" @click="addRate">Add a rate</v-btn>
          </div>
          <p v-if="!form.rates.length" class="wp-hint">No rate recorded yet.</p>
          <v-table v-else density="compact">
            <thead>
              <tr>
                <th>Date</th>
                <th>{{ form.code || 'Units' }} per {{ companyCurrency }}</th>
                <th>{{ companyCurrency }} per {{ form.code || 'unit' }}</th>
                <th v-if="!recordForm.readonly.value"><span class="d-sr-only">Remove</span></th>
              </tr>
            </thead>
            <tbody>
              <tr v-for="(line, i) in form.rates" :key="line.key">
                <td>
                  <span v-if="recordForm.readonly.value">{{ line.date }}</span>
                  <v-text-field v-else v-model="line.date" type="date" variant="outlined" density="compact" hide-details aria-label="Rate date" />
                </td>
                <td>
                  <span v-if="recordForm.readonly.value">{{ formatRate(line.rate) }}</span>
                  <v-text-field v-else v-model.number="line.rate" type="number" min="0" step="any" variant="outlined" density="compact" hide-details :aria-label="`${form.code} per ${companyCurrency}`" />
                </td>
                <td>{{ line.rate && line.rate > 0 ? (1 / line.rate).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 6 }) : '—' }}</td>
                <td v-if="!recordForm.readonly.value">
                  <v-btn icon="mdi-close" size="small" variant="text" aria-label="Remove rate" @click="form.rates.splice(i, 1)" />
                </td>
              </tr>
            </tbody>
          </v-table>
          <p v-if="ratesProblem && showErrors" class="wp-hint text-error mt-2" role="alert">{{ ratesProblem }}</p>
        </v-card>
      </RecordFormBody>
    </template>

    <RecordFormDialogs
      v-model:discard-open="recordForm.discardOpen.value"
      v-model:delete-open="recordForm.deleteOpen.value"
      v-model:notice="recordForm.notice.value"
      :deleting="recordForm.deleting.value"
      :delete-message="`Delete the currency &quot;${saved?.code}&quot;? Its rates are deleted too. This cannot be undone.`"
      @confirm-discard="recordForm.confirmDiscard"
      @confirm-delete="recordForm.erase(() => currenciesApi.remove(id!))"
    />
  </div>
</template>
