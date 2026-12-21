<script setup lang="ts">
import { computed, nextTick, onMounted, ref, watch } from 'vue';
import { useRoute, useRouter } from 'vue-router';
import { useRecordTitle } from '@/composables/useRecordTitle';
import type { CompanyUserDto, ContactListItemDto, ProjectDetailDto, ProjectStatus } from '@nusa-erp/core-manifest';
import ConfirmDialog from '@/components/common/ConfirmDialog.vue';
import LoadingState from '@/components/common/LoadingState.vue';
import PageHeader from '@/components/common/PageHeader.vue';
import AppDatePicker from '@/components/common/AppDatePicker.vue';
import { useLeaveGuard } from '@/composables/useLeaveGuard';
import { useTabBack, useTabNavigation } from '@/composables/useTabNavigation';
import { useModuleRegistryStore } from '@/stores/moduleRegistry';
import { contactsApiService } from '@/features/contacts/contacts.service';
import { projectsApi } from '@/features/projects/projects.service';
import { PROJECT_STATUS } from '@/features/projects/projects.meta';
import { salesApiService } from '@/features/sales/api/sales.service';

const route = useRoute();
const router = useRouter();
const registry = useModuleRegistryStore();
const open = useTabNavigation('service-projects');
const tabBack = useTabBack();
const id = computed(() => route.params.id as string | undefined);
const existing = ref<ProjectDetailDto | null>(null);
const customers = ref<ContactListItemDto[]>([]);
const users = ref<CompanyUserDto[]>([]);
const salesOrders = ref<Array<{ id: string; documentNumber: string; customerId: string }>>([]);

const customerId = ref<string | null>(null);
const title = ref('');
const description = ref('');
const status = ref<ProjectStatus>('DRAFT');
const startDate = ref('');
const dueDate = ref('');
const ownerId = ref<string | null>(null);
const salesOrderId = ref<string | null>(null);
const loading = ref(true);
const saving = ref(false);
const error = ref<string | null>(null);
const submitted = ref(false);
const isDirty = ref(false);
const ready = ref(false);
const discardOpen = ref(false);
const leaveGuard = useLeaveGuard(isDirty, discardOpen);

useRecordTitle(() => existing.value ? `Edit ${existing.value.number}` : undefined);

onMounted(async () => {
  try {
    const [c, u] = await Promise.all([contactsApiService.getContacts({ isActive: true, isCustomer: true, limit: 100 }), projectsApi.getUsers()]);
    customers.value = c.data;
    users.value = u;
    // Optional Sales link: only when Sales is installed
    if (registry.isModuleInstalled('sales')) {
      const [q, o] = await Promise.all([salesApiService.getQuotations({ limit: 100 }).catch(() => null), salesApiService.getOrders({ limit: 100 }).catch(() => null)]);
      salesOrders.value = [...(q?.data ?? []), ...(o?.data ?? [])].map((x) => ({ id: x.id, documentNumber: x.documentNumber, customerId: x.customerId }));
    }
    if (id.value) {
      const p = await projectsApi.getProject(id.value);
      existing.value = p;
      customerId.value = p.customerId;
      title.value = p.title;
      description.value = p.description ?? '';
      status.value = p.status;
      startDate.value = p.startDate ?? '';
      dueDate.value = p.dueDate ?? '';
      ownerId.value = p.ownerId;
      salesOrderId.value = p.salesOrderId;
      if (p.salesOrderId && !salesOrders.value.some((s) => s.id === p.salesOrderId)) salesOrders.value.push({ id: p.salesOrderId, documentNumber: p.salesOrderNumber ?? '', customerId: p.customerId });
    }
  } catch (err) {
    error.value = err instanceof Error ? err.message : 'The form data could not be loaded';
  } finally {
    loading.value = false;
    await nextTick();
    isDirty.value = false;
    ready.value = true;
  }
});

watch([customerId, title, description, status, startDate, dueDate, ownerId, salesOrderId], () => {
  if (ready.value) isDirty.value = true;
});

const soOptions = computed(() => salesOrders.value.filter((s) => s.customerId === customerId.value).map((s) => ({ value: s.id, title: s.documentNumber })));
const fieldErrors = computed(() => ({
  customer: submitted.value && !customerId.value ? 'Select a customer' : undefined,
  title: submitted.value && title.value.trim().length < 3 ? 'Enter at least 3 characters' : undefined,
  dueDate: startDate.value && dueDate.value && dueDate.value < startDate.value ? 'Due date cannot be before start date' : undefined,
}));

