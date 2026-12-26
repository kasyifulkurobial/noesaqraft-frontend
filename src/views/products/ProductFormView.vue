<script setup lang="ts">
import { ref, computed, watch } from 'vue';
import { useRoute } from 'vue-router';
import type {
  MailTemplateDto,
  ProductAttributeDto,
  ProductComboDto,
  ProductListItemDto,
  ProductTagDto,
  ProductTemplateDetailDto,
  ProductType,
  PurchaseBillingPolicy,
  SalesInvoicePolicy,
  TrackingMethod,
} from '@nusa-erp/core-manifest';
import { useProductsStore, type CreateProductPayload, type UpdateProductPayload } from '@/stores/products';
import { useAuthStore } from '@/stores/auth';
import { useWorkspaceStore } from '@/stores/workspace';
import { useModuleRegistryStore } from '@/stores/moduleRegistry';
import { useLeaveGuard } from '@/composables/useLeaveGuard';
import { useTabBack, useTabNavigation } from '@/composables/useTabNavigation';
import { useCompanyTaxes } from '@/features/taxes/useCompanyTaxes';
import { productsApiService } from '@/features/products/products.service';
import { productExtrasApi } from '@/features/products/product-extras.service';
import { mailTemplatesApi } from '@/features/collaboration/mail-templates.service';
import { variantsApi } from '@/features/products/variants.service';
import ProductPricesSection from './ProductPricesSection.vue';
import ProductPackagingSection from './ProductPackagingSection.vue';
import ProductVendorsSection from './ProductVendorsSection.vue';
import ProductAttributesSection, { type PendingAttributeLine } from './ProductAttributesSection.vue';
import PageHeader from '@/components/common/PageHeader.vue';
import RecordSmartButtons, { type SmartButtonItem } from '@/components/common/RecordSmartButtons.vue';
import ConfirmDialog from '@/components/common/ConfirmDialog.vue';
import LoadingState from '@/components/common/LoadingState.vue';
import { useProductStockButtons } from '@/features/inventory/composables/useInventorySmartButtons';
import { usePosOrdersButton } from '@/features/pos/composables/usePosSmartButtons';
import { useProductSalesButton } from '@/features/sales/composables/useSalesSmartButtons';

const route = useRoute();
const productsStore = useProductsStore();
const authStore = useAuthStore();
const workspaceStore = useWorkspaceStore();
const registry = useModuleRegistryStore();
const open = useTabNavigation('products');

const hasInventory = computed(() => registry.isModuleInstalled('inventory'));
const hasPurchase = computed(() => registry.isModuleInstalled('purchase'));
const hasSales = computed(() => registry.isModuleInstalled('sales'));
const hasInvoicing = computed(() => registry.isModuleInstalled('invoicing'));
const hasAccounting = computed(() => registry.isModuleInstalled('accounting'));
const hasPriceLists = computed(() => hasSales.value || registry.isModuleInstalled('retail') || registry.isModuleInstalled('pos'));

const isEditMode = computed(() => !!route.params.id && route.params.id !== 'new');
const productId = computed(() => (isEditMode.value ? (route.params.id as string) : ''));

type FormTab = 'general' | 'attributes' | 'sales' | 'prices' | 'purchase' | 'inventory' | 'accounting';
const activeTab = ref<FormTab>('general');

// Form States
const name = ref('');
const isFavorite = ref(false);
const internalReference = ref('');
const barcode = ref('');
const description = ref('');
const quotationDescription = ref('');
const saleWarning = ref('');
const optionalProductIds = ref<string[]>([]);
const comboIds = ref<string[]>([]);
const tagIds = ref<string[]>([]);
const productType = ref<ProductType>('GOODS');
const purchasePolicy = ref<PurchaseBillingPolicy>('ORDERED');
const salesInvoicePolicy = ref<SalesInvoicePolicy>('ORDERED');
type SplitMethod = 'EQUAL' | 'BY_QUANTITY' | 'BY_CURRENT_COST' | 'BY_WEIGHT' | 'BY_VOLUME';
const landedCostOk = ref(false);
const landedCostSplitMethod = ref<SplitMethod>('EQUAL');
const weight = ref<number | null>(null);
const volume = ref<number | null>(null);
const splitMethodItems = [
  { value: 'EQUAL', title: 'Equal' },
  { value: 'BY_QUANTITY', title: 'By Quantity' },
  { value: 'BY_CURRENT_COST', title: 'By Current Cost' },
  { value: 'BY_WEIGHT', title: 'By Weight' },
  { value: 'BY_VOLUME', title: 'By Volume' },
];
const trackingMethod = ref<TrackingMethod>('NONE');
const useExpirationDate = ref(false);
const expirationTimeDays = ref<number | null>(null);
const useTimeDays = ref<number | null>(null);
const removalTimeDays = ref<number | null>(null);
const alertTimeDays = ref<number | null>(null);
const categoryId = ref<string | null>(null);
const avataxCategoryId = ref<string | null>(null);
const invoiceMailTemplateId = ref<string | null>(null);
const baseUomId = ref('');
const purchaseUomId = ref<string | null>(null);
const salePrice = ref<number>(0);
const purchasePrice = ref<number>(0);
const canBeSold = ref(true);
const canBePurchased = ref(true);
const saleTaxCodeId = ref<string | null>(null);
const purchaseTaxCodeId = ref<string | null>(null);
const templateId = ref<string | null>(null);
const isChildVariant = ref(false);
const variantValues = ref<Array<{ attributeName: string; valueName: string }>>([]);
const imageUpdatedAt = ref<string | null>(null);
const imagePreviewUrl = ref<string | null>(null);
const pendingImageFile = ref<File | null>(null);
const imageInput = ref<HTMLInputElement | null>(null);
const imageBusy = ref(false);
const imageError = ref<string | null>(null);
const currentImageSrc = computed(() => {
  if (imagePreviewUrl.value) return imagePreviewUrl.value;
  if (isEditMode.value && imageUpdatedAt.value) {
    return productsApiService.imageUrl(productId.value, imageUpdatedAt.value);
  }
  return null;
});

// Variant / Attribute State
const templateDetail = ref<ProductTemplateDetailDto | null>(null);
const allAttributes = ref<ProductAttributeDto[]>([]);
const variantSelection = ref<'CONFIGURATOR' | 'GRID'>('CONFIGURATOR');
const pendingAttributeLines = ref<PendingAttributeLine[]>([]);

// Inline Create Avatax Category Modal
const avataxDialogOpen = ref(false);
const avataxSaving = ref(false);
const avataxError = ref<string | null>(null);
const avataxDraft = ref({ code: '', description: '' });

