<script setup lang="ts">
/**
 * "Email Template" field of a follow-up level, as in Odoo: read mode shows a link to the template; editing offers a
 * search list with "Search more…", where a new template can be made without leaving the unsaved level.
 */
import { computed, onMounted, ref } from 'vue';
import type { MailTemplateDto } from '@nusa-erp/core-manifest';
import { mailTemplatesApi } from '@/features/collaboration/mail-templates.service';

const props = defineProps<{
  modelValue: string | null;
  /** Name of the linked template, shown before (or without) the list being readable */
  name?: string | null;
  readonly: boolean;
  error?: string;
  /** Text a new template starts with */
  defaults: { subject: string; body: string };
}>();
const emit = defineEmits<{ 'update:modelValue': [id: string | null]; open: [id: string, name: string] }>();

const templates = ref<MailTemplateDto[]>([]);
onMounted(async () => {
  templates.value = await mailTemplatesApi.getMailTemplates('res.partner').catch(() => []);
});

const current = computed(() => templates.value.find((t) => t.id === props.modelValue) ?? null);
const currentName = computed(() => current.value?.name ?? props.name ?? '');
const items = computed(() => {
  const list = templates.value.map((t) => ({ id: t.id, name: t.name }));
  if (props.modelValue && !current.value) list.push({ id: props.modelValue, name: currentName.value });
  return list;
});

const dialog = ref(false);
const creating = ref(false);
const saving = ref(false);
const failure = ref<string | null>(null);
const search = ref('');
const draft = ref({ name: '', subject: '', body: '' });
const found = computed(() => {
  const q = search.value.trim().toLowerCase();
  return templates.value.filter((t) => !q || `${t.name} ${t.description ?? ''}`.toLowerCase().includes(q));
});

function openDialog() {
  search.value = '';
  creating.value = false;
  failure.value = null;
  dialog.value = true;
}

function startNew() {
  draft.value = { name: '', ...props.defaults };
  failure.value = null;
  creating.value = true;
}

function choose(id: string) {
  emit('update:modelValue', id);
  dialog.value = false;
}

async function create() {
  saving.value = true;
  failure.value = null;
  try {
    const made = await mailTemplatesApi.createMailTemplate({ ...draft.value, model: 'res.partner' });
    templates.value = [...templates.value, made].sort((a, b) => a.name.localeCompare(b.name));
    choose(made.id);
  } catch (err) {
    failure.value = err instanceof Error ? err.message : 'The template could not be created';
  } finally {
    saving.value = false;
  }
}
</script>

<template>
  <div class="template-field">
    <template v-if="readonly">
      <span class="wp-muted">Email Template</span>
      <a v-if="modelValue" class="text-primary font-weight-medium text-decoration-none" :href="`/invoicing/email-templates/${modelValue}`" @click.prevent="emit('open', modelValue, currentName)">{{ currentName }}</a>
      <span v-else>—</span>
    </template>
    <template v-else>
      <v-autocomplete
        :model-value="modelValue"
        :items="items"
        item-title="name"
        item-value="id"
        label="Email Template *"
        variant="outlined"
        density="compact"
        hide-details="auto"
        :error-messages="error"
        @update:model-value="(v: string | null) => emit('update:modelValue', v)"
      >
        <template #append-item>
          <v-divider />
          <v-list-item title="Search more…" prepend-icon="mdi-magnify" @click="openDialog" />
        </template>
      </v-autocomplete>
      <v-btn
        v-if="modelValue"
        icon="mdi-open-in-new"
        variant="text"
        size="small"
        aria-label="Open email template"
        title="Open email template"
        @click="emit('open', modelValue, currentName)"
      />
    </template>

    <v-dialog v-model="dialog" max-width="900">
      <v-card :title="creating ? 'New email template' : 'Search: Email Template'">
        <v-card-text>
          <v-alert v-if="failure" type="error" variant="tonal" density="compact" class="mb-3">{{ failure }}</v-alert>
          <template v-if="creating">
            <v-text-field v-model="draft.name" label="Template name *" maxlength="150" variant="outlined" density="compact" />
            <v-text-field v-model="draft.subject" label="Subject *" maxlength="255" variant="outlined" density="compact" />
            <v-textarea v-model="draft.body" label="Body *" rows="8" auto-grow maxlength="10000" variant="outlined" density="compact" hide-details />
          </template>
          <template v-else>
            <v-text-field v-model="search" placeholder="Search..." aria-label="Search email templates" prepend-inner-icon="mdi-magnify" variant="outlined" density="compact" hide-details class="mb-3" />
            <v-table class="wp-table" density="compact">
              <thead><tr><th>Name</th><th>Owner</th><th>Template Description</th></tr></thead>
              <tbody>
                <tr v-for="t in found" :key="t.id" class="wp-clickable" tabindex="0" @click="choose(t.id)" @keydown.enter="choose(t.id)">
                  <td>{{ t.name }}</td>
                  <td>{{ t.ownerName ?? '' }}</td>
                  <td>{{ t.description ?? '' }}</td>
                </tr>
                <tr v-if="!found.length"><td colspan="3" class="wp-muted">No email template found</td></tr>
              </tbody>
            </v-table>
          </template>
        </v-card-text>
        <v-card-actions>
          <template v-if="creating">
            <v-btn color="primary" variant="flat" class="text-none" :loading="saving" :disabled="!draft.name.trim() || !draft.subject.trim() || !draft.body.trim()" @click="create">Save</v-btn>
            <v-btn variant="text" class="text-none" @click="creating = false">Back</v-btn>
          </template>
          <template v-else>
            <v-btn color="primary" variant="flat" class="text-none" @click="startNew">New</v-btn>
            <v-btn variant="text" class="text-none" @click="dialog = false">Close</v-btn>
          </template>
        </v-card-actions>
      </v-card>
    </v-dialog>
  </div>
</template>

<style scoped>
.template-field {
  display: flex;
  align-items: center;
  gap: 12px;
  flex: 1 1 280px;
}
</style>
