<script setup lang="ts">
import { computed, onMounted, ref, watch } from 'vue';
import { useRoute, useRouter } from 'vue-router';
import { COUNTRIES, COUNTRY_GROUPS, getStatesForCountries, type FiscalPositionDto, type TaxCodeDto } from '@nusa-erp/core-manifest';
import RecordHeader, { type RecordAction } from '@/components/common/RecordHeader.vue';
import type { SmartButtonItem } from '@/components/common/RecordSmartButtons.vue';
import ConfirmDialog from '@/components/common/ConfirmDialog.vue';
import LoadingState from '@/components/common/LoadingState.vue';
import RecordFormBody from '@/components/common/RecordFormBody.vue';
import { useAuthStore } from '@/stores/auth';
import { useWorkspaceStore } from '@/stores/workspace';
import { useLeaveGuard } from '@/composables/useLeaveGuard';
import { useTabBack } from '@/composables/useTabNavigation';
import { useRouteTab } from '@/composables/useRouteTab';
import { taxesApi } from '@/features/taxes/taxes.service';

const route = useRoute();
const router = useRouter();
const workspace = useWorkspaceStore();
const auth = useAuthStore();
const tabBack = useTabBack();
const openRoute = useRouteTab();

const id = computed(() => route.params.id as string | undefined);
const isEdit = computed(() => Boolean(id.value));
const canManage = computed(() => auth.hasPermission('invoicing.manage'));

const form = ref({
  name: '',
  autoApply: false,
  vatRequired: false,
  foreignVat: '',
  countryGroup: null as string | null,
  countryCode: null as string | null,
  stateCodes: [] as string[],
  zipFrom: '',
  zipTo: '',
  note: '',
});
const isActive = ref(true);
const taxes = ref<TaxCodeDto[]>([]);

const editing = ref(false);
const loading = ref(false);
const saving = ref(false);
const error = ref<string | null>(null);
const nameError = ref('');
const isDirty = ref(false);
const discardOpen = ref(false);
const leaveGuard = useLeaveGuard(isDirty, discardOpen);
watch(form, () => (isDirty.value = true), { deep: true });

const countryItems = COUNTRIES.map((c) => ({ value: c.code, title: c.name }));
const groupItems = COUNTRY_GROUPS.map((g) => ({ value: g.code, title: g.name }));
const states = computed(() => (form.value.countryCode ? getStatesForCountries([form.value.countryCode]) : []));
const stateItems = computed(() => states.value.map((s) => ({ value: s.code, title: s.name })));
/** Odoo visibility: the detection criteria show only when the position is detected automatically */
const showStates = computed(() => (form.value.autoApply || Boolean(form.value.foreignVat)) && states.value.length > 0);
const showZip = computed(() => form.value.autoApply && Boolean(form.value.countryCode));

function pickCountry(code: string | null) {
  Object.assign(form.value, { countryCode: code, stateCodes: [], zipFrom: '', zipTo: '' });
}
function pickGroup(code: string | null) {
  form.value.countryGroup = code;
  if (code) Object.assign(form.value, { stateCodes: [], zipFrom: '', zipTo: '' });
}

/** Odoo "Taxes" button: the taxes of this position and those that belong to no position */
const relatedTaxes = computed(() => taxes.value.filter((t) => !t.fiscalPositionIds.length || t.fiscalPositionIds.includes(id.value ?? '')));
const smartButtons = computed<SmartButtonItem[]>(() =>
  isEdit.value && !editing.value && relatedTaxes.value.length
    ? [{ id: 'taxes', icon: 'mdi-percent-outline', label: 'Taxes', count: relatedTaxes.value.length, onClick: () => void openRoute(`/invoicing/taxes?fiscalPosition=${id.value}`, `${form.value.name} taxes`) }]
    : [],
);
/** The taxes this position maps, set on each tax form. */
const mapping = computed(() =>
  taxes.value
    .filter((t) => t.fiscalPositionIds.includes(id.value ?? ''))
    .map((t) => ({ id: t.id, tax: `${t.code} · ${t.name}`, replaces: taxes.value.filter((o) => t.originalTaxIds.includes(o.id)).map((o) => o.code).join(', ') || '—' })),
);