// Inline Create Email Template Modal
const mailDialogOpen = ref(false);
const mailSaving = ref(false);
const mailError = ref<string | null>(null);
const mailDraft = ref({ name: '', subject: '', body: '' });

const saleTaxes = useCompanyTaxes();
const purchaseTaxes = useCompanyTaxes();
const taxItems = (codes: typeof saleTaxes.codes.value, keep: string | null) =>
  codes.filter((c) => c.isActive || c.id === keep).map((c) => ({ value: c.id, title: c.name }));

const productTags = ref<ProductTagDto[]>([]);
const combos = ref<ProductComboDto[]>([]);
const mailTemplates = ref<MailTemplateDto[]>([]);
const allProducts = ref<ProductListItemDto[]>([]);

// UI States
const loadedName = ref('');
// Sent back on save, so a form opened before someone else's change does not overwrite it
const loadedUpdatedAt = ref<string | undefined>(undefined);
const isLoading = ref(true);
let formLoadSeq = 0;
const isSubmitting = ref(false);
const formErrors = ref<Record<string, string>>({});
const submitError = ref<string | null>(null);
const isDirty = ref(false);
const isDiscardConfirmOpen = ref(false);
const leaveGuard = useLeaveGuard(isDirty, isDiscardConfirmOpen);

const formProductId = computed(() => (isEditMode.value ? productId.value : undefined));
const formStockButtons = useProductStockButtons(formProductId, computed(() => productType.value === 'GOODS'));
const formPosButtons = usePosOrdersButton('product', formProductId);
const formSalesButtons = useProductSalesButton(formProductId, computed(() => selectedBaseUom.value?.symbol || 'pcs'), 'product');
const smartButtons = computed<SmartButtonItem[]>(() => {
  if (!isEditMode.value) return [];
  const list: SmartButtonItem[] = [];
  if (templateId.value) {
    const tplName = templateDetail.value?.name || loadedName.value || 'Template';
    list.push({
      id: `form-variants-${templateId.value}`,
      icon: 'mdi-shape-plus-outline',
      label: 'Variants',
      count: templateDetail.value?.variantCount ?? 1,
      alwaysShow: true,
      onClick: () => open(`/products/variants?templateId=${templateId.value}`, `${tplName} Variants`, 'mdi-shape-plus-outline', 'variants', templateId.value!),
    });
  }
  return [...list, ...formSalesButtons.value, ...formStockButtons.value, ...formPosButtons.value];
});

async function loadFormData() {
  if (route.name !== 'products-edit' && route.name !== 'products-new') return;
  const seq = ++formLoadSeq;
  isLoading.value = true;
  submitError.value = null;

  await Promise.all([
    saleTaxes.load('SALE'),
    hasPurchase.value ? purchaseTaxes.load('PURCHASE') : Promise.resolve(),
    productsStore.categories.length === 0 ? productsStore.fetchCategories() : Promise.resolve(),
    productsStore.avataxCategories.length === 0 ? productsStore.fetchAvataxCategories() : Promise.resolve(),
    productsStore.uoms.length === 0 ? productsStore.fetchUoms() : Promise.resolve(),
    variantsApi.getAttributes().then((r) => {
      if (seq === formLoadSeq) allAttributes.value = r;
    }).catch(() => {}),
    productsApiService.getProducts({ isActive: true, limit: 100 }).then((r) => {
      if (seq === formLoadSeq) allProducts.value = r.data;
    }).catch(() => {}),
    productExtrasApi.getProductTags().then((r) => {
      if (seq === formLoadSeq) productTags.value = r;
    }).catch(() => {}),
    productExtrasApi.getComboChoices().then((r) => {
      if (seq === formLoadSeq) combos.value = r;
    }).catch(() => {}),
    mailTemplatesApi.getMailTemplates('').then((r) => {
      if (seq === formLoadSeq) mailTemplates.value = r.filter((t) => t.model !== 'res.partner');
    }).catch(() => {}),
  ]);

  if (seq !== formLoadSeq) return;

  if (!isEditMode.value) {
    canBePurchased.value = hasPurchase.value;
    const activeUoms = productsStore.uoms.filter((u) => u.isActive);
    const defaultUom = activeUoms.find((u) => u.isBaseUnit) || activeUoms[0];
    if (defaultUom) {
      baseUomId.value = defaultUom.id;
    }
  } else {
    try {
      const prod = await productsApiService.getProductById(productId.value);
      if (seq !== formLoadSeq) return;
      productsStore.currentProduct = prod;
      name.value = prod.name;
      isFavorite.value = Boolean(prod.isFavorite);
      internalReference.value = prod.internalReference || '';
      barcode.value = prod.barcode || '';
      description.value = prod.description || '';
      quotationDescription.value = prod.quotationDescription || '';
      saleWarning.value = prod.saleWarning || '';
      optionalProductIds.value = [...(prod.optionalProductIds ?? [])];
      comboIds.value = [...(prod.comboIds ?? [])];
      tagIds.value = [...(prod.tagIds ?? [])];
      productType.value = prod.productType;
      purchasePolicy.value = prod.purchasePolicy || 'ORDERED';
      salesInvoicePolicy.value = prod.salesInvoicePolicy || 'ORDERED';
      landedCostOk.value = prod.landedCostOk ?? false;
      landedCostSplitMethod.value = (prod.landedCostSplitMethod as SplitMethod | null) ?? 'EQUAL';
      weight.value = prod.weight ? Number(prod.weight) : null;
      volume.value = prod.volume ? Number(prod.volume) : null;
      trackingMethod.value = prod.trackingMethod || 'NONE';
      useExpirationDate.value = prod.useExpirationDate ?? false;
      expirationTimeDays.value = prod.expirationTimeDays ?? null;
      useTimeDays.value = prod.useTimeDays ?? null;
      removalTimeDays.value = prod.removalTimeDays ?? null;
      alertTimeDays.value = prod.alertTimeDays ?? null;
      categoryId.value = prod.categoryId || null;
      avataxCategoryId.value = prod.avataxCategoryId || null;
      invoiceMailTemplateId.value = prod.invoiceMailTemplateId || null;
      baseUomId.value = prod.baseUomId;
      purchaseUomId.value = prod.purchaseUomId || null;
      salePrice.value = parseFloat(prod.salePrice) || 0;
      purchasePrice.value = parseFloat(prod.purchasePrice ?? '0') || 0;
      saleTaxCodeId.value = prod.saleTaxCodeId;
      purchaseTaxCodeId.value = prod.purchaseTaxCodeId;
      canBeSold.value = prod.canBeSold;
      canBePurchased.value = prod.canBePurchased;
      templateId.value = prod.templateId ?? null;
      variantValues.value = prod.variantValues ?? [];
      imageUpdatedAt.value = prod.imageUpdatedAt ?? null;
      isChildVariant.value = route.query.variant === '1' && Boolean(prod.variantValues && prod.variantValues.length > 0);
      loadedName.value = prod.name;
      loadedUpdatedAt.value = prod.updatedAt;
      workspaceStore.updateTabTitle(`products:product-edit:${prod.id}`, `Edit ${prod.name}`);

      if (prod.templateId) {
        variantsApi.getTemplate(prod.templateId).then((tpl) => {
          if (seq !== formLoadSeq) return;
          templateDetail.value = tpl;
          variantSelection.value = tpl.variantSelection ?? 'CONFIGURATOR';
        }).catch(() => {});
      }
    } catch (err: any) {
      if (seq !== formLoadSeq) return;
      submitError.value = err?.message || 'Could not load the product for editing.';
    }
  }
  if (seq === formLoadSeq) {
    isLoading.value = false;
    setTimeout(() => (isDirty.value = false));
  }
}

