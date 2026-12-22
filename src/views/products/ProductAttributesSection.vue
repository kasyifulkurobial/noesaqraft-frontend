<script setup lang="ts">
import { computed, ref, watch } from 'vue';
import type {
  AttributeCreateVariant,
  AttributeDisplayType,
  ProductAttributeDto,
  ProductTemplateDetailDto,
} from '@nusa-erp/core-manifest';
import { variantsApi } from '@/features/products/variants.service';
import { useTabNavigation } from '@/composables/useTabNavigation';

export interface PendingAttributeLine {
  attributeId: string;
  valueIds: string[];
}

const props = withDefaults(
  defineProps<{
    productId?: string;
    templateDetail?: ProductTemplateDetailDto | null;
    allAttributes: ProductAttributeDto[];
    variantSelection: 'CONFIGURATOR' | 'GRID';
    readonly?: boolean;
    pendingLines?: PendingAttributeLine[];
  }>(),
  {
    productId: undefined,
    templateDetail: null,
    readonly: false,
    pendingLines: () => [],
  },
);

const emit = defineEmits<{
  'update:variantSelection': [value: 'CONFIGURATOR' | 'GRID'];
  'update:pendingLines': [lines: PendingAttributeLine[]];
  updated: [template: ProductTemplateDetailDto];
  attributeCreated: [attributes: ProductAttributeDto[]];
}>();

const open = useTabNavigation('products');

const busy = ref(false);
const error = ref<string | null>(null);

// Inline "Add a line" state inside table
const isAddingLine = ref(false);
const draftAttributeId = ref<string | null>(null);
const draftValueIds = ref<string[]>([]);

// Search: Attribute modal (Odoo style)
const searchModalOpen = ref(false);
const searchQuery = ref('');

// Quick Create Attribute modal (from Search: Attribute -> New)
const createAttrOpen = ref(false);
const createBusy = ref(false);
const createError = ref<string | null>(null);
const newAttr = ref({
  name: '',
  displayType: 'RADIO' as AttributeDisplayType,
  createVariant: 'ALWAYS' as AttributeCreateVariant,
  values: [{ name: '', code: '' }],
});

const displayTypeLabels: Record<AttributeDisplayType, string> = {
  RADIO: 'Radio',
  PILLS: 'Pills',
  SELECT: 'Select',
  COLOR: 'Color',
  MULTI: 'Multi-checkbox',
  IMAGE: 'Image',
};

const createVariantLabels: Record<AttributeCreateVariant, string> = {
  ALWAYS: 'Instantly',
  DYNAMIC: 'Dynamically',
  NO_VARIANT: 'Never',
};

const activeLines = computed(() => {
  if (props.templateDetail) {
    return props.templateDetail.attributes.map((a) => ({
      attribute: a,
      selectedValueIds: a.selectedValueIds && a.selectedValueIds.length > 0 ? a.selectedValueIds : a.values.map((v) => v.id),
    }));
  }
  return props.pendingLines
    .map((line) => {
      const attr = props.allAttributes.find((a) => a.id === line.attributeId);
      if (!attr) return null;
      return {
        attribute: attr,
        selectedValueIds: line.valueIds.length > 0 ? line.valueIds : attr.values.map((v) => v.id),
      };
    })
    .filter((x): x is { attribute: ProductAttributeDto; selectedValueIds: string[] } => x !== null);
});

const attachedIds = computed(() => new Set(activeLines.value.map((l) => l.attribute.id)));
const availableAttributes = computed(() => props.allAttributes.filter((a) => a.isActive && !attachedIds.value.has(a.id)));
const canAddMore = computed(() => activeLines.value.length < 3);

const filteredSearchAttributes = computed(() => {
  const q = searchQuery.value.trim().toLowerCase();
  return availableAttributes.value.filter((a) => !q || a.name.toLowerCase().includes(q));
});

const draftAttributeObj = computed(() =>
  draftAttributeId.value ? props.allAttributes.find((a) => a.id === draftAttributeId.value) ?? null : null,
);