function apply(found: FiscalPositionDto) {
  form.value = {
    name: found.name,
    autoApply: found.autoApply,
    vatRequired: found.vatRequired,
    foreignVat: found.foreignVat ?? '',
    countryGroup: found.countryGroup,
    countryCode: found.countryCode,
    stateCodes: [...found.stateCodes],
    zipFrom: found.zipFrom ?? '',
    zipTo: found.zipTo ?? '',
    note: found.note ?? '',
  };
  isActive.value = found.isActive;
  workspace.updateTabTitle(`invoicing:fiscal-position:${found.id}`, found.name);
}

async function load() {
  loading.value = true;
  try {
    const [positions, codes] = await Promise.all([taxesApi.listFiscalPositions(), taxesApi.list({ includeInactive: true })]);
    const found = positions.find((p) => p.id === id.value);
    if (!found) throw new Error('Fiscal position not found');
    taxes.value = codes;
    apply(found);
  } catch (err) {
    error.value = err instanceof Error ? err.message : 'The fiscal position could not be loaded';
  } finally {
    loading.value = false;
    setTimeout(() => (isDirty.value = false));
  }
}

onMounted(() => {
  editing.value = !isEdit.value;
  if (isEdit.value) void load();
});

async function backToList() {
  const own = isEdit.value ? `invoicing:fiscal-position:${id.value}` : 'invoicing:fiscal-position-new';
  const failure = await router.push('/invoicing/fiscal-positions');
  if (!failure) workspace.closeTab(own);
}

function endEdit() {
  isDirty.value = false;
  nameError.value = '';
  error.value = null;
  if (!isEdit.value) return void tabBack(backToList);
  editing.value = false;
  return load();
}

async function save() {
  error.value = null;
  const f = form.value;
  nameError.value = f.name.trim().length < 2 ? 'Name is required' : '';
  if (nameError.value) return;
  saving.value = true;
  try {
    // Empty text and '' selections clear the value
    const payload = { ...f, name: f.name.trim(), countryCode: f.countryCode ?? '', countryGroup: f.countryGroup ?? '' };
    if (isEdit.value) {
      await taxesApi.updateFiscalPosition(id.value!, payload);
      await endEdit();
    } else {
      await taxesApi.createFiscalPosition(payload);
      isDirty.value = false;
      await backToList();
    }
  } catch (err) {
    error.value = err instanceof Error ? err.message : 'The fiscal position could not be saved';
  } finally {
    saving.value = false;
  }
}

async function setActive(active: boolean) {
  saving.value = true;
  error.value = null;
  try {
    await taxesApi.updateFiscalPosition(id.value!, { name: form.value.name, isActive: active });
    await load();
  } catch (err) {
    error.value = err instanceof Error ? err.message : 'The fiscal position could not be changed';
  } finally {
    saving.value = false;
  }
}

function discard() {
  if (isDirty.value) discardOpen.value = true;
  else endEdit();
}

function confirmDiscard() {
  if (leaveGuard.leave()) return;
  discardOpen.value = false;
  endEdit();
}
const headerActions = computed<RecordAction[]>(() => {
  if (editing.value) {
    return [
      { id: 'save', label: 'Save', icon: 'mdi-content-save-outline', primary: true, loading: saving.value, disabled: loading.value, onClick: save },
      { id: 'discard', label: 'Discard', icon: 'mdi-close', disabled: saving.value, onClick: discard },
    ];
  }
  const back = { id: 'back', label: 'Back', icon: 'mdi-arrow-left', onClick: () => void tabBack(backToList) };
  if (!canManage.value) return [back];
  return [
    { id: 'edit', label: 'Edit', icon: 'mdi-pencil-outline', primary: true, disabled: loading.value, onClick: () => (editing.value = true) },
    back,
    {
      id: 'archive',
      label: isActive.value ? 'Archive' : 'Unarchive',
      icon: isActive.value ? 'mdi-archive-outline' : 'mdi-archive-arrow-up-outline',
      secondary: true,
      loading: saving.value,
      disabled: loading.value,
      onClick: () => void setActive(!isActive.value),
    },
  ];
});
const archived = { label: 'Archived', color: 'var(--erp-status-error)', bg: 'var(--erp-status-error-bg)' };
</script>