watch(
  [isEditMode, productId, () => authStore.activeCompanyId],
  () => {
    loadFormData();
  },
  { immediate: true },
);

watch(
  [
    name, isFavorite, internalReference, barcode, description, quotationDescription, saleWarning,
    optionalProductIds, comboIds, tagIds, productType, purchasePolicy, salesInvoicePolicy,
    landedCostOk, landedCostSplitMethod, weight, volume, trackingMethod, useExpirationDate,
    expirationTimeDays, useTimeDays, removalTimeDays, alertTimeDays, categoryId, avataxCategoryId,
    invoiceMailTemplateId, baseUomId, purchaseUomId, salePrice, purchasePrice, canBeSold,
    canBePurchased, saleTaxCodeId, purchaseTaxCodeId,
  ],
  () => (isDirty.value = true),
  { deep: true },
);

// Changing attributes writes this product too: take its new version, or the next Save is refused as someone else's change.
// shortcut: a change by someone else made just before is adopted with it; compare field by field if that ever matters
async function onAttributesUpdated(tpl: ProductTemplateDetailDto) {
  templateDetail.value = tpl;
  templateId.value = tpl.id;
  if (isEditMode.value) loadedUpdatedAt.value = (await productsApiService.getProductById(productId.value))?.updatedAt ?? loadedUpdatedAt.value;
}

const selectedBaseUom = computed(() => productsStore.uoms.find((u) => u.id === baseUomId.value));
const selectableBaseUoms = computed(() => productsStore.uoms.filter((u) => u.isActive || u.id === baseUomId.value));
const compatiblePurchaseUoms = computed(() => {
  const active = productsStore.uoms.filter((u) => u.isActive || u.id === purchaseUomId.value);
  if (!selectedBaseUom.value) return active;
  return active.filter((u) => u.categoryId === selectedBaseUom.value!.categoryId);
});

watch(baseUomId, () => {
  if (!purchaseUomId.value || !selectedBaseUom.value) return;
  const currentPurchase = productsStore.uoms.find((u) => u.id === purchaseUomId.value);
  if (currentPurchase && currentPurchase.categoryId !== selectedBaseUom.value.categoryId) {
    purchaseUomId.value = null;
  }
});

const categorySelectItems = computed(() =>
  productsStore.categories
    .filter((c) => c.isActive !== false || c.id === categoryId.value)
    .map((c) => ({ id: c.id, title: c.completeName || c.name })),
);
const avataxItems = computed(() =>
  productsStore.avataxCategories.map((a) => ({ id: a.id, title: `[${a.code}] ${a.description}` })),
);
const optionalProductOptions = computed(() =>
  allProducts.value
    .filter((p) => p.id !== productId.value)
    .map((p) => ({ id: p.id, title: p.internalReference ? `[${p.internalReference}] ${p.name}` : p.name })),
);
const comboOptions = computed(() => combos.value.map((c) => ({ id: c.id, title: c.name })));
const mailTemplateOptions = computed(() => mailTemplates.value.map((m) => ({ id: m.id, title: m.name })));

function openCreateAvatax() {
  avataxError.value = null;
  avataxDraft.value = { code: '', description: '' };
  avataxDialogOpen.value = true;
}

async function submitAvatax() {
  avataxError.value = null;
  if (!avataxDraft.value.code.trim() || !avataxDraft.value.description.trim()) {
    avataxError.value = 'Enter both Avatax code and description';
    return;
  }
  avataxSaving.value = true;
  const created = await productsStore.createAvataxCategory({
    code: avataxDraft.value.code.trim().toUpperCase(),
    description: avataxDraft.value.description.trim(),
  });
  avataxSaving.value = false;
  if (!created) {
    avataxError.value = productsStore.error || 'Could not create Avatax category';
    return;
  }
  avataxCategoryId.value = created.id;
  avataxDialogOpen.value = false;
}

async function onImagePicked(e: Event) {
  const input = e.target as HTMLInputElement;
  const file = input.files?.[0];
  input.value = '';
  if (!file) return;
  imageError.value = null;
  if (!['image/png', 'image/jpeg'].includes(file.type)) {
    imageError.value = 'Product image must be PNG or JPEG.';
    return;
  }
  if (file.size > 512 * 1024) {
    imageError.value = 'Product image can be at most 512 KB.';
    return;
  }
  if (!isEditMode.value) {
    if (imagePreviewUrl.value) URL.revokeObjectURL(imagePreviewUrl.value);
    pendingImageFile.value = file;
    imagePreviewUrl.value = URL.createObjectURL(file);
    isDirty.value = true;
    return;
  }
  imageBusy.value = true;
  try {
    const res = await productsApiService.uploadImage(productId.value, file);
    imageUpdatedAt.value = res.imageUpdatedAt;
  } catch (err: any) {
    imageError.value = err?.message || 'Could not upload product image.';
  } finally {
    imageBusy.value = false;
  }
}

async function clearProductImage() {
  imageError.value = null;
  if (!isEditMode.value) {
    if (imagePreviewUrl.value) URL.revokeObjectURL(imagePreviewUrl.value);
    imagePreviewUrl.value = null;
    pendingImageFile.value = null;
    return;
  }
  imageBusy.value = true;
  try {
    await productsApiService.removeImage(productId.value);
    imageUpdatedAt.value = null;
  } catch (err: any) {
    imageError.value = err?.message || 'Could not remove product image.';
  } finally {
    imageBusy.value = false;
  }
}

