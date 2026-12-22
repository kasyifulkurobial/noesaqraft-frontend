<script setup lang="ts">
import { computed, onMounted, ref, watch } from 'vue';
import { useRoute } from 'vue-router';
import type {
  AttributeCreateVariant,
  AttributeDisplayType,
  ProductAttributeDto,
} from '@nusa-erp/core-manifest';
import { variantsApi } from '@/features/products/variants.service';
import { useAuthStore } from '@/stores/auth';
import { useRecordForm } from '@/composables/useRecordForm';
import { useRecordTitle } from '@/composables/useRecordTitle';
import RecordHeader from '@/components/common/RecordHeader.vue';
import RecordFormBody from '@/components/common/RecordFormBody.vue';
import RecordFormDialogs from '@/components/common/RecordFormDialogs.vue';
import MoneyField from '@/components/common/MoneyField.vue';
import NumberField from '@/components/common/NumberField.vue';
import { INT_MAX } from '@/components/common/number-limits';
import LoadingState from '@/components/common/LoadingState.vue';
import EmptyState from '@/components/common/EmptyState.vue';

const LIST_PATH = '/products/attributes';

const DISPLAY_TYPE_OPTIONS: Array<{ title: string; value: AttributeDisplayType }> = [
  { title: 'Radio', value: 'RADIO' },
  { title: 'Pills', value: 'PILLS' },
  { title: 'Select', value: 'SELECT' },
  { title: 'Color', value: 'COLOR' },
  { title: 'Multi-checkbox', value: 'MULTI' },
  { title: 'Image', value: 'IMAGE' },
];

const CREATE_VARIANT_OPTIONS: Array<{ title: string; value: AttributeCreateVariant }> = [
  { title: 'Instantly', value: 'ALWAYS' },
  { title: 'Dynamically', value: 'DYNAMIC' },
  { title: 'Never', value: 'NO_VARIANT' },
];

interface EditableAttributeValue {
  key: number;
  id?: string;
  name: string;
  code: string;
  isCustom: boolean;
  htmlColor: string;
  priceExtra: number | null;
}

let valKey = 1;
const blankValue = (): EditableAttributeValue => ({
  key: valKey++,
  name: '',
  code: '',
  isCustom: false,
  htmlColor: '#1664C0',
  priceExtra: 0,
});

const route = useRoute();
const auth = useAuthStore();
const id = computed(() => (route.params.id && route.params.id !== 'new' ? String(route.params.id) : undefined));
const isEdit = computed(() => Boolean(id.value));
const canManage = computed(() => auth.hasPermission('products.create') || auth.hasPermission('products.update'));

const form = ref({
  name: '',
  displayType: 'RADIO' as AttributeDisplayType,
  createVariant: 'ALWAYS' as AttributeCreateVariant,
  sequence: 10 as number | null,
  isActive: true,
  values: [blankValue()] as EditableAttributeValue[],
});

const savedName = ref('');
const activeTab = ref<'values'>('values');
const loading = ref(true);
const loadError = ref<string | null>(null);
const showErrors = ref(false);

watch(
  () => form.value.displayType,
  (next) => {
    if (next === 'MULTI') {
      form.value.createVariant = 'NO_VARIANT';
    }
  },
);

function autoCodeFromName(row: EditableAttributeValue) {
  if (row.id) return;
  if (!row.code.trim() && row.name.trim()) {
    row.code = row.name
      .trim()
      .replace(/[^A-Za-z0-9]/g, '')
      .slice(0, 10)
      .toUpperCase();
  }
}

function addValueRow() {
  form.value.values.push(blankValue());
}

function removeValueRow(index: number) {
  form.value.values.splice(index, 1);
}

const errors = computed(() => {
  const f = form.value;
  return {
    name: !f.name.trim()
      ? 'Enter the attribute name'
      : f.name.trim().length < 2
        ? 'Attribute name must be at least 2 characters'
        : '',
    values:
      f.values.length === 0
        ? 'Add at least one attribute value'
        : f.values.some((v) => !v.name.trim() || !v.code.trim())
          ? 'Every value needs a name and SKU code (1–10 letters/digits)'
          : '',
  };
});
const shown = (key: keyof typeof errors.value) => (showErrors.value ? errors.value[key] : '');

const recordForm = useRecordForm(form, {
  listPath: LIST_PATH,
  recordPath: (rid) => `${LIST_PATH}/${rid}`,
  canManage,
  isEdit,
  save,
});

useRecordTitle(() => savedName.value, true);