watch(draftAttributeId, (nextId) => {
  if (!nextId) {
    draftValueIds.value = [];
    return;
  }
  const attr = props.allAttributes.find((a) => a.id === nextId);
  if (attr) {
    draftValueIds.value = attr.values.map((v) => v.id);
    commitAttributeAttach(nextId, draftValueIds.value);
  }
});

function startAddLine() {
  if (props.readonly || !canAddMore.value) return;
  error.value = null;
  draftAttributeId.value = null;
  draftValueIds.value = [];
  isAddingLine.value = true;
}

function cancelAddLine() {
  isAddingLine.value = false;
  draftAttributeId.value = null;
  draftValueIds.value = [];
}

async function commitAttributeAttach(attributeId: string, valueIds: string[]) {
  if (props.templateDetail) {
    busy.value = true;
    error.value = null;
    try {
      const tpl = await variantsApi.attachTemplateAttribute(props.templateDetail.id, attributeId, valueIds);
      isAddingLine.value = false;
      draftAttributeId.value = null;
      emit('updated', tpl);
    } catch (err: any) {
      error.value = err?.message || 'Could not attach attribute';
    } finally {
      busy.value = false;
    }
  } else if (props.productId) {
    busy.value = true;
    error.value = null;
    try {
      const tpl = await variantsApi.promoteFromProduct(props.productId, attributeId, props.variantSelection, valueIds);
      isAddingLine.value = false;
      draftAttributeId.value = null;
      emit('updated', tpl);
    } catch (err: any) {
      error.value = err?.message || 'Could not attach attribute';
    } finally {
      busy.value = false;
    }
  } else {
    emit('update:pendingLines', [...props.pendingLines, { attributeId, valueIds }]);
    isAddingLine.value = false;
    draftAttributeId.value = null;
  }
}

async function onRowValuesChange(attributeId: string, nextValueIds: string[]) {
  if (props.readonly) return;
  if (props.templateDetail) {
    busy.value = true;
    error.value = null;
    try {
      const tpl = await variantsApi.updateTemplateAttributeValues(props.templateDetail.id, attributeId, nextValueIds);
      emit('updated', tpl);
    } catch (err: any) {
      error.value = err?.message || 'Could not update attribute values';
    } finally {
      busy.value = false;
    }
  } else {
    emit(
      'update:pendingLines',
      props.pendingLines.map((l) => (l.attributeId === attributeId ? { ...l, valueIds: nextValueIds } : l)),
    );
  }
}

async function removeLine(attributeId: string) {
  if (props.readonly) return;
  if (props.templateDetail) {
    busy.value = true;
    error.value = null;
    try {
      const tpl = await variantsApi.detachTemplateAttribute(props.templateDetail.id, attributeId);
      emit('updated', tpl);
    } catch (err: any) {
      error.value = err?.message || 'Could not remove attribute';
    } finally {
      busy.value = false;
    }
  } else {
    emit(
      'update:pendingLines',
      props.pendingLines.filter((l) => l.attributeId !== attributeId),
    );
  }
}

function openSearchMore() {
  searchQuery.value = '';
  searchModalOpen.value = true;
}

function pickFromSearchModal(attr: ProductAttributeDto) {
  searchModalOpen.value = false;
  commitAttributeAttach(
    attr.id,
    attr.values.map((v) => v.id),
  );
}

function openNewAttrModal() {
  createError.value = null;
  newAttr.value = {
    name: '',
    displayType: 'RADIO',
    createVariant: 'ALWAYS',
    values: [{ name: '', code: '' }],
  };
  createAttrOpen.value = true;
}

function addNewAttrValueRow() {
  newAttr.value.values.push({ name: '', code: '' });
}

function autoCodeFromName(val: { name: string; code: string }) {
  if (!val.code && val.name.trim()) {
    val.code = val.name
      .replace(/[^A-Za-z0-9]/g, '')
      .toUpperCase()
      .slice(0, 6);
  }
}

