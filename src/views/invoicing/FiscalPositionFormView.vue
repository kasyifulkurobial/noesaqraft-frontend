<script setup lang="ts">
import { computed, onMounted, ref, watch } from 'vue';
import { useRoute, useRouter } from 'vue-router';
import { COUNTRIES, type TaxCodeDto } from '@nusa-erp/core-manifest';
import RecordHeader, { type RecordAction } from '@/components/common/RecordHeader.vue';
import ConfirmDialog from '@/components/common/ConfirmDialog.vue';
import LoadingState from '@/components/common/LoadingState.vue';
import RecordFormBody from '@/components/common/RecordFormBody.vue';
import { useAuthStore } from '@/stores/auth';
import { useWorkspaceStore } from '@/stores/workspace';
import { useLeaveGuard } from '@/composables/useLeaveGuard';
import { useTabBack } from '@/composables/useTabNavigation';
import { taxesApi } from '@/features/taxes/taxes.service';

const route = useRoute();
const router = useRouter();
const workspace = useWorkspaceStore();
const auth = useAuthStore();
const tabBack = useTabBack();

const id = computed(() => route.params.id as string | undefined);
const isEdit = computed(() => Boolean(id.value));
const canManage = computed(() => auth.hasPermission('invoicing.manage'));

const name = ref('');
const sequence = ref<number | null>(10);
const autoApply = ref(false);
const vatRequired = ref(false);
const countryCode = ref<string | null>(null);
const note = ref('');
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
watch([name, sequence, autoApply, vatRequired, countryCode, note, isActive], () => (isDirty.value = true));

const countryItems = COUNTRIES.map((c) => ({ value: c.code, title: c.name }));
/** The taxes this position maps, set on each tax form. */
const mapping = computed(() =>
  taxes.value
    .filter((t) => t.fiscalPositionIds.includes(id.value ?? ''))
    .map((t) => ({ id: t.id, tax: `${t.code} · ${t.name}`, replaces: taxes.value.filter((o) => t.originalTaxIds.includes(o.id)).map((o) => o.code).join(', ') || '—' })),
);

async function load() {
  loading.value = true;
  try {
    const [positions, codes] = await Promise.all([taxesApi.listFiscalPositions(), taxesApi.list({ includeInactive: true })]);
    const found = positions.find((p) => p.id === id.value);
    if (!found) throw new Error('Fiscal position not found');
    taxes.value = codes;
    name.value = found.name;
    sequence.value = found.sequence;
    autoApply.value = found.autoApply;
    vatRequired.value = found.vatRequired;
    countryCode.value = found.countryCode;
    note.value = found.note ?? '';
    isActive.value = found.isActive;
    workspace.updateTabTitle(`invoicing:fiscal-position:${found.id}`, found.name);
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
  nameError.value = name.value.trim().length < 2 ? 'Name is required' : '';
  if (nameError.value) return;
  saving.value = true;
  try {
    const payload = {
      name: name.value.trim(),
      sequence: sequence.value ?? 10,
      autoApply: autoApply.value,
      vatRequired: vatRequired.value,
      countryCode: countryCode.value,
      note: note.value,
      isActive: isActive.value,
    };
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
  return [{ id: 'edit', label: 'Edit', icon: 'mdi-pencil-outline', primary: true, disabled: loading.value, onClick: () => (editing.value = true) }, back];
});
</script>

<template>
  <div class="wp-page pa-4 pa-md-6">
    <RecordHeader
      :title="isEdit ? name || 'Fiscal position' : 'New fiscal position'"
      :actions="headerActions"
    />

    <LoadingState v-if="loading" :rows="3" :columns="2" />
    <RecordFormBody v-else class="wp-card" :readonly="!editing" @submit="save">
      <v-alert v-if="error" type="error" variant="tonal" density="compact" class="mb-4">{{ error }}</v-alert>

      <v-text-field v-model="name" label="Fiscal position *" variant="outlined" maxlength="100" :error-messages="nameError" />

      <div class="wp-form-grid">
        <div>
          <v-switch v-model="autoApply" color="success" inset label="Detect automatically" hide-details />
          <v-switch v-model="vatRequired" color="success" inset label="NPWP required" hide-details />
          <v-switch v-if="isEdit" v-model="isActive" color="success" inset label="Active" hide-details />
        </div>
        <div>
          <v-select v-model="countryCode" :items="countryItems" label="Country" placeholder="Any country" persistent-placeholder density="comfortable" variant="outlined" clearable />
          <v-text-field v-model.number="sequence" type="number" min="0" label="Priority" hint="The lowest number is checked first" persistent-hint density="comfortable" variant="outlined" />
        </div>
      </div>
      <v-textarea v-model="note" label="Legal note" variant="outlined" rows="2" maxlength="500" class="mt-4" />

      <section v-if="isEdit" aria-label="Tax mapping">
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