function applyAttribute(attr: ProductAttributeDto) {
  savedName.value = attr.name;
  form.value = {
    name: attr.name,
    displayType: attr.displayType ?? 'RADIO',
    createVariant: attr.createVariant ?? 'ALWAYS',
    sequence: attr.sequence,
    isActive: attr.isActive ?? true,
    values: (attr.values ?? []).map((v) => ({
      key: valKey++,
      id: v.id,
      name: v.name,
      code: v.code,
      isCustom: Boolean(v.isCustom),
      htmlColor: v.htmlColor || '#1664C0',
      priceExtra: Number(v.priceExtra ?? 0),
    })),
  };
}

onMounted(async () => {
  try {
    if (id.value) {
      const attr = await variantsApi.getAttribute(id.value);
      applyAttribute(attr);
      recordForm.markClean();
    }
  } catch (err) {
    loadError.value = err instanceof Error ? err.message : 'The attribute could not be loaded';
  } finally {
    loading.value = false;
  }
});

async function save() {
  showErrors.value = true;
  if (Object.values(errors.value).some(Boolean)) return;

  const f = form.value;
  const mappedValues = f.values.map((v, idx) => ({
    id: v.id,
    name: v.name.trim(),
    code: v.code.trim().toUpperCase(),
    isCustom: f.displayType === 'MULTI' ? false : v.isCustom,
    htmlColor: f.displayType === 'COLOR' ? v.htmlColor || '#1664C0' : null,
    sequence: (idx + 1) * 10,
    priceExtra: Number(v.priceExtra ?? 0),
  }));

  await recordForm.commit(async () => {
    if (isEdit.value && id.value) {
      const all = await variantsApi.updateAttribute(id.value, {
        name: f.name.trim(),
        displayType: f.displayType,
        createVariant: f.createVariant,
        sequence: f.sequence ?? 0,
        isActive: f.isActive,
        values: mappedValues,
      });
      const updated = all.find((a) => a.id === id.value);
      if (updated) applyAttribute(updated);
      return { id: id.value, title: f.name.trim() };
    }
    const all = await variantsApi.createAttribute({
      name: f.name.trim(),
      displayType: f.displayType,
      createVariant: f.createVariant,
      sequence: f.sequence ?? 0,
      isActive: f.isActive,
      values: mappedValues,
    });
    const created = all.find((a) => a.name.toLowerCase() === f.name.trim().toLowerCase()) ?? all[0];
    if (created) {
      applyAttribute(created);
      return { id: created.id, title: created.name };
    }
    return { id: '', title: f.name.trim() };
  });
}
</script>