function openCreateMailTemplate() {
  mailError.value = null;
  mailDraft.value = { name: '', subject: '', body: '' };
  mailDialogOpen.value = true;
}

async function submitMailTemplate() {
  mailError.value = null;
  if (!mailDraft.value.name.trim() || !mailDraft.value.subject.trim() || !mailDraft.value.body.trim()) {
    mailError.value = 'Fill in template name, subject, and body';
    return;
  }
  mailSaving.value = true;
  try {
    const created = await mailTemplatesApi.createMailTemplate({
      name: mailDraft.value.name.trim(),
      model: 'account.move',
      subject: mailDraft.value.subject.trim(),
      body: mailDraft.value.body.trim(),
      isActive: true,
    });
    mailTemplates.value = [...mailTemplates.value, created];
    invoiceMailTemplateId.value = created.id;
    mailDialogOpen.value = false;
  } catch (err: any) {
    mailError.value = err?.message || 'Could not create email template';
  } finally {
    mailSaving.value = false;
  }
}

function parseNullableDays(val: number | string | null | undefined): number | null {
  if (val === null || val === undefined || val === '') return null;
  const n = Number(val);
  return Number.isFinite(n) && n >= 0 ? n : null;
}

function handleDiscard() {
  if (isDirty.value) {
    isDiscardConfirmOpen.value = true;
  } else {
    navigateBack();
  }
}

function confirmDiscard() {
  if (leaveGuard.leave()) return;
  isDirty.value = false;
  isDiscardConfirmOpen.value = false;
  navigateBack();
}

function openDetail(id: string, title: string) {
  const qs = isChildVariant.value ? '?variant=1' : '';
  open(`/products/${id}${qs}`, title, 'mdi-package-variant-closed', 'product-detail', id);
}

const tabBack = useTabBack();
function navigateBack() {
  tabBack(() => {
    if (isEditMode.value) {
      openDetail(productId.value, loadedName.value || 'Product');
    } else {
      open('/products', 'Products', 'mdi-package-variant-closed', 'all');
    }
  });
}

async function handleSave() {
  formErrors.value = {};
  submitError.value = null;

  if (!name.value.trim()) {
    formErrors.value.name = 'Enter the product name';
  }
  if (!baseUomId.value) {
    formErrors.value.baseUomId = 'Select the base unit';
  }
  if (Number(salePrice.value) < 0) {
    formErrors.value.salePrice = 'The sales price cannot be negative';
  }
  if (Number(purchasePrice.value) < 0) {
    formErrors.value.purchasePrice = 'The purchase price cannot be negative';
  }
  if (Object.keys(formErrors.value).length > 0) {
    activeTab.value = 'general';
    return;
  }

  isSubmitting.value = true;

  try {
    const expDays = useExpirationDate.value ? parseNullableDays(expirationTimeDays.value) : null;
    const useDays = useExpirationDate.value ? parseNullableDays(useTimeDays.value) : null;
    const remDays = useExpirationDate.value ? parseNullableDays(removalTimeDays.value) : null;
    const alrtDays = useExpirationDate.value ? parseNullableDays(alertTimeDays.value) : null;

    if (isEditMode.value) {
      const payload: UpdateProductPayload = {
        updatedAt: loadedUpdatedAt.value,
        name: name.value.trim(),
        isFavorite: isFavorite.value,
        productType: productType.value,
        purchasePolicy: purchasePolicy.value,
        salesInvoicePolicy: salesInvoicePolicy.value,
        landedCostOk: productType.value === 'SERVICE' ? landedCostOk.value : false,
        landedCostSplitMethod: productType.value === 'SERVICE' && landedCostOk.value ? landedCostSplitMethod.value : undefined,
        weight: productType.value === 'GOODS' ? weight.value ?? 0 : undefined,
        volume: productType.value === 'GOODS' ? volume.value ?? 0 : undefined,
        trackingMethod: productType.value === 'GOODS' ? trackingMethod.value : 'NONE',
        useExpirationDate: productType.value === 'GOODS' ? useExpirationDate.value : false,
        expirationTimeDays: expDays,
        useTimeDays: useDays,
        removalTimeDays: remDays,
        alertTimeDays: alrtDays,
        internalReference: internalReference.value.trim() || null,
        barcode: barcode.value.trim() || null,
        description: description.value.trim() || null,
        quotationDescription: quotationDescription.value.trim() || null,
        saleWarning: saleWarning.value.trim() || null,
        optionalProductIds: optionalProductIds.value,
        comboIds: productType.value === 'COMBO' ? comboIds.value : [],
        tagIds: tagIds.value,
        categoryId: categoryId.value || null,
        avataxCategoryId: avataxCategoryId.value || null,
        invoiceMailTemplateId: invoiceMailTemplateId.value || null,
        baseUomId: baseUomId.value,
        purchaseUomId: purchaseUomId.value || null,
        salePrice: Number(salePrice.value) || 0,
        purchasePrice: Number(purchasePrice.value) || 0,
        saleTaxCodeId: saleTaxCodeId.value,
        purchaseTaxCodeId: purchaseTaxCodeId.value,
        canBeSold: canBeSold.value,
        canBePurchased: canBePurchased.value,
      };

      const updated = await productsStore.updateProduct(productId.value, payload);
      if (!updated) {
        throw new Error(productsStore.error || 'Could not update the product');
      }
      loadedUpdatedAt.value = updated.updatedAt;
      if (templateId.value && templateDetail.value && templateDetail.value.variantSelection !== variantSelection.value) {
        await variantsApi.updateTemplate(templateId.value, { variantSelection: variantSelection.value });
      }
      isDirty.value = false;
      openDetail(updated.id, updated.name);
    } else {
      const payload: CreateProductPayload = {
        name: name.value.trim(),
        isFavorite: isFavorite.value,
        productType: productType.value,
        purchasePolicy: purchasePolicy.value,
        salesInvoicePolicy: salesInvoicePolicy.value,
        landedCostOk: productType.value === 'SERVICE' ? landedCostOk.value : false,
        landedCostSplitMethod: productType.value === 'SERVICE' && landedCostOk.value ? landedCostSplitMethod.value : undefined,
        weight: productType.value === 'GOODS' ? weight.value ?? 0 : undefined,
        volume: productType.value === 'GOODS' ? volume.value ?? 0 : undefined,
        trackingMethod: productType.value === 'GOODS' ? trackingMethod.value : 'NONE',
        useExpirationDate: productType.value === 'GOODS' ? useExpirationDate.value : false,
        expirationTimeDays: expDays,
        useTimeDays: useDays,
        removalTimeDays: remDays,
        alertTimeDays: alrtDays,
        internalReference: internalReference.value.trim() || undefined,
        barcode: barcode.value.trim() || undefined,
        description: description.value.trim() || undefined,
        quotationDescription: quotationDescription.value.trim() || null,
        saleWarning: saleWarning.value.trim() || null,
        optionalProductIds: optionalProductIds.value,
        comboIds: productType.value === 'COMBO' ? comboIds.value : [],
        tagIds: tagIds.value,
        categoryId: categoryId.value || undefined,
        avataxCategoryId: avataxCategoryId.value || null,
        invoiceMailTemplateId: invoiceMailTemplateId.value || null,
        baseUomId: baseUomId.value,
        purchaseUomId: purchaseUomId.value || undefined,
        salePrice: Number(salePrice.value) || 0,
        purchasePrice: Number(purchasePrice.value) || 0,
        saleTaxCodeId: saleTaxCodeId.value,
        purchaseTaxCodeId: purchaseTaxCodeId.value,
        canBeSold: canBeSold.value,
        canBePurchased: canBePurchased.value,
      };

      const created = await productsStore.createProduct(payload);
      if (!created) {
        throw new Error(productsStore.error || 'Could not create the product');
      }
      if (pendingImageFile.value) {
        await productsApiService.uploadImage(created.id, pendingImageFile.value).catch(() => {});
      }
      for (const line of pendingAttributeLines.value) {
        if (line.attributeId) {
          await variantsApi.promoteFromProduct(
            created.id,
            line.attributeId,
            variantSelection.value,
            line.valueIds,
          );
        }
      }
      isDirty.value = false;
      openDetail(created.id, created.name);
    }
  } catch (err: any) {
    submitError.value = err.message || 'Could not save the product';
  } finally {
    isSubmitting.value = false;
  }
}
</script>