async function submitCreateAttr() {
  createError.value = null;
  if (newAttr.value.name.trim().length < 2) {
    createError.value = 'Attribute name must be at least 2 characters';
    return;
  }
  const cleanValues = newAttr.value.values
    .map((v) => ({
      name: v.name.trim(),
      code: (v.code.trim() || v.name.replace(/[^A-Za-z0-9]/g, '').slice(0, 6)).toUpperCase(),
    }))
    .filter((v) => v.name && /^[A-Za-z0-9]{1,10}$/.test(v.code));

  if (cleanValues.length === 0) {
    createError.value = 'Add at least one valid value (with alphanumeric code)';
    return;
  }

  createBusy.value = true;
  try {
    const updatedList = await variantsApi.createAttribute({
      name: newAttr.value.name.trim(),
      displayType: newAttr.value.displayType,
      createVariant: newAttr.value.createVariant,
      values: cleanValues,
    });
    emit('attributeCreated', updatedList);
    const created = updatedList.find((a) => a.name.toLowerCase() === newAttr.value.name.trim().toLowerCase());
    createAttrOpen.value = false;
    searchModalOpen.value = false;
    if (created) {
      await commitAttributeAttach(
        created.id,
        created.values.map((v) => v.id),
      );
    }
  } catch (err: any) {
    createError.value = err?.message || 'Could not create attribute';
  } finally {
    createBusy.value = false;
  }
}

function valueChipStyle(attr: ProductAttributeDto, valueId: string) {
  const val = attr.values.find((v) => v.id === valueId);
  if (val?.htmlColor) {
    return { borderColor: val.htmlColor, backgroundColor: `${val.htmlColor}24` };
  }
  return undefined;
}
</script>