<template>
  <div class="wp-page pa-4 pa-md-6">
    <LoadingState v-if="loading" :rows="4" :columns="2" />
    <EmptyState
      v-else-if="loadError"
      icon="mdi-alert-circle-outline"
      title="The attribute could not be loaded"
      :description="loadError"
    />

    <template v-else>
      <RecordHeader
        :title="isEdit ? savedName : 'New attribute'"
        :subtitle="isEdit ? undefined : 'Define how customers pick variants or options (Radio, Pills, Color, Multi-checkbox) and default extra prices.'"
        :status="!form.isActive ? { label: 'Archived', color: 'var(--erp-text-secondary)', bg: 'var(--erp-surface-raised)' } : null"
        :actions="recordForm.actions.value"
      />

      <v-alert
        v-if="recordForm.error.value"
        type="error"
        variant="tonal"
        density="compact"
        class="mb-4"
        closable
        @click:close="recordForm.error.value = null"
      >
        {{ recordForm.error.value }}
      </v-alert>

      <RecordFormBody :readonly="recordForm.readonly.value" @submit="save">
        <v-card variant="outlined">
          <div class="pa-4 pa-md-6">
            <h2 class="wp-section-title">Attribute details</h2>
            <v-row>
              <v-col cols="12" md="6">
                <v-row>
                  <v-col cols="12">
                    <v-text-field
                      v-model="form.name"
                      label="Attribute name *"
                      placeholder="e.g. Brand, Color, Size"
                      variant="outlined"
                      density="comfortable"
                      maxlength="60"
                      hide-details="auto"
                      :error-messages="shown('name')"
                    />
                  </v-col>
                  <v-col cols="12">
                    <div class="text-caption text-medium-emphasis mb-1">Display Type</div>
                    <v-radio-group v-model="form.displayType" inline color="primary" density="comfortable" hide-details>
                      <v-radio v-for="opt in DISPLAY_TYPE_OPTIONS" :key="opt.value" :label="opt.title" :value="opt.value" />
                    </v-radio-group>
                  </v-col>
                  <v-col cols="12">
                    <div class="text-caption text-medium-emphasis mb-1">Variant Creation</div>
                    <v-radio-group
                      v-model="form.createVariant"
                      inline
                      color="primary"
                      density="comfortable"
                      :disabled="form.displayType === 'MULTI'"
                      hide-details
                    >
                      <v-radio v-for="opt in CREATE_VARIANT_OPTIONS" :key="opt.value" :label="opt.title" :value="opt.value" />
                    </v-radio-group>
                  </v-col>
                </v-row>
              </v-col>

              <v-col cols="12" md="6">
                <v-row>
                  <v-col cols="12">
                    <NumberField
                      v-model="form.sequence"
                      label="Sequence"
                      integer
                      nullable
                      :min="0"
                      :max="INT_MAX"
                      variant="outlined"
                      density="comfortable"
                      hide-details="auto"
                    />
                  </v-col>
                  <v-col cols="12" class="py-1">
                    <v-switch v-model="form.isActive" label="Active" color="primary" density="comfortable" hide-details />
                  </v-col>
                </v-row>
              </v-col>
            </v-row>
          </div>

          <v-divider />

          <v-tabs v-model="activeTab" density="comfortable" color="primary" class="px-4">
            <v-tab value="values" class="text-none">Attribute Values ({{ form.values.length }})</v-tab>
          </v-tabs>

          <v-divider />

          <v-window v-model="activeTab" class="pa-4 pa-md-6">
            <v-window-item value="values">
              <v-alert v-if="shown('values')" type="warning" variant="tonal" density="compact" class="mb-3">
                {{ shown('values') }}
              </v-alert>

              <v-table density="comfortable">
                <thead>
                  <tr>
                    <th>Value *</th>
                    <th style="width: 140px">SKU Code *</th>
                    <th v-if="form.displayType !== 'MULTI'" style="width: 110px">Free text</th>
                    <th v-if="form.displayType === 'COLOR'" style="width: 140px">Color</th>
                    <th style="width: 180px">Default Extra Price</th>
                    <th v-if="!recordForm.readonly.value" style="width: 56px" />
                  </tr>
                </thead>
                <tbody>
                  <tr v-for="(val, idx) in form.values" :key="val.key">
                    <td class="py-2">
                      <v-text-field
                        v-model="val.name"
                        placeholder="e.g. Black, Large"
                        variant="outlined"
                        density="compact"
                        maxlength="60"
                        hide-details
                        @blur="autoCodeFromName(val)"
                      />
                    </td>
                    <td class="py-2">
                      <v-text-field
                        v-model="val.code"
                        placeholder="e.g. BLK"
                        variant="outlined"
                        density="compact"
                        maxlength="10"
                        hide-details
                        @update:model-value="val.code = String($event || '').replace(/[^A-Za-z0-9]/g, '').toUpperCase()"
                      />
                    </td>
                    <td v-if="form.displayType !== 'MULTI'" class="py-2">
                      <v-checkbox-btn v-model="val.isCustom" color="primary" />
                    </td>
                    <td v-if="form.displayType === 'COLOR'" class="py-2">
                      <div class="d-flex align-center ga-2">
                        <input
                          v-model="val.htmlColor"
                          type="color"
                          :disabled="recordForm.readonly.value"
                          style="width: 30px; height: 30px; border: 1px solid var(--erp-border-control); border-radius: 4px; cursor: pointer"
                        />
                        <code class="text-caption">{{ val.htmlColor }}</code>
                      </div>
                    </td>
                    <td class="py-2">
                      <MoneyField v-model="val.priceExtra" variant="outlined" density="compact" hide-details />
                    </td>
                    <td v-if="!recordForm.readonly.value" class="py-2 text-center">
                      <v-btn
                        icon="mdi-trash-can-outline"
                        size="small"
                        variant="text"
                        color="error"
                        :disabled="form.values.length <= 1"
                        @click="removeValueRow(idx)"
                      />
                    </td>
                  </tr>
                </tbody>
              </v-table>

              <div v-if="!recordForm.readonly.value" class="mt-3">
                <v-btn variant="text" color="primary" class="text-none" prepend-icon="mdi-plus" @click="addValueRow">
                  Add a line
                </v-btn>
              </div>
            </v-window-item>
          </v-window>
        </v-card>
      </RecordFormBody>
    </template>

    <RecordFormDialogs
      v-model:discard-open="recordForm.discardOpen.value"
      v-model:delete-open="recordForm.deleteOpen.value"
      v-model:notice="recordForm.notice.value"
      :deleting="recordForm.deleting.value"
      :delete-message="`Delete attribute &quot;${savedName}&quot;?`"
      @confirm-discard="recordForm.confirmDiscard"
      @confirm-delete="recordForm.erase(() => variantsApi.deleteAttribute(id!))"
    />
  </div>
</template>