<template>
  <div class="wp-page product-form">
    <PageHeader
      :title="isEditMode ? `Edit product ${loadedName}`.trim() : 'New product'"
      subtitle="Identity, pricing, sales, and inventory configuration."
    >
      <template #actions>
        <v-btn variant="outlined" class="text-none" :disabled="isSubmitting" @click="handleDiscard">Discard</v-btn>
        <v-btn
          color="primary"
          variant="flat"
          class="text-none"
          prepend-icon="mdi-content-save-outline"
          :loading="isSubmitting"
          :disabled="isLoading"
          @click="handleSave"
        >
          Save
        </v-btn>
      </template>
    </PageHeader>

    <RecordSmartButtons v-if="isEditMode && smartButtons.length" :items="smartButtons" compact class="mb-3" />

    <v-alert v-if="submitError" type="error" variant="tonal" density="compact" class="mb-4" closable @click:close="submitError = null">
      {{ submitError }}
    </v-alert>

    <LoadingState v-if="isLoading" :rows="5" :columns="2" />

    <form v-else class="wp-card" @submit.prevent="handleSave">
      <!-- Odoo Header -->
      <div class="odoo-form-head mb-4">
        <div class="d-flex align-start justify-space-between ga-4">
          <div class="flex-grow-1 min-width-0">
            <div class="d-flex align-center ga-2 mb-2">
              <v-btn
                :icon="isFavorite ? 'mdi-star' : 'mdi-star-outline'"
                :color="isFavorite ? 'amber-darken-2' : 'default'"
                variant="text"
                aria-label="Favorite"
                @click="isFavorite = !isFavorite"
              />
              <v-text-field
                v-model="name"
                label="Product Name *"
                placeholder="e.g. Acoustic Bloc Screens"
                variant="outlined"
                density="comfortable"
                hide-details="auto"
                :error-messages="formErrors.name"
                class="flex-grow-1"
              />
            </div>

            <div v-if="isChildVariant && variantValues.length" class="d-flex flex-wrap ga-1 mb-2 pl-12">
              <v-chip v-for="(vv, idx) in variantValues" :key="idx" size="small" variant="tonal" color="primary">
                {{ vv.attributeName }}: {{ vv.valueName }}
              </v-chip>
            </div>

            <div class="usage-row pl-12">
              <v-checkbox v-model="canBeSold" label="Sales" color="primary" hide-details density="compact" />
              <v-checkbox v-if="hasPurchase" v-model="canBePurchased" label="Purchase" color="primary" hide-details density="compact" />
            </div>
          </div>

          <!-- Odoo Product Image Box -->
          <div class="odoo-image-wrap">
            <input
              ref="imageInput"
              type="file"
              accept="image/png,image/jpeg"
              class="d-none"
              @change="onImagePicked"
            />
            <div
              class="odoo-image-box"
              :class="{ 'has-image': !!currentImageSrc }"
              title="Upload product image (PNG/JPEG, max 512 KB)"
              @click="imageInput?.click()"
            >
              <img v-if="currentImageSrc" :src="currentImageSrc" alt="Product image" class="odoo-image-img" />
              <div v-else class="odoo-image-placeholder">
                <v-icon icon="mdi-camera-plus-outline" size="28" color="grey-darken-1" />
                <span>Image</span>
              </div>
              <div class="odoo-image-overlay" @click.stop>
                <v-btn
                  icon="mdi-pencil-outline"
                  size="x-small"
                  variant="flat"
                  color="white"
                  :loading="imageBusy"
                  aria-label="Change product image"
                  @click="imageInput?.click()"
                />
                <v-btn
                  v-if="currentImageSrc"
                  icon="mdi-trash-can-outline"
                  size="x-small"
                  variant="flat"
                  color="error"
                  :loading="imageBusy"
                  aria-label="Remove product image"
                  @click="clearProductImage"
                />
              </div>
            </div>
            <div v-if="imageError" class="text-caption text-error mt-1 text-right" style="max-width: 140px">
              {{ imageError }}
            </div>
          </div>
        </div>
      </div>

      <v-tabs v-model="activeTab" density="compact" color="primary" class="odoo-tabs">
        <v-tab value="general" prepend-icon="mdi-information-outline">General Information</v-tab>
        <v-tab v-if="!isChildVariant" value="attributes" prepend-icon="mdi-shape-plus-outline">Attributes &amp; Variants</v-tab>
        <v-tab value="sales" prepend-icon="mdi-cart-outline">Sales</v-tab>
        <v-tab v-if="isEditMode && hasPriceLists" value="prices" prepend-icon="mdi-tag-multiple-outline">Prices</v-tab>
        <v-tab v-if="hasPurchase" value="purchase" prepend-icon="mdi-store-outline">Purchase</v-tab>
        <v-tab v-if="hasInventory && productType === 'GOODS'" value="inventory" prepend-icon="mdi-warehouse">Inventory</v-tab>
        <v-tab v-if="hasInvoicing || hasAccounting" value="accounting" prepend-icon="mdi-receipt-text-outline">Accounting</v-tab>
      </v-tabs>

      <div class="odoo-tab-panel">
        <v-window v-model="activeTab">
        <!-- Tab 1: General Information (Balanced 2-column layout) -->
        <v-window-item value="general" class="pt-4">
          <v-row>
            <v-col cols="12" md="6">
              <div class="d-flex flex-column ga-4">
                <div class="product-type-row">
                  <span class="product-type-label">Product Type</span>
                  <v-radio-group v-model="productType" inline hide-details density="comfortable" aria-label="Product type">
                    <v-radio label="Goods" value="GOODS" color="primary" />
                    <v-radio label="Service" value="SERVICE" color="primary" />
                    <v-radio label="Combo" value="COMBO" color="primary" />
                  </v-radio-group>
                </div>

                <v-autocomplete
                  v-if="canBeSold"
                  v-model="salesInvoicePolicy"
                  :items="[
                    { value: 'ORDERED', title: 'Ordered quantities' },
                    { value: 'DELIVERED', title: 'Delivered quantities' },
                  ]"
                  label="Invoicing Policy"
                  variant="outlined"
                  density="comfortable"
                  hide-details="auto"
                />

                <v-autocomplete
                  v-if="productType === 'COMBO'"
                  v-model="comboIds"
                  :items="comboOptions"
                  item-title="title"
                  item-value="id"
                  label="Combo Choices"
                  placeholder="Select combo choice groups..."
                  multiple
                  chips
                  closable-chips
                  clearable
                  variant="outlined"
                  density="comfortable"
                  hide-details="auto"
                />

                <v-autocomplete
                  v-model="categoryId"
                  :items="categorySelectItems"
                  item-title="title"
                  item-value="id"
                  label="Category"
                  clearable
                  variant="outlined"
                  density="comfortable"
                  hide-details="auto"
                />

                <v-text-field
                  v-model="internalReference"
                  label="Internal Reference"
                  variant="outlined"
                  density="comfortable"
                  hide-details="auto"
                />

                <v-text-field
                  v-model="barcode"
                  label="Barcode"
                  variant="outlined"
                  density="comfortable"
                  hide-details="auto"
                />
              </div>
            </v-col>

            <v-col cols="12" md="6">
              <div class="d-flex flex-column ga-4">
                <div class="inline-pair">
                  <v-text-field
                    v-model="salePrice"
                    type="number"
                    min="0"
                    label="Sales Price"
                    prefix="Rp"
                    variant="outlined"
                    density="comfortable"
                    hide-details="auto"
                    class="flex-grow-1"
                    :error-messages="formErrors.salePrice"
                  />
                  <span class="pair-sep">per</span>
                  <v-autocomplete
                    v-model="baseUomId"
                    :items="selectableBaseUoms"
                    item-title="name"
                    item-value="id"
                    label="Base Unit *"
                    variant="outlined"
                    density="comfortable"
                    hide-details="auto"
                    class="flex-grow-1"
                    :error-messages="formErrors.baseUomId"
                  />
                </div>

                <v-autocomplete
                  v-if="saleTaxes.isPkp.value"
                  v-model="saleTaxCodeId"
                  :items="taxItems(saleTaxes.codes.value, saleTaxCodeId)"
                  label="Sales Taxes"
                  placeholder="No tax"
                  clearable
                  variant="outlined"
                  density="comfortable"
                  hide-details="auto"
                />

                <div class="inline-pair">
                  <v-autocomplete
                    v-model="avataxCategoryId"
                    :items="avataxItems"
                    item-title="title"
                    item-value="id"
                    label="Avatax Category"
                    clearable
                    variant="outlined"
                    density="comfortable"
                    hide-details="auto"
                    class="flex-grow-1"
                  />
                  <v-btn
                    variant="tonal"
                    color="primary"
                    class="text-none inline-action-btn"
                    prepend-icon="mdi-plus"
                    @click="openCreateAvatax"
                  >
                    New
                  </v-btn>
                </div>

                <v-text-field
                  v-model="purchasePrice"
                  type="number"
                  min="0"
                  label="Cost"
                  prefix="Rp"
                  :suffix="selectedBaseUom ? `per ${selectedBaseUom.symbol}` : undefined"
                  variant="outlined"
                  density="comfortable"
                  hide-details="auto"
                  :error-messages="formErrors.purchasePrice"
                />

                <v-autocomplete
                  v-if="hasPurchase && saleTaxes.isPkp.value"
                  v-model="purchaseTaxCodeId"
                  :items="taxItems(purchaseTaxes.codes.value, purchaseTaxCodeId)"
                  label="Purchase Taxes"
                  placeholder="No tax"
                  clearable
                  variant="outlined"
                  density="comfortable"
                  hide-details="auto"
                />

                <v-text-field
                  :model-value="authStore.activeCompany?.name || 'Visible to all'"
                  label="Company"
                  variant="outlined"
                  density="comfortable"
                  hide-details="auto"
                  readonly
                />
              </div>
            </v-col>
          </v-row>

          <section class="wp-doc-section mt-6">
            <h2 class="wp-doc-section-title">INTERNAL NOTES</h2>
            <v-textarea
              v-model="description"
              placeholder="This note is only for internal purposes."
              variant="outlined"
              rows="3"
              auto-grow
              hide-details="auto"
            />
          </section>
        </v-window-item>

        <!-- Tab 2: Attributes & Variants -->
        <v-window-item v-if="!isChildVariant" value="attributes" class="pt-1">
          <ProductAttributesSection
            v-model:variant-selection="variantSelection"
            v-model:pending-lines="pendingAttributeLines"
            :product-id="isEditMode ? productId : undefined"
            :template-detail="templateDetail"
            :all-attributes="allAttributes"
            :readonly="false"
            @updated="onAttributesUpdated"
            @attribute-created="(attrs) => { allAttributes = attrs; }"
          />
        </v-window-item>

        <!-- Tab 3: Sales (Odoo balanced 2x2 grid) -->
        <v-window-item value="sales" class="pt-1">
          <v-row>
            <v-col cols="12" md="6">
              <section class="wp-doc-section">
                <h2 class="wp-doc-section-title">UPSELL &amp; CROSS-SELL</h2>
                <ProductPackagingSection
                  v-if="isEditMode && productType === 'GOODS'"
                  :product-id="productId"
                  :base-uom-symbol="selectedBaseUom?.symbol || 'pcs'"
                  :readonly="false"
                  compact
                  class="mb-3"
                />
                <v-autocomplete
                  v-model="optionalProductIds"
                  :items="optionalProductOptions"
                  item-title="title"
                  item-value="id"
                  label="Optional Products"
                  placeholder="Recommend when adding to quotation..."
                  multiple
                  chips
                  closable-chips
                  clearable
                  variant="outlined"
                  density="comfortable"
                  hide-details="auto"
                />
              </section>
            </v-col>

            <v-col cols="12" md="6">
              <section class="wp-doc-section">
                <h2 class="wp-doc-section-title">EXTRA INFO</h2>
                <v-autocomplete
                  v-model="tagIds"
                  :items="productTags"
                  item-title="name"
                  item-value="id"
                  label="Tags"
                  placeholder="Select product tags..."
                  multiple
                  chips
                  closable-chips
                  clearable
                  variant="outlined"
                  density="comfortable"
                  hide-details="auto"
                />
              </section>
            </v-col>
          </v-row>

          <v-row class="mt-2">
            <v-col cols="12" md="6">
              <section class="wp-doc-section">
                <h2 class="wp-doc-section-title">QUOTATION DESCRIPTION</h2>
                <v-textarea
                  v-model="quotationDescription"
                  placeholder="Printed on customer quotations &amp; sales orders..."
                  variant="outlined"
                  rows="3"
                  auto-grow
                  hide-details="auto"
                />
              </section>
            </v-col>

            <v-col cols="12" md="6">
              <section class="wp-doc-section">
                <h2 class="wp-doc-section-title">WARNING ON SALES ORDERS</h2>
                <v-textarea
                  v-model="saleWarning"
                  placeholder="e.g. This product is defective."
                  variant="outlined"
                  rows="3"
                  auto-grow
                  hide-details="auto"
                />
              </section>
            </v-col>
          </v-row>
        </v-window-item>

        <!-- Tab 4: Prices -->
        <v-window-item v-if="isEditMode && hasPriceLists" value="prices" class="pt-1">
          <ProductPricesSection
            :product-id="productId"
            :template-id="templateId ?? undefined"
            :product-name="name"
            :base-uom-symbol="selectedBaseUom?.symbol || 'pcs'"
            :variants="templateDetail?.variants ?? []"
            :readonly="false"
          />
        </v-window-item>

        <!-- Tab 5: Purchase -->
        <v-window-item v-if="hasPurchase" value="purchase" class="pt-4">
          <v-row class="mb-4">
            <v-col cols="12" md="6">
              <v-autocomplete
                v-model="purchaseUomId"
                :items="compatiblePurchaseUoms"
                item-title="name"
                item-value="id"
                label="Purchase Unit"
                hint="Leave empty to use the base unit"
                persistent-hint
                clearable
                variant="outlined"
                density="comfortable"
              />
            </v-col>
            <v-col cols="12" md="6">
              <v-autocomplete
                v-if="canBePurchased && productType === 'GOODS'"
                v-model="purchasePolicy"
                :items="[
                  { value: 'ORDERED', title: 'Ordered quantities' },
                  { value: 'RECEIVED', title: 'Received quantities' },
                ]"
                label="Purchase Control Policy"
                hint="Controls whether vendor bills are based on ordered or received quantities"
                persistent-hint
                variant="outlined"
                density="comfortable"
              />
            </v-col>
            <v-col v-if="hasInventory && productType === 'SERVICE' && canBePurchased" cols="12" md="6">
              <v-checkbox
                v-model="landedCostOk"
                label="Is a landed cost"
                hint="Freight, insurance or duty spread over received goods"
                persistent-hint
                density="compact"
                color="primary"
              />
            </v-col>
            <v-col v-if="hasInventory && productType === 'SERVICE' && canBePurchased && landedCostOk" cols="12" md="6">
              <v-autocomplete
                v-model="landedCostSplitMethod"
                :items="splitMethodItems"
                label="Default split method"
                variant="outlined"
                density="comfortable"
              />
            </v-col>
          </v-row>
          <ProductVendorsSection
            v-if="isEditMode"
            :product-id="productId"
            :default-uom-id="purchaseUomId || baseUomId"
            :can-be-purchased="canBePurchased"
            :readonly="false"
          />
        </v-window-item>

        <!-- Tab 6: Inventory -->
        <v-window-item v-if="hasInventory && productType === 'GOODS'" value="inventory" class="pt-4">
          <section class="wp-doc-section mb-4">
            <h2 class="wp-doc-section-title">LOGISTICS</h2>
            <v-row>
              <v-col cols="12" md="6">
                <v-text-field
                  v-model.number="weight"
                  type="number"
                  min="0"
                  step="any"
                  label="Weight"
                  suffix="kg"
                  variant="outlined"
                  density="comfortable"
                  hide-details="auto"
                />
              </v-col>
              <v-col cols="12" md="6">
                <v-text-field
                  v-model.number="volume"
                  type="number"
                  min="0"
                  step="any"
                  label="Volume"
                  suffix="m³"
                  variant="outlined"
                  density="comfortable"
                  hide-details="auto"
                />
              </v-col>
            </v-row>
          </section>

          <section class="wp-doc-section">
            <h2 class="wp-doc-section-title">TRACEABILITY &amp; EXPIRY</h2>
            <v-row>
              <v-col cols="12" md="6">
                <v-autocomplete
                  v-model="trackingMethod"
                  :items="[
                    { value: 'NONE', title: 'No tracking' },
                    { value: 'LOT', title: 'By unique lots' },
                    { value: 'SERIAL', title: 'By unique serial number' },
                  ]"
                  label="Tracking method"
                  hint="Enables traceability for each batch or single unit"
                  persistent-hint
                  variant="outlined"
                  density="comfortable"
                />
              </v-col>
            </v-row>
            <div v-if="trackingMethod !== 'NONE'" class="mt-4">
              <v-checkbox
                v-model="useExpirationDate"
                label="Track expiration &amp; shelf-life dates"
                color="primary"
                density="compact"
                hide-details
                class="mb-3"
              />
              <v-row v-if="useExpirationDate">
                <v-col cols="12" md="3">
                  <v-text-field v-model.number="expirationTimeDays" type="number" min="0" label="Expiration time (days)" variant="outlined" density="comfortable" />
                </v-col>
                <v-col cols="12" md="3">
                  <v-text-field v-model.number="useTimeDays" type="number" min="0" label="Best before time (days)" variant="outlined" density="comfortable" />
                </v-col>
                <v-col cols="12" md="3">
                  <v-text-field v-model.number="removalTimeDays" type="number" min="0" label="Removal time (days)" variant="outlined" density="comfortable" />
                </v-col>
                <v-col cols="12" md="3">
                  <v-text-field v-model.number="alertTimeDays" type="number" min="0" label="Alert time (days)" variant="outlined" density="comfortable" />
                </v-col>
              </v-row>
            </div>
          </section>
        </v-window-item>

        <!-- Tab 7: Accounting (with Searchable Email Template + Create New) -->
        <v-window-item v-if="hasInvoicing || hasAccounting" value="accounting" class="pt-4">
          <section class="wp-doc-section">
            <h2 class="wp-doc-section-title">AUTOMATIC EMAIL AT INVOICE</h2>
            <v-row>
              <v-col cols="12" md="6">
                <div class="d-flex align-start ga-2">
                  <v-autocomplete
                    v-model="invoiceMailTemplateId"
                    :items="mailTemplateOptions"
                    item-title="title"
                    item-value="id"
                    label="Email Template"
                    placeholder="Select email template..."
                    clearable
                    variant="outlined"
                    density="comfortable"
                    hide-details="auto"
                    class="flex-grow-1"
                  />
                  <v-btn
                    variant="tonal"
                    color="primary"
                    class="text-none mt-1"
                    prepend-icon="mdi-plus"
                    @click="openCreateMailTemplate"
                  >
                    New
                  </v-btn>
                </div>
              </v-col>
            </v-row>
          </section>
        </v-window-item>
        </v-window>
      </div>
    </form>

    <!-- Create Avatax Category Modal -->
    <v-dialog v-model="avataxDialogOpen" max-width="460" persistent>
      <v-card>
        <v-card-title class="pt-4 px-5">New Avatax Category</v-card-title>
        <v-card-text class="px-5 py-2">
          <v-alert v-if="avataxError" type="error" variant="tonal" density="compact" class="mb-3">{{ avataxError }}</v-alert>
          <v-text-field v-model="avataxDraft.code" label="Code *" placeholder="e.g. P0000000" variant="outlined" density="comfortable" class="mb-3" />
          <v-text-field v-model="avataxDraft.description" label="Description *" placeholder="e.g. General Merchandise" variant="outlined" density="comfortable" />
        </v-card-text>
        <v-card-actions class="px-5 pb-4">
          <v-spacer />
          <v-btn variant="text" class="text-none" :disabled="avataxSaving" @click="avataxDialogOpen = false">Cancel</v-btn>
          <v-btn color="primary" variant="flat" class="text-none" :loading="avataxSaving" @click="submitAvatax">Save</v-btn>
        </v-card-actions>
      </v-card>
    </v-dialog>

    <!-- Create Email Template Modal -->
    <v-dialog v-model="mailDialogOpen" max-width="520" persistent>
      <v-card>
        <v-card-title class="pt-4 px-5">New Email Template</v-card-title>
        <v-card-text class="px-5 py-2">
          <v-alert v-if="mailError" type="error" variant="tonal" density="compact" class="mb-3">{{ mailError }}</v-alert>
          <v-text-field v-model="mailDraft.name" label="Template Name *" placeholder="e.g. Invoice: Product Delivery Info" variant="outlined" density="comfortable" class="mb-3" />
          <v-text-field v-model="mailDraft.subject" label="Subject *" placeholder="e.g. Your Invoice for {{ product.name }}" variant="outlined" density="comfortable" class="mb-3" />
          <v-textarea v-model="mailDraft.body" label="Body *" rows="4" variant="outlined" />
        </v-card-text>
        <v-card-actions class="px-5 pb-4">
          <v-spacer />
          <v-btn variant="text" class="text-none" :disabled="mailSaving" @click="mailDialogOpen = false">Cancel</v-btn>
          <v-btn color="primary" variant="flat" class="text-none" :loading="mailSaving" @click="submitMailTemplate">Save</v-btn>
        </v-card-actions>
      </v-card>
    </v-dialog>

    <ConfirmDialog
      v-model="isDiscardConfirmOpen"
      title="Discard changes?"
      message="Changes to this product are not saved and will be lost."
      confirm-text="Discard changes"
      cancel-text="Keep editing"
      color="error"
      icon="mdi-alert-outline"
      @confirm="confirmDiscard"
    />
  </div>