<template>
  <div class="wp-page pa-4 pa-md-6">
    <RecordHeader
      :title="isEdit ? form.name || 'Fiscal position' : 'New fiscal position'"
      :status="isActive ? null : archived"
      :smart-buttons="smartButtons"
      :actions="headerActions"
    />

    <LoadingState v-if="loading" :rows="3" :columns="2" />
    <RecordFormBody v-else class="wp-card" :readonly="!editing" @submit="save">
      <v-alert v-if="error" type="error" variant="tonal" density="compact" class="mb-4">{{ error }}</v-alert>

      <div class="wp-form-grid fp-grid" :class="{ reading: !editing }">
        <div>
          <v-text-field v-model="form.name" label="Fiscal position *" variant="outlined" maxlength="100" :error-messages="nameError" />
          <v-text-field :model-value="auth.activeCompany?.name" label="Company" variant="outlined" readonly />
          <div class="check-row">
            <v-checkbox :model-value="false" label="Use AvaTax API (not connected yet)" density="compact" disabled hide-details />
          </div>
        </div>
        <div>
          <div class="check-row">
            <v-checkbox v-model="form.autoApply" color="primary" label="Detect automatically" density="compact" hide-details />
            <v-checkbox v-if="form.autoApply" v-model="form.vatRequired" color="primary" label="VAT (NPWP) required" density="compact" hide-details />
          </div>
          <v-text-field v-model="form.foreignVat" :class="{ 'mb-6': editing }" label="Foreign tax ID" maxlength="50" variant="outlined" density="comfortable" :hint="editing ? 'Your company\'s tax ID in the region of this position, printed on invoices' : ''" persistent-hint />
          <v-select
            v-if="form.autoApply"
            :model-value="form.countryGroup"
            :items="groupItems"
            label="Country group"
            variant="outlined"
            density="comfortable"
            clearable
            @update:model-value="pickGroup"
          />
          <v-select
            :model-value="form.countryCode"
            :items="countryItems"
            label="Country"
            placeholder="Any country"
            persistent-placeholder
            variant="outlined"
            density="comfortable"
            clearable
            @update:model-value="pickCountry"
          />
          <v-select v-if="showStates" v-model="form.stateCodes" :items="stateItems" label="Federal states" placeholder="Any state" persistent-placeholder multiple chips variant="outlined" density="comfortable" />
          <fieldset v-if="showZip" class="zip-range">
            <legend class="wp-muted mb-2">Zip range</legend>
            <v-text-field v-model="form.zipFrom" label="From" maxlength="20" variant="outlined" density="comfortable" />
            <v-text-field v-model="form.zipTo" label="To" maxlength="20" variant="outlined" density="comfortable" />
          </fieldset>
        </div>
      </div>
      <v-textarea v-model="form.note" label="Legal notes" :hint="editing ? 'Printed on the invoices of customers in this position' : ''" persistent-hint variant="outlined" rows="2" maxlength="500" class="mt-4" />

      <section v-if="isEdit" class="mt-4" aria-label="Tax mapping">
        <h2 class="wp-doc-section-title">Tax mapping</h2>
        <p v-if="!mapping.length" class="wp-hint">No tax belongs to this position. Partners in it get no tax, except taxes already linked to another position. Link taxes on the tax form.</p>
        <v-table v-else density="compact">
          <thead><tr><th>Tax applied</th><th>Replaces</th></tr></thead>
          <tbody>
            <tr v-for="row in mapping" :key="row.id"><td>{{ row.tax }}</td><td>{{ row.replaces }}</td></tr>
          </tbody>
        </v-table>
      </section>
    </RecordFormBody>

    <ConfirmDialog
      v-model="discardOpen"
      title="Discard changes?"
      message="The changes to this fiscal position are not saved."
      confirm-text="Discard changes"
      cancel-text="Stay here"
      color="error"
      icon="mdi-alert-outline"
      @confirm="confirmDiscard"
    />
  </div>
</template>

<style scoped>
/* Every row is one field (48px) plus its message line, so both columns stay row for row and a hint never touches
   the label of the field below */
.fp-grid :deep(.v-input__details) {
  min-height: 28px;
  align-items: flex-start;
}

.check-row {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  column-gap: 24px;
  min-height: 48px;
  margin: 0 0 28px -8px;
}

/* Read mode indents field text; checkboxes and the zip legend follow it */
.reading .check-row {
  margin-left: 6px;
}

.reading .zip-range legend {
  padding-left: 16px;
}

.check-row > * {
  flex: 0 0 auto;
}

.zip-range {
  display: grid;
  grid-template-columns: 1fr 1fr;
  column-gap: 12px;
  border: 0;
  padding: 0;
  margin: 0;
}

.zip-range legend {
  grid-column: 1 / -1;
}
</style>