<template>
  <div class="product-attributes-section">
    <v-alert v-if="error" type="error" variant="tonal" density="compact" class="mb-3" closable @click:close="error = null">
      {{ error }}
    </v-alert>

    <div class="wp-table-scroll mb-3">
      <v-table density="comfortable" class="attr-table">
        <thead>
          <tr>
            <th class="text-left" style="width: 240px">Attribute</th>
            <th class="text-left">Values</th>
            <th class="text-right" style="width: 210px" />
          </tr>
        </thead>
        <tbody>
          <tr v-for="line in activeLines" :key="line.attribute.id">
            <td class="text-left font-weight-medium">
              <div class="d-flex align-center ga-2">
                <v-icon icon="mdi-drag" size="16" class="text-medium-emphasis" />
                <span>{{ line.attribute.name }}</span>
              </div>
            </td>
            <td class="text-left">
              <div v-if="readonly" class="d-flex flex-wrap ga-1 py-1">
                <v-chip
                  v-for="vid in line.selectedValueIds"
                  :key="vid"
                  size="small"
                  variant="tonal"
                  :style="valueChipStyle(line.attribute, vid)"
                >
                  {{ line.attribute.values.find((v) => v.id === vid)?.name || vid }}
                </v-chip>
              </div>
              <v-autocomplete
                v-else
                :model-value="line.selectedValueIds"
                :items="line.attribute.values"
                item-title="name"
                item-value="id"
                placeholder="Select values..."
                multiple
                chips
                closable-chips
                density="compact"
                variant="underlined"
                hide-details
                :disabled="busy"
                @update:model-value="onRowValuesChange(line.attribute.id, $event as string[])"
              />
            </td>
            <td class="text-right">
              <v-btn
                size="x-small"
                variant="tonal"
                class="text-none mr-1"
                @click="open(`/products/attributes/${line.attribute.id}`, line.attribute.name, 'mdi-format-list-checks', 'attribute-detail', line.attribute.id)"
              >
                Configure
              </v-btn>
              <v-btn
                v-if="templateDetail"
                size="x-small"
                variant="text"
                color="primary"
                class="text-none mr-1"
                @click="open(`/products/templates/${templateDetail.id}`, templateDetail.name, 'mdi-shape-plus-outline', 'template', templateDetail.id)"
              >
                View
              </v-btn>
              <v-btn
                v-if="!readonly"
                icon="mdi-trash-can-outline"
                size="x-small"
                variant="text"
                color="error"
                :disabled="busy"
                aria-label="Remove attribute"
                @click="removeLine(line.attribute.id)"
              />
            </td>
          </tr>

          <!-- Inline Odoo "Add a line" edit row inside tbody -->
          <tr v-if="!readonly && isAddingLine">
            <td class="text-left">
              <v-autocomplete
                v-model="draftAttributeId"
                :items="availableAttributes"
                item-title="name"
                item-value="id"
                placeholder="Select attribute..."
                density="compact"
                variant="underlined"
                hide-details
                autofocus
                :disabled="busy"
              >
                <template #append-item>
                  <v-divider />
                  <v-list-item
                    title="Search more..."
                    prepend-icon="mdi-magnify"
                    class="text-primary font-weight-medium"
                    @click="openSearchMore"
                  />
                </template>
              </v-autocomplete>
            </td>
            <td class="text-left">
              <v-autocomplete
                v-if="draftAttributeObj"
                v-model="draftValueIds"
                :items="draftAttributeObj.values"
                item-title="name"
                item-value="id"
                placeholder="Select values..."
                multiple
                chips
                closable-chips
                density="compact"
                variant="underlined"
                hide-details
                disabled
              />
              <span v-else class="text-caption text-medium-emphasis">Pick an attribute first</span>
            </td>
            <td class="text-right">
              <v-btn
                icon="mdi-close"
                size="x-small"
                variant="text"
                aria-label="Cancel add line"
                @click="cancelAddLine"
              />
            </td>
          </tr>

          <!-- "Add a line" row inside the table (Odoo style) -->
          <tr v-if="!readonly && canAddMore && !isAddingLine">
            <td colspan="3" class="text-left">
              <button type="button" class="odoo-add-line" @click="startAddLine">
                Add a line
              </button>
            </td>
          </tr>

          <tr v-if="readonly && activeLines.length === 0">
            <td colspan="3" class="text-left text-medium-emphasis py-3">
              No attributes configured yet.
            </td>
          </tr>
        </tbody>
      </v-table>
    </div>

    <p class="text-caption text-medium-emphasis mb-4">
      Warning: adding or deleting attributes will delete and recreate existing variants and lead to the loss of their possible customizations.
    </p>

    <section class="wp-doc-section">
      <h2 class="wp-doc-section-title">SALES VARIANT SELECTION</h2>
      <v-radio-group
        :model-value="variantSelection"
        hide-details
        density="compact"
        :readonly="readonly"
        :disabled="readonly"
        @update:model-value="emit('update:variantSelection', $event as 'CONFIGURATOR' | 'GRID')"
      >
        <v-radio label="Product Configurator" value="CONFIGURATOR" color="primary" />
        <v-radio label="Order Grid Entry" value="GRID" color="primary" />
      </v-radio-group>
    </section>

    <!-- Search: Attribute Modal (Odoo style) -->
    <v-dialog v-model="searchModalOpen" max-width="760">
      <v-card>
        <v-card-title class="d-flex align-center justify-space-between pt-4 px-5">
          <span>Search: Attribute</span>
          <v-btn icon="mdi-close" variant="text" density="compact" @click="searchModalOpen = false" />
        </v-card-title>
        <v-card-text class="px-5 py-2">
          <v-text-field
            v-model="searchQuery"
            placeholder="Search..."
            prepend-inner-icon="mdi-magnify"
            variant="outlined"
            density="compact"
            hide-details
            clearable
            class="mb-3"
          />
          <v-table density="comfortable" hover class="attr-table">
            <thead>
              <tr>
                <th class="text-left">Attribute</th>
                <th class="text-left">Display Type</th>
                <th class="text-left">Variant Creation</th>
              </tr>
            </thead>
            <tbody>
              <tr
                v-for="attr in filteredSearchAttributes"
                :key="attr.id"
                class="clickable-row"
                @click="pickFromSearchModal(attr)"
              >
                <td class="text-left font-weight-medium">{{ attr.name }}</td>
                <td class="text-left">{{ displayTypeLabels[attr.displayType] || attr.displayType }}</td>
                <td class="text-left">{{ createVariantLabels[attr.createVariant] || attr.createVariant }}</td>
              </tr>
              <tr v-if="filteredSearchAttributes.length === 0">
                <td colspan="3" class="text-center text-medium-emphasis py-4">No matching attributes found.</td>
              </tr>
            </tbody>
          </v-table>
        </v-card-text>
        <v-card-actions class="px-5 pb-4">
          <v-btn color="primary" variant="flat" class="text-none" @click="openNewAttrModal">New</v-btn>
          <v-btn variant="text" class="text-none" @click="searchModalOpen = false">Close</v-btn>
        </v-card-actions>
      </v-card>
    </v-dialog>

    <!-- Create New Attribute Modal -->
    <v-dialog v-model="createAttrOpen" max-width="560" persistent>
      <v-card>
        <v-card-title class="pt-4 px-5">New Attribute</v-card-title>
        <v-card-text class="px-5 py-2">
          <v-alert v-if="createError" type="error" variant="tonal" density="compact" class="mb-3">{{ createError }}</v-alert>
          <v-text-field v-model="newAttr.name" label="Attribute Name *" variant="outlined" density="comfortable" class="mb-3" />
          <div class="d-flex ga-3 mb-3">
            <v-autocomplete
              v-model="newAttr.displayType"
              :items="[
                { value: 'RADIO', title: 'Radio' },
                { value: 'PILLS', title: 'Pills' },
                { value: 'SELECT', title: 'Select' },
                { value: 'COLOR', title: 'Color' },
                { value: 'MULTI', title: 'Multi-checkbox' },
              ]"
              label="Display Type"
              variant="outlined"
              density="comfortable"
            />
            <v-autocomplete
              v-model="newAttr.createVariant"
              :items="[
                { value: 'ALWAYS', title: 'Instantly' },
                { value: 'DYNAMIC', title: 'Dynamically' },
                { value: 'NO_VARIANT', title: 'Never' },
              ]"
              label="Variant Creation"
              variant="outlined"
              density="comfortable"
            />
          </div>
          <div class="text-caption font-weight-bold text-medium-emphasis mb-2">Attribute Values</div>
          <div v-for="(val, idx) in newAttr.values" :key="idx" class="d-flex ga-2 mb-2 align-center">
            <v-text-field
              v-model="val.name"
              label="Value *"
              variant="outlined"
              density="compact"
              hide-details
              @blur="autoCodeFromName(val)"
            />
            <v-text-field
              v-model="val.code"
              label="SKU Code *"
              variant="outlined"
              density="compact"
              hide-details
              style="max-width: 140px"
            />
            <v-btn
              v-if="newAttr.values.length > 1"
              icon="mdi-close"
              size="small"
              variant="text"
              @click="newAttr.values.splice(idx, 1)"
            />
          </div>
          <v-btn variant="text" color="primary" size="small" class="text-none" prepend-icon="mdi-plus" @click="addNewAttrValueRow">
            Add value
          </v-btn>
        </v-card-text>
        <v-card-actions class="px-5 pb-4">
          <v-spacer />
          <v-btn variant="text" class="text-none" :disabled="createBusy" @click="createAttrOpen = false">Cancel</v-btn>
          <v-btn color="primary" variant="flat" class="text-none" :loading="createBusy" @click="submitCreateAttr">Save &amp; Add</v-btn>
        </v-card-actions>
      </v-card>
    </v-dialog>
  </div>
</template>

<style scoped>
.attr-table {
  border: 1px solid rgba(var(--v-border-color), 0.14);
  border-radius: 8px;
}

.odoo-add-line {
  background: none;
  border: none;
  padding: 4px 0;
  color: var(--erp-primary);
  font-size: 13px;
  font-weight: 600;
  cursor: pointer;
}

.odoo-add-line:hover {
  text-decoration: underline;
}

.clickable-row {
  cursor: pointer;
}
</style>