</template>

<style scoped>
.product-form {
  padding: 20px var(--erp-page-pad);
}

.product-form > * {
  width: 100%;
}

.odoo-form-head {
  padding-bottom: 12px;
  border-bottom: 1px solid var(--erp-divider);
}

.usage-row {
  display: flex;
  flex-wrap: wrap;
  gap: 4px 24px;
}

.product-type-row {
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  gap: 12px 20px;
  min-height: 48px;
}

.product-type-label {
  font-size: 15px;
  font-weight: 600;
  color: var(--erp-text-primary);
  white-space: nowrap;
}

.inline-pair {
  display: flex;
  align-items: flex-start;
  gap: 8px;
}

.pair-sep {
  line-height: 48px;
  font-size: 13px;
  color: var(--erp-text-secondary);
  white-space: nowrap;
}

.inline-action-btn {
  height: 48px !important;
  flex-shrink: 0;
}

.attr-table {
  border: 1px solid rgba(var(--v-border-color), 0.12);
  border-radius: 8px;
}

:deep(.v-window) {
  overflow: visible;
}

.odoo-image-wrap {
  display: flex;
  flex-direction: column;
  align-items: flex-end;
  flex-shrink: 0;
}

.odoo-image-box {
  position: relative;
  width: 88px;
  height: 88px;
  border: 1.5px dashed #cbd5e1;
  border-radius: 8px;
  background-color: #f8fafc;
  display: flex;
  align-items: center;
  justify-content: center;
  overflow: hidden;
  cursor: pointer;
  transition: border-color 140ms ease;
}

.odoo-image-box:hover {
  border-color: var(--erp-primary);
}

.odoo-image-box.has-image {
  border-style: solid;
  border-color: var(--erp-border);
  background-color: #fff;
}

.odoo-image-img {
  width: 100%;
  height: 100%;
  object-fit: cover;
}

.odoo-image-placeholder {
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 2px;
  color: var(--erp-text-muted);
  font-size: 11px;
}

.odoo-image-overlay {
  position: absolute;
  inset: auto 4px 4px 4px;
  display: flex;
  justify-content: space-between;
  opacity: 0;
  transition: opacity 140ms ease;
}

.odoo-image-box:hover .odoo-image-overlay {
  opacity: 1;
}
</style>