function confirmDiscard() {
  if (leaveGuard.leave()) return;
  discardOpen.value = false;
  isDirty.value = false;
  tabBack(() => (existing.value ? open(`/projects/${existing.value.id}`, existing.value.title, 'mdi-briefcase-outline', 'project', existing.value.id) : router.push('/projects')));
}

function handleDiscard() {
  if (isDirty.value) {
    discardOpen.value = true;
    return;
  }
  tabBack(() => (existing.value ? open(`/projects/${existing.value.id}`, existing.value.title, 'mdi-briefcase-outline', 'project', existing.value.id) : router.push('/projects')));
}

async function save() {
  submitted.value = true;
  error.value = null;
  if (fieldErrors.value.customer || fieldErrors.value.title || fieldErrors.value.dueDate) {
    error.value = fieldErrors.value.dueDate ?? 'Please fix the highlighted fields';
    return;
  }
  saving.value = true;
  const payload = {
    customerId: customerId.value!,
    title: title.value.trim(),
    description: description.value.trim() || null,
    status: status.value,
    startDate: startDate.value || null,
    dueDate: dueDate.value || null,
    ownerId: ownerId.value,
    salesOrderId: salesOrderId.value,
    version: existing.value?.version,
  };
  try {
    const p = existing.value ? await projectsApi.updateProject(existing.value.id, payload) : await projectsApi.createProject(payload);
    isDirty.value = false;
    open(`/projects/${p.id}`, p.title, 'mdi-briefcase-outline', 'project', p.id);
  } catch (err) {
    error.value = err instanceof Error ? err.message : 'The project could not be saved';
  } finally {
    saving.value = false;
  }
}
</script>

<template>
  <div class="wp-page pa-4 pa-md-6">
    <PageHeader :title="existing ? `Edit ${existing.number}` : 'New project'" subtitle="The responsible person must be a user of this company. A linked sales order must belong to the same customer.">
      <template #actions>
        <v-btn variant="outlined" class="text-none" :disabled="saving" @click="handleDiscard">Discard</v-btn>
        <v-btn color="primary" elevation="0" class="text-none" prepend-icon="mdi-content-save-outline" :loading="saving" :disabled="loading" @click="save">Save</v-btn>
      </template>
    </PageHeader>
    <LoadingState v-if="loading" :rows="3" :columns="3" />
    <template v-else>
      <v-alert v-if="error" type="error" variant="tonal" density="compact" class="mb-4">{{ error }}</v-alert>
      <section class="wp-card">
        <div class="wp-form-grid">
          <v-autocomplete v-model="customerId" :items="customers.map((c) => ({ value: c.id, title: c.name }))" label="Customer *" density="comfortable" variant="outlined" :error-messages="fieldErrors.customer" @update:model-value="salesOrderId = null" />
          <v-text-field v-model="title" label="Title *" density="comfortable" variant="outlined" maxlength="200" :error-messages="fieldErrors.title" />
          <v-select v-model="status" :items="(Object.keys(PROJECT_STATUS) as ProjectStatus[]).map((s) => ({ value: s, title: PROJECT_STATUS[s].label }))" label="Status" density="comfortable" variant="outlined" />
          <v-select v-model="ownerId" :items="users.map((u) => ({ value: u.id, title: u.fullName }))" label="Responsible" clearable density="comfortable" variant="outlined" />
          <AppDatePicker v-model="startDate" label="Start date" />
          <AppDatePicker v-model="dueDate" label="Due date" />
          <v-select v-if="registry.isModuleInstalled('sales')" v-model="salesOrderId" :items="soOptions" label="Linked sales order" clearable no-data-text="No orders for this customer" density="comfortable" variant="outlined" />
        </div>
        <v-textarea v-model="description" label="Description" rows="3" auto-grow density="comfortable" variant="outlined" maxlength="5000" class="mt-2" />
      </section>
    </template>
    <ConfirmDialog
      v-model="discardOpen"
      title="Discard changes?"
      message="Your unsaved changes to this project will be lost."
      confirm-text="Discard"
      cancel-text="Keep editing"
      color="error"
      icon="mdi-alert-outline"
      @confirm="confirmDiscard"
    />
  </div>
</template>
