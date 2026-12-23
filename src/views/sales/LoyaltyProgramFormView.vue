<script setup lang="ts">
import { computed, onMounted, ref, watch } from 'vue';
import { useRoute } from 'vue-router';
import { useRouteTab } from '@/composables/useRouteTab';
import { salesApiService } from '@/features/sales/api/sales.service';
import { productsApiService } from '@/features/products/products.service';
import { productExtrasApi } from '@/features/products/product-extras.service';
import { priceListsApi } from '@/features/products/price-lists.service';
import { companiesApi } from '@/features/companies/companies.service';
import {
  PROGRAM_TYPE_DESCRIPTION,
  PROGRAM_TYPE_LABEL,
  dayOf,
  formatIdr,
  isPosOnlyProgram,
  type LoyaltyProgramPayload,
  type LoyaltyProgramType,
  type LoyaltyRewardItem,
  type LoyaltyRewardType,
  type LoyaltyRuleItem,
} from '@/features/sales/loyalty-program';
import { useAuthStore } from '@/stores/auth';
import { useRecordForm } from '@/composables/useRecordForm';
import { useRecordTitle } from '@/composables/useRecordTitle';
import AppDatePicker from '@/components/common/AppDatePicker.vue';
import MoneyField from '@/components/common/MoneyField.vue';
import NumberField from '@/components/common/NumberField.vue';
import { AMOUNT_MAX } from '@/components/common/number-limits';
import RecordHeader from '@/components/common/RecordHeader.vue';
import RecordFormDialogs from '@/components/common/RecordFormDialogs.vue';
import RecordFormBody from '@/components/common/RecordFormBody.vue';
import LoadingState from '@/components/common/LoadingState.vue';
import EmptyState from '@/components/common/EmptyState.vue';
import type { SmartButtonItem } from '@/components/common/RecordSmartButtons.vue';

const LIST_PATH = '/sales/discount-loyalty';
const NAME_MAX = 200;
const CODE_MAX = 50;
const CODE_PATTERN = /^[A-Za-z0-9_-]+$/;
const LIMIT_MAX = 1_000_000;
const CURRENCIES = ['IDR', 'USD', 'SGD', 'EUR', 'MYR', 'JPY'];

const route = useRoute();
const auth = useAuthStore();
const openRoute = useRouteTab();
const id = computed(() => route.params.id as string | undefined);
const isEdit = computed(() => Boolean(id.value));
const posOnly = ref(false);
const isGiftCardOrEwallet = computed(() => form.value.programType === 'GIFT_CARD' || form.value.programType === 'EWALLET');
const activeTab = ref<'rules_rewards' | 'limits'>('rules_rewards');
const canManage = computed(
  () => (auth.hasPermission('sales.manage') || auth.hasPermission('pos.config.manage')) && !posOnly.value,
);
const canManagePosChannel = computed(() => auth.hasPermission('pos.config.manage'));
const canManageSalesChannel = computed(() => auth.hasPermission('sales.manage'));

const products = ref<Array<{ id: string; name: string; internalReference: string | null }>>([]);
const categories = ref<Array<{ id: string; name: string }>>([]);
const productTags = ref<Array<{ id: string; name: string }>>([]);
const pricelists = ref<Array<{ id: string; name: string; currencyCode: string }>>([]);
const companyName = ref<string>(auth.activeCompany?.name || 'YourCompany');
const discountCount = ref(0);
const productSearchLoading = ref(false);
let productSearchTimer: ReturnType<typeof setTimeout> | null = null;

const form = ref({
  name: '',
  programType: 'COUPON' as LoyaltyProgramType,
  currencyCode: auth.activeCompany?.currency || 'IDR',
  pricelistIds: [] as string[],
  startDate: null as string | null,
  endDate: null as string | null,
  limitUsage: false,
  usageLimit: null as number | null,
  perCustomerLimit: null as number | null,
  availableOnSales: auth.hasPermission('sales.manage'),
  availableOnPos: auth.hasPermission('pos.config.manage'),
  isActive: true,
  rules: [] as LoyaltyRuleItem[],
  rewards: [] as LoyaltyRewardItem[],
});

const savedName = ref('');
const loading = ref(true);
const loadError = ref<string | null>(null);
const showErrors = ref(false);

const typeItems = computed(() =>
  posOnly.value
    ? Object.entries(PROGRAM_TYPE_LABEL).map(([value, title]) => ({ value, title }))
    : [
        { value: 'COUPON', title: 'Discount Code' },
        { value: 'PROMOTION', title: 'Promotions' },
      ],
);

const smartButtons = computed<SmartButtonItem[]>(() => [
  {
    id: 'discount-count',
    icon: 'mdi-tag-multiple-outline',
    label: 'Discount',
    count: discountCount.value,
    alwaysShow: true,
  },
]);

const productOptions = computed(() =>
  products.value.map((p) => ({
    value: p.id,
    title: p.internalReference ? `[${p.internalReference}] ${p.name}` : p.name,
  })),
);
const categoryOptions = computed(() => categories.value.map((c) => ({ value: c.id, title: c.name })));
const tagOptions = computed(() => productTags.value.map((t) => ({ value: t.id, title: t.name })));
const pricelistOptions = computed(() => pricelists.value.map((p) => ({ value: p.id, title: `${p.name} (${p.currencyCode})` })));

const productNameById = computed(() => new Map(productOptions.value.map((p) => [p.value, p.title])));
const categoryNameById = computed(() => new Map(categoryOptions.value.map((c) => [c.value, c.title])));
const tagNameById = computed(() => new Map(tagOptions.value.map((t) => [t.value, t.title])));

const isLimit = (n: number | null) => n === null || (Number.isInteger(n) && n >= 1 && n <= LIMIT_MAX);

const errors = computed(() => {
  const f = form.value;
  const name = f.name.trim();
  const badRule = f.rules.find((r) => r.code && (!CODE_PATTERN.test(r.code.trim()) || r.code.trim().length > CODE_MAX));
  const missingCouponCode = f.programType === 'COUPON' && !f.rules.some((r) => Boolean(r.code?.trim()));
  const badPercentReward = f.rewards.find((rw) => rw.rewardType === 'discount' && rw.discountMode === 'percent' && (rw.discount < 0 || rw.discount > 100));
  return {
    name: !name ? 'Enter the program name' : name.length > NAME_MAX ? `The name can have at most ${NAME_MAX} characters` : '',
    rules: missingCouponCode
      ? 'A Discount Code program needs at least one rule with a discount code'
      : badRule
        ? 'Rule codes may only contain letters, digits, - and _ (max 50 characters)'
        : '',
    rewards: f.rewards.length === 0
      ? 'Add at least one reward'
      : badPercentReward
        ? 'A percentage discount must be between 0 and 100'
        : '',
    dates: f.startDate && f.endDate && f.endDate < f.startDate ? 'The end date cannot be before the start date' : '',
    usageLimit: f.limitUsage && !isLimit(f.usageLimit) ? `Enter a whole number from 1 to ${LIMIT_MAX.toLocaleString('en-US')}, or leave it empty` : '',
    perCustomerLimit:
      f.limitUsage && !isLimit(f.perCustomerLimit)
        ? `Enter a whole number from 1 to ${LIMIT_MAX.toLocaleString('en-US')}, or leave it empty`
        : '',
  };
});
const shown = (key: keyof typeof errors.value) => (showErrors.value ? errors.value[key] : '');

const recordForm = useRecordForm(form, {
  listPath: LIST_PATH,
  recordPath: (rid) => `/sales/loyalty-programs/${rid}`,
  canManage,
  isEdit,
  save,
});

useRecordTitle(() => savedName.value, true);

function defaultGeneratedCode() {
  return `PROMO_${Math.random().toString(36).slice(2, 6).toUpperCase()}`;
}

function makeDefaultRule(): LoyaltyRuleItem {
  return {
    id: crypto.randomUUID(),
    sequence: 10,
    code: form.value.programType === 'COUPON' ? defaultGeneratedCode() : null,
    minimumQty: 1,
    minimumAmount: 0,
    minimumAmountTaxMode: 'tax_excluded',
    productIds: [],
    categoryIds: [],
    productTagId: null,
  };
}

function buildRewardDescription(rw: Pick<LoyaltyRewardItem, 'rewardType' | 'discount' | 'discountMode' | 'discountApplicability' | 'discountProductIds' | 'rewardProductId' | 'rewardProductQty' | 'rewardProductTagId'>): string {
  if (rw.rewardType === 'points') return `${rw.discount} Loyalty Points`;
  if (rw.rewardType === 'free_shipping') return 'Free shipping';
  if (rw.rewardType === 'product') {
    if (rw.rewardProductId) {
      const prod = productNameById.value.get(rw.rewardProductId) || 'product';
      return `Free ${rw.rewardProductQty || 1}x ${prod}`;
    }
    if (rw.rewardProductTagId) {
      const tag = tagNameById.value.get(rw.rewardProductTagId) || 'tagged product';
      return `Free ${rw.rewardProductQty || 1}x (${tag})`;
    }
    return 'Free Product';
  }
  const amountLabel = rw.discountMode === 'percent' ? `${Number(rw.discount || 0)}%` : formatIdr(Number(rw.discount || 0), form.value.currencyCode);
  if (rw.discountApplicability === 'cheapest') return `${amountLabel} on the cheapest product`;
  if (rw.discountApplicability === 'specific') {
    const firstProd = rw.discountProductIds?.[0] ? productNameById.value.get(rw.discountProductIds[0]) : null;
    return firstProd ? `${amountLabel} on ${firstProd}${rw.discountProductIds.length > 1 ? ` (+${rw.discountProductIds.length - 1})` : ''}` : `${amountLabel} on specific products`;
  }
  return `${amountLabel} on your order`;
}

function makeDefaultReward(): LoyaltyRewardItem {
  const rw: LoyaltyRewardItem = {
    id: crypto.randomUUID(),
    sequence: 10,
    rewardType: 'discount',
    discount: 10,
    discountMode: 'percent',
    discountApplicability: 'order',
    discountMaxAmount: 0,
    discountProductIds: [],
    discountProductCategoryIds: [],
    discountProductTagId: null,
    rewardProductId: null,
    rewardProductQty: 1,
    rewardProductTagId: null,
    description: '10% on your order',
  };
  return rw;
}

function mergeProducts(incoming: Array<{ id: string; name: string; internalReference: string | null }>) {
  const map = new Map(products.value.map((p) => [p.id, p]));
  for (const p of incoming) map.set(p.id, p);
  products.value = Array.from(map.values());
}

async function searchProducts(term: string | null) {
  const q = (term ?? '').trim();
  if (productSearchTimer) clearTimeout(productSearchTimer);
  productSearchTimer = setTimeout(async () => {
    productSearchLoading.value = true;
    try {
      const res = await productsApiService.getProducts({ search: q || undefined, isActive: true, limit: 100 });
      mergeProducts(res.data ?? []);
    } catch {
      // ignore transient search errors
    } finally {
      productSearchLoading.value = false;
    }
  }, 220);
}

onMounted(async () => {
  try {
    const [prodRes, catRes, tagRes, plRes, compRes] = await Promise.all([
      productsApiService.getProducts({ isActive: true, limit: 100 }).catch(() => ({ data: [] })),
      productsApiService.getCategories().catch(() => []),
      productExtrasApi.getProductTags().catch(() => []),
      priceListsApi.getPriceLists().catch(() => []),
      companiesApi.list().catch(() => []),
    ]);
    mergeProducts((prodRes as any).data ?? []);
    categories.value = catRes ?? [];
    productTags.value = tagRes ?? [];
    pricelists.value = plRes ?? [];
    if (auth.activeCompany?.name) {
      companyName.value = auth.activeCompany.name;
    } else if (compRes[0]?.name) {
      companyName.value = compRes[0].name;
    }

    if (id.value) {
      const p = await salesApiService.getLoyaltyProgram(id.value);
      posOnly.value = isPosOnlyProgram(p);
      savedName.value = p.name;
      discountCount.value = p.discountCount ?? 0;
      if (p.companyName) companyName.value = p.companyName;
      form.value = {
        name: p.name,
        programType: p.programType,
        currencyCode: p.currencyCode || auth.activeCompany?.currency || 'IDR',
        pricelistIds: [...(p.pricelistIds ?? [])],
        startDate: dayOf(p.startDate),
        endDate: dayOf(p.endDate),
        limitUsage: Boolean(p.limitUsage || p.usageLimit != null || p.perCustomerLimit != null),
        usageLimit: p.usageLimit,
        perCustomerLimit: p.perCustomerLimit,
        availableOnSales: p.availableOnSales ?? true,
        availableOnPos: p.availableOnPos ?? true,
        isActive: p.isActive,
        rules: (p.rules ?? []).map((r) => ({ ...r, productIds: [...(r.productIds ?? [])], categoryIds: [...(r.categoryIds ?? [])] })),
        rewards: (p.rewards ?? []).map((rw) => ({
          ...rw,
          discountProductIds: [...(rw.discountProductIds ?? [])],
          discountProductCategoryIds: [...(rw.discountProductCategoryIds ?? [])],
        })),
      };
      recordForm.markClean();
    } else {
      form.value.rules = [makeDefaultRule()];
      form.value.rewards = [makeDefaultReward()];
      recordForm.markClean();
    }
  } catch (err) {
    loadError.value = err instanceof Error ? err.message : 'The program could not be loaded';
  } finally {
    loading.value = false;
  }
});

// ---------------------------------------------------------------------------
// RULE WIZARD (Create / Edit Conditional rules)
// ---------------------------------------------------------------------------
const ruleDialogOpen = ref(false);
const editingRuleId = ref<string | null>(null);
const ruleError = ref<string | null>(null);
const ruleDraft = ref<LoyaltyRuleItem>(makeDefaultRule());

function openRuleWizard(existing?: LoyaltyRuleItem) {
  ruleError.value = null;
  if (existing) {
    editingRuleId.value = existing.id;
    ruleDraft.value = {
      ...existing,
      productIds: [...existing.productIds],
      categoryIds: [...existing.categoryIds],
    };
  } else {
    editingRuleId.value = null;
    ruleDraft.value = {
      ...makeDefaultRule(),
      sequence: (form.value.rules.length + 1) * 10,
    };
  }
  ruleDialogOpen.value = true;
}

function commitRule(keepAdding: boolean) {
  ruleError.value = null;
  const code = ruleDraft.value.code?.trim().toUpperCase() || null;
  if (code && !CODE_PATTERN.test(code)) {
    ruleError.value = 'Discount code may only contain letters, digits, - and _';
    return;
  }
  if (code && code.length > CODE_MAX) {
    ruleError.value = `Discount code can have at most ${CODE_MAX} characters`;
    return;
  }
  if (ruleDraft.value.minimumQty < 0 || !Number.isInteger(Number(ruleDraft.value.minimumQty))) {
    ruleError.value = 'Minimum quantity must be a whole number of 0 or more';
    return;
  }
  if (Number(ruleDraft.value.minimumAmount) < 0) {
    ruleError.value = 'Minimum purchase must be 0 or more';
    return;
  }
  const item: LoyaltyRuleItem = {
    ...ruleDraft.value,
    code,
    minimumQty: Number(ruleDraft.value.minimumQty || 0),
    minimumAmount: Number(ruleDraft.value.minimumAmount || 0),
  };
  if (editingRuleId.value) {
    const idx = form.value.rules.findIndex((r) => r.id === editingRuleId.value);
    if (idx >= 0) form.value.rules.splice(idx, 1, item);
  } else {
    form.value.rules.push(item);
  }
  if (keepAdding) {
    editingRuleId.value = null;
    ruleDraft.value = { ...makeDefaultRule(), sequence: (form.value.rules.length + 1) * 10 };
  } else {
    ruleDialogOpen.value = false;
  }
}

function removeRule(ruleId: string) {
  form.value.rules = form.value.rules.filter((r) => r.id !== ruleId);
}

// ---------------------------------------------------------------------------
// REWARD WIZARD (Create / Edit Rewards)
// ---------------------------------------------------------------------------
const rewardDialogOpen = ref(false);
const editingRewardId = ref<string | null>(null);
const rewardError = ref<string | null>(null);
const descriptionDirty = ref(false);
const rewardDraft = ref<LoyaltyRewardItem>(makeDefaultReward());

watch(
  () => [
    rewardDraft.value.rewardType,
    rewardDraft.value.discount,
    rewardDraft.value.discountMode,
    rewardDraft.value.discountApplicability,
    rewardDraft.value.discountProductIds,
    rewardDraft.value.rewardProductId,
    rewardDraft.value.rewardProductQty,
    rewardDraft.value.rewardProductTagId,
  ],
  () => {
    if (rewardDialogOpen.value && !descriptionDirty.value) {
      rewardDraft.value.description = buildRewardDescription(rewardDraft.value);
    }
  },
  { deep: true },
);

function openRewardWizard(existing?: LoyaltyRewardItem) {
  rewardError.value = null;
  if (existing) {
    editingRewardId.value = existing.id;
    descriptionDirty.value = Boolean(existing.description);
    rewardDraft.value = {
      ...existing,
      discountProductIds: [...existing.discountProductIds],
      discountProductCategoryIds: [...existing.discountProductCategoryIds],
    };
  } else {
    editingRewardId.value = null;
    descriptionDirty.value = false;
    rewardDraft.value = {
      ...makeDefaultReward(),
      sequence: (form.value.rewards.length + 1) * 10,
    };
  }
  rewardDialogOpen.value = true;
}

function commitReward(keepAdding: boolean) {
  rewardError.value = null;
  const rw = rewardDraft.value;
  if (rw.rewardType === 'discount') {
    if (Number(rw.discount) < 0) {
      rewardError.value = 'Discount must be 0 or more';
      return;
    }
    if (rw.discountMode === 'percent' && Number(rw.discount) > 100) {
      rewardError.value = 'Percentage discount cannot exceed 100%';
      return;
    }
    if (Number(rw.discountMaxAmount) < 0) {
      rewardError.value = 'Max discount cannot be negative';
      return;
    }
  } else if (rw.rewardType === 'free_shipping') {
    if (Number(rw.discountMaxAmount) < 0) {
      rewardError.value = 'Max discount cannot be negative';
      return;
    }
  } else if (rw.rewardType === 'product' && Number(rw.rewardProductQty) < 1) {
    rewardError.value = 'Quantity rewarded must be at least 1';
    return;
  }

  const item: LoyaltyRewardItem = {
    ...rw,
    discount: Number(rw.discount || 0),
    discountMaxAmount: Number(rw.discountMaxAmount || 0),
    rewardProductQty: Number(rw.rewardProductQty || 1),
    discountProductIds: rw.rewardType === 'discount' && rw.discountApplicability !== 'order' ? rw.discountProductIds : [],
    discountProductCategoryIds: rw.rewardType === 'discount' && rw.discountApplicability !== 'order' ? rw.discountProductCategoryIds : [],
    discountProductTagId: rw.rewardType === 'discount' && rw.discountApplicability !== 'order' ? rw.discountProductTagId : null,
    description: rw.description?.trim() || buildRewardDescription(rw),
  };

  if (editingRewardId.value) {
    const idx = form.value.rewards.findIndex((x) => x.id === editingRewardId.value);
    if (idx >= 0) form.value.rewards.splice(idx, 1, item);
  } else {
    form.value.rewards.push(item);
  }
  if (keepAdding) {
    editingRewardId.value = null;
    descriptionDirty.value = false;
    rewardDraft.value = { ...makeDefaultReward(), sequence: (form.value.rewards.length + 1) * 10 };
  } else {
    rewardDialogOpen.value = false;
  }
}

function removeReward(rewardId: string) {
  form.value.rewards = form.value.rewards.filter((x) => x.id !== rewardId);
}

function ruleTitle(r: LoyaltyRuleItem, idx: number): string {
  if (r.code) return `Discount code ${r.code}`;
  if (r.minimumAmount > 0) return `Min. purchase ${formatIdr(r.minimumAmount, form.value.currencyCode)}`;
  return `Conditional rule #${idx + 1}`;
}

function ruleSubtitle(r: LoyaltyRuleItem): string {
  const parts: string[] = [];
  if (r.minimumQty > 0) parts.push(`If minimum ${r.minimumQty} item(s) bought`);
  if (r.minimumAmount > 0) parts.push(`Min. ${formatIdr(r.minimumAmount, form.value.currencyCode)} (${r.minimumAmountTaxMode === 'tax_included' ? 'tax included' : 'tax excluded'})`);
  if (r.productIds.length > 0) parts.push(`${r.productIds.length} product(s)`);
  if (r.categoryIds.length > 0) parts.push(`${r.categoryIds.length} category(s)`);
  if (r.productTagId) parts.push(`Tag: ${tagNameById.value.get(r.productTagId) || 'Selected'}`);
  return parts.join(' · ') || 'Applies to all qualifying orders';
}

function rewardTitle(rw: LoyaltyRewardItem): string {
  return rw.description || buildRewardDescription(rw);
}

function rewardSubtitle(rw: LoyaltyRewardItem): string {
  const parts: string[] = [];
  if (rw.discountMaxAmount > 0) parts.push(`Max discount ${formatIdr(rw.discountMaxAmount, form.value.currencyCode)}`);
  if (rw.discountProductIds.length > 0) {
    const names = rw.discountProductIds.slice(0, 2).map((pid) => productNameById.value.get(pid) || 'Product').join(', ');
    parts.push(`Products: ${names}${rw.discountProductIds.length > 2 ? ` +${rw.discountProductIds.length - 2}` : ''}`);
  }
  if (rw.discountProductCategoryIds.length > 0) {
    const names = rw.discountProductCategoryIds.slice(0, 2).map((cid) => categoryNameById.value.get(cid) || 'Category').join(', ');
    parts.push(`Categories: ${names}`);
  }
  if (rw.discountProductTagId) parts.push(`Tag: ${tagNameById.value.get(rw.discountProductTagId) || 'Selected'}`);
  return parts.join(' · ');
}

async function save() {
  showErrors.value = true;
  if (Object.values(errors.value).some(Boolean)) return;
  const f = form.value;
  const primaryRule = f.rules[0];
  const primaryReward = f.rewards[0];
  const resolvedRewardType: LoyaltyRewardType =
    primaryReward?.rewardType === 'points'
      ? 'POINTS'
      : primaryReward?.discountMode === 'per_order'
        ? 'FIXED'
        : 'PERCENT';
  const resolvedPromoCode = f.rules.find((r) => Boolean(r.code?.trim()))?.code?.trim().toUpperCase() || null;

  const payload: LoyaltyProgramPayload = {
    name: f.name.trim(),
    programType: f.programType,
    rewardType: resolvedRewardType,
    rewardValue: Number(primaryReward?.discount ?? 0),
    minPurchase: Number(primaryRule?.minimumAmount ?? 0),
    promoCode: resolvedPromoCode,
    limitUsage: f.limitUsage,
    usageLimit: f.limitUsage ? f.usageLimit : null,
    perCustomerLimit: f.limitUsage ? f.perCustomerLimit : null,
    currencyCode: f.currencyCode,
    pricelistIds: f.pricelistIds,
    availableOnSales: f.availableOnSales,
    availableOnPos: f.availableOnPos,
    isActive: f.isActive,
    startDate: f.startDate,
    endDate: f.endDate,
    rules: f.rules.map((r, i) => ({
      sequence: (i + 1) * 10,
      code: r.code?.trim().toUpperCase() || null,
      minimumQty: r.minimumQty,
      minimumAmount: r.minimumAmount,
      minimumAmountTaxMode: r.minimumAmountTaxMode,
      productIds: r.productIds,
      categoryIds: r.categoryIds,
      productTagId: r.productTagId,
    })),
    rewards: f.rewards.map((rw, i) => ({
      sequence: (i + 1) * 10,
      rewardType: rw.rewardType,
      discount: rw.discount,
      discountMode: rw.discountMode,
      discountApplicability: rw.discountApplicability,
      discountMaxAmount: rw.discountMaxAmount,
      discountProductIds: rw.discountProductIds,
      discountProductCategoryIds: rw.discountProductCategoryIds,
      discountProductTagId: rw.discountProductTagId,
      rewardProductId: rw.rewardProductId,
      rewardProductQty: rw.rewardProductQty,
      rewardProductTagId: rw.rewardProductTagId ?? null,
      description: rw.description,
    })),
  };

  await recordForm.commit(async () => {
    const saved = isEdit.value
      ? await salesApiService.updateLoyaltyProgram(id.value!, payload)
      : await salesApiService.createLoyaltyProgram(payload);
    savedName.value = saved.name;
    discountCount.value = saved.discountCount ?? discountCount.value;
    return { id: saved.id, title: saved.name };
  });
}
</script>

<template>
  <div class="wp-page pa-4 pa-md-6">
    <LoadingState v-if="loading" :rows="4" :columns="2" />
    <EmptyState v-else-if="loadError" icon="mdi-alert-circle-outline" title="The program could not be loaded" :description="loadError" />

    <template v-else>
      <RecordHeader
        :title="isEdit ? savedName : 'New Program'"
        :subtitle="isEdit ? PROGRAM_TYPE_LABEL[form.programType] : 'Discount & Loyalty program configuration.'"
        :smart-buttons="smartButtons"
        :actions="recordForm.actions.value"
      />

      <v-alert v-if="posOnly" type="info" variant="tonal" density="compact" class="mb-4">
        <div class="d-flex flex-wrap align-center justify-space-between ga-3">
          <span v-if="isGiftCardOrEwallet">
            This Gift Card / eWallet program is managed in <strong>Products → Gift Cards &amp; eWallet</strong> so you can edit it and generate cards/balances there.
          </span>
          <span v-else>
            This program is managed in the Point of Sale: loyalty cards and point rewards cannot be used on sales orders or changed here.
          </span>
          <v-btn
            v-if="isGiftCardOrEwallet && id"
            size="small"
            color="primary"
            variant="flat"
            class="text-none"
            prepend-icon="mdi-pencil-outline"
            @click="openRoute(`/sales/gift-cards-ewallet/${id}`, savedName || form.name)"
          >
            Edit in Gift Cards &amp; eWallet
          </v-btn>
        </div>
      </v-alert>

      <v-alert v-if="recordForm.error.value" type="error" variant="tonal" density="compact" class="mb-4" closable @click:close="recordForm.error.value = null">
        {{ recordForm.error.value }}
      </v-alert>

      <RecordFormBody :readonly="recordForm.readonly.value" @submit="save">
        <div class="wp-card mb-4">
          <!-- Odoo Program Name hero header -->
          <div class="d-flex flex-wrap align-center justify-space-between ga-4 mb-5">
            <div class="flex-grow-1" style="min-width: 260px">
              <v-text-field
                v-model="form.name"
                label="Program Name *"
                placeholder="e.g. Code for 10% on orders"
                variant="outlined"
                density="comfortable"
                :maxlength="NAME_MAX"
                hide-details="auto"
                class="loyalty-name-field"
                :error-messages="shown('name')"
              />
            </div>
            <v-switch v-model="form.isActive" label="Active" color="primary" density="comfortable" hide-details />
          </div>

          <!-- Two-column Odoo properties header -->
          <div class="wp-form-grid mb-6">
            <div class="d-flex flex-column ga-4">
              <div>
                <v-autocomplete
                  v-model="form.programType"
                  :items="typeItems"
                  label="Program Type *"
                  variant="outlined"
                  density="comfortable"
                  hide-details="auto"
                />
                <div class="text-caption wp-muted mt-1">{{ PROGRAM_TYPE_DESCRIPTION[form.programType] }}</div>
              </div>

              <v-autocomplete
                v-model="form.currencyCode"
                :items="CURRENCIES"
                label="Currency"
                variant="outlined"
                density="comfortable"
                hide-details="auto"
              />

              <v-autocomplete
                v-model="form.pricelistIds"
                :items="pricelistOptions"
                label="Pricelist"
                placeholder="All pricelists"
                multiple
                chips
                closable-chips
                clearable
                variant="outlined"
                density="comfortable"
                hide-details="auto"
              />
            </div>

            <div class="d-flex flex-column ga-4">
              <div class="wp-form-grid">
                <AppDatePicker v-model="form.startDate" label="Start Date" :max="form.endDate ?? undefined" :readonly="recordForm.readonly.value" hide-details="auto" />
                <AppDatePicker v-model="form.endDate" label="End date" :min="form.startDate ?? undefined" :readonly="recordForm.readonly.value" hide-details="auto" />
              </div>
              <p v-if="shown('dates')" class="date-problem" role="alert">
                <v-icon icon="mdi-alert-circle-outline" size="16" class="mr-1" />{{ shown('dates') }}
              </p>

              <v-text-field
                :model-value="companyName"
                label="Company"
                variant="outlined"
                density="comfortable"
                readonly
                hide-details
              />

              <div>
                <div class="d-flex align-center flex-wrap ga-4">
                  <v-checkbox v-model="form.limitUsage" label="Limit Usage" color="primary" density="compact" hide-details />
                </div>
                <div v-if="form.limitUsage" class="wp-form-grid mt-2">
                  <NumberField
                    v-model="form.usageLimit"
                    label="Total uses"
                    placeholder="Unlimited"
                    integer
                    nullable
                    :min="1"
                    :max="LIMIT_MAX"
                    variant="outlined"
                    density="comfortable"
                    :error-messages="shown('usageLimit')"
                  />
                  <NumberField
                    v-model="form.perCustomerLimit"
                    label="Uses per customer"
                    placeholder="Unlimited"
                    integer
                    nullable
                    :min="1"
                    :max="LIMIT_MAX"
                    variant="outlined"
                    density="comfortable"
                    :error-messages="shown('perCustomerLimit')"
                  />
                </div>
              </div>

              <div class="d-flex align-center flex-wrap ga-4">
                <span class="text-body-2 font-weight-medium wp-muted">Available On</span>
                <v-checkbox
                  v-model="form.availableOnSales"
                  label="Sales"
                  color="primary"
                  density="compact"
                  :disabled="!canManageSalesChannel"
                  hide-details
                />
                <v-checkbox
                  v-model="form.availableOnPos"
                  label="Point of Sale"
                  color="primary"
                  density="compact"
                  :disabled="!canManagePosChannel"
                  hide-details
                />
              </div>
            </div>
          </div>

          <!-- Notebook Tabs -->
          <section aria-label="Loyalty rules and rewards">
            <v-tabs v-model="activeTab" density="compact" color="primary" class="odoo-tabs">
              <v-tab value="rules_rewards" prepend-icon="mdi-tune-variant">Rules &amp; Rewards</v-tab>
            </v-tabs>

            <div class="odoo-tab-panel pt-4">
              <v-window v-model="activeTab">
                <v-window-item value="rules_rewards">
                  <div class="wp-form-grid rules-rewards-grid">
                    <!-- Conditional rules column -->
                    <div>
                      <h3 class="text-subtitle-1 font-weight-bold mb-3">Conditional rules</h3>
                      <p v-if="shown('rules')" class="date-problem mb-2" role="alert">{{ shown('rules') }}</p>

                      <div class="d-flex flex-column ga-2">
                        <div
                          v-for="(rule, idx) in form.rules"
                          :key="rule.id"
                          class="loyalty-box-card"
                          :class="{ clickable: !recordForm.readonly.value && canManage }"
                          :role="!recordForm.readonly.value && canManage ? 'button' : undefined"
                          :tabindex="!recordForm.readonly.value && canManage ? 0 : undefined"
                          @click="!recordForm.readonly.value && canManage && openRuleWizard(rule)"
                          @keydown.enter.prevent="!recordForm.readonly.value && canManage && openRuleWizard(rule)"
                        >
                          <div class="d-flex align-start justify-space-between ga-2">
                            <div>
                              <div class="text-body-2 font-weight-bold">{{ ruleTitle(rule, idx) }}</div>
                              <div class="text-caption wp-muted mt-1">{{ ruleSubtitle(rule) }}</div>
                            </div>
                            <div v-if="canManage && !recordForm.readonly.value" class="d-flex align-center" @click.stop>
                              <v-btn icon="mdi-pencil-outline" size="x-small" variant="text" aria-label="Edit rule" @click="openRuleWizard(rule)" />
                              <v-btn
                                v-if="form.rules.length > 1"
                                icon="mdi-trash-can-outline"
                                size="x-small"
                                variant="text"
                                color="error"
                                aria-label="Remove rule"
                                @click="removeRule(rule.id)"
                              />
                            </div>
                          </div>
                        </div>

                        <v-btn
                          v-if="canManage && !recordForm.readonly.value"
                          variant="outlined"
                          color="primary"
                          class="loyalty-add-box text-none"
                          prepend-icon="mdi-plus"
                          @click="openRuleWizard()"
                        >
                          Add a rule
                        </v-btn>
                      </div>
                    </div>

                    <!-- Rewards column -->
                    <div>
                      <h3 class="text-subtitle-1 font-weight-bold mb-3">Rewards</h3>
                      <p v-if="shown('rewards')" class="date-problem mb-2" role="alert">{{ shown('rewards') }}</p>

                      <div class="d-flex flex-column ga-2">
                        <div
                          v-for="rw in form.rewards"
                          :key="rw.id"
                          class="loyalty-box-card"
                          :class="{ clickable: !recordForm.readonly.value && canManage }"
                          :role="!recordForm.readonly.value && canManage ? 'button' : undefined"
                          :tabindex="!recordForm.readonly.value && canManage ? 0 : undefined"
                          @click="!recordForm.readonly.value && canManage && openRewardWizard(rw)"
                          @keydown.enter.prevent="!recordForm.readonly.value && canManage && openRewardWizard(rw)"
                        >
                          <div class="d-flex align-start justify-space-between ga-2">
                            <div>
                              <div class="text-body-2 font-weight-bold">{{ rewardTitle(rw) }}</div>
                              <div v-if="rewardSubtitle(rw)" class="text-caption wp-muted mt-1">{{ rewardSubtitle(rw) }}</div>
                            </div>
                            <div v-if="canManage && !recordForm.readonly.value" class="d-flex align-center" @click.stop>
                              <v-btn icon="mdi-pencil-outline" size="x-small" variant="text" aria-label="Edit reward" @click="openRewardWizard(rw)" />
                              <v-btn
                                v-if="form.rewards.length > 1"
                                icon="mdi-trash-can-outline"
                                size="x-small"
                                variant="text"
                                color="error"
                                aria-label="Remove reward"
                                @click="removeReward(rw.id)"
                              />
                            </div>
                          </div>
                        </div>

                        <v-btn
                          v-if="canManage && !recordForm.readonly.value"
                          variant="outlined"
                          color="primary"
                          class="loyalty-add-box text-none"
                          prepend-icon="mdi-plus"
                          @click="openRewardWizard()"
                        >
                          Add a reward
                        </v-btn>
                      </div>
                    </div>
                  </div>
                </v-window-item>
              </v-window>
            </div>
          </section>
        </div>
      </RecordFormBody>
    </template>

    <!-- Draggable Wizard 1: Create / Edit Conditional rules -->
    <v-dialog v-model="ruleDialogOpen" max-width="680">
      <v-card>
        <v-card-title class="d-flex align-center justify-space-between pa-4 border-b">
          <span class="text-subtitle-1 font-weight-bold">
            {{ editingRuleId ? 'Edit Conditional rules' : 'Create Conditional rules' }}
          </span>
          <v-btn icon="mdi-close" size="small" variant="text" @click="ruleDialogOpen = false" />
        </v-card-title>

        <v-card-text class="pa-5">
          <v-alert v-if="ruleError" type="error" variant="tonal" density="compact" class="mb-4" closable @click:close="ruleError = null">
            {{ ruleError }}
          </v-alert>

          <v-text-field
            v-model="ruleDraft.code"
            label="Discount code"
            placeholder="e.g. PROMO_CODE_499A"
            variant="outlined"
            density="comfortable"
            :maxlength="CODE_MAX"
            :readonly="recordForm.readonly.value || !canManage"
            hint="Letters, digits, - and _. Leave empty if automatic promotion."
            persistent-hint
            class="mb-4"
          />

          <div class="wizard-section-label">CONDITIONS</div>
          <div class="wp-form-grid mb-5">
            <NumberField
              v-model="ruleDraft.minimumQty"
              label="Minimum Quantity"
              integer
              :min="0"
              :max="LIMIT_MAX"
              :readonly="recordForm.readonly.value || !canManage"
              variant="outlined"
              density="comfortable"
            />
            <div class="d-flex ga-2 align-start">
              <MoneyField
                v-model="ruleDraft.minimumAmount"
                label="Minimum Purchase"
                :readonly="recordForm.readonly.value || !canManage"
                variant="outlined"
                density="comfortable"
                class="flex-grow-1"
              />
              <v-select
                v-model="ruleDraft.minimumAmountTaxMode"
                :items="[
                  { value: 'tax_excluded', title: 'tax excluded' },
                  { value: 'tax_included', title: 'tax included' },
                ]"
                :readonly="recordForm.readonly.value || !canManage"
                variant="outlined"
                density="comfortable"
                hide-details
                style="max-width: 155px"
              />
            </div>
          </div>

          <div class="wizard-section-label">AMONG</div>
          <div class="d-flex flex-column ga-3">
            <v-autocomplete
              v-model="ruleDraft.productIds"
              :items="productOptions"
              :loading="productSearchLoading"
              label="Products"
              placeholder="All products"
              multiple
              chips
              closable-chips
              clearable
              :readonly="recordForm.readonly.value || !canManage"
              variant="outlined"
              density="comfortable"
              hide-details="auto"
              @update:search="searchProducts"
            />
            <v-autocomplete
              v-model="ruleDraft.categoryIds"
              :items="categoryOptions"
              label="Categories"
              placeholder="All categories"
              multiple
              chips
              closable-chips
              clearable
              :readonly="recordForm.readonly.value || !canManage"
              variant="outlined"
              density="comfortable"
              hide-details="auto"
            />
            <v-autocomplete
              v-model="ruleDraft.productTagId"
              :items="tagOptions"
              label="Product Tag"
              placeholder="Any product tag"
              clearable
              :readonly="recordForm.readonly.value || !canManage"
              variant="outlined"
              density="comfortable"
              hide-details="auto"
            />
          </div>
        </v-card-text>

        <v-card-actions class="px-5 py-3 border-t d-flex ga-2 justify-start">
          <template v-if="canManage && !recordForm.readonly.value">
            <v-btn color="primary" variant="flat" class="text-none" @click="commitRule(false)">Save &amp; Close</v-btn>
            <v-btn color="primary" variant="tonal" class="text-none" @click="commitRule(true)">Save &amp; New</v-btn>
            <v-btn color="secondary" variant="tonal" class="text-none" @click="ruleDialogOpen = false">Discard</v-btn>
          </template>
          <v-btn v-else color="secondary" variant="tonal" class="text-none" @click="ruleDialogOpen = false">Close</v-btn>
        </v-card-actions>
      </v-card>
    </v-dialog>

    <!-- Draggable Wizard 2: Create / Edit Rewards -->
    <v-dialog v-model="rewardDialogOpen" max-width="940">
      <v-card>
        <v-card-title class="d-flex align-center justify-space-between pa-4 border-b">
          <span class="text-subtitle-1 font-weight-bold">
            {{ editingRewardId ? 'Edit Rewards' : 'Create Rewards' }}
          </span>
          <v-btn icon="mdi-close" size="small" variant="text" @click="rewardDialogOpen = false" />
        </v-card-title>

        <v-card-text class="pa-5">
          <v-alert v-if="rewardError" type="error" variant="tonal" density="compact" class="mb-4" closable @click:close="rewardError = null">
            {{ rewardError }}
          </v-alert>

          <div class="wp-form-grid">
            <!-- Left column: REWARD -->
            <div>
              <div class="wizard-section-label">REWARD</div>
              <v-autocomplete
                v-model="rewardDraft.rewardType"
                :items="[
                  { value: 'discount', title: 'Discount' },
                  { value: 'product', title: 'Free Product' },
                  { value: 'free_shipping', title: 'Free Shipping' },
                  ...(posOnly ? [{ value: 'points', title: 'Loyalty Points' }] : []),
                ]"
                label="Reward Type *"
                :readonly="recordForm.readonly.value || !canManage"
                variant="outlined"
                density="comfortable"
                hide-details="auto"
                class="mb-4"
              />

              <template v-if="rewardDraft.rewardType === 'discount'">
                <div class="d-flex ga-2 align-start mb-2">
                  <NumberField
                    v-if="rewardDraft.discountMode === 'percent'"
                    v-model="rewardDraft.discount"
                    label="Discount *"
                    :min="0"
                    :max="100"
                    suffix="%"
                    :readonly="recordForm.readonly.value || !canManage"
                    variant="outlined"
                    density="comfortable"
                    hide-details="auto"
                    class="flex-grow-1"
                  />
                  <MoneyField
                    v-else
                    v-model="rewardDraft.discount"
                    label="Discount *"
                    :readonly="recordForm.readonly.value || !canManage"
                    variant="outlined"
                    density="comfortable"
                    hide-details="auto"
                    class="flex-grow-1"
                  />
                  <v-select
                    v-model="rewardDraft.discountMode"
                    :items="[
                      { value: 'percent', title: '%' },
                      { value: 'per_order', title: form.currencyCode || 'IDR' },
                    ]"
                    :readonly="recordForm.readonly.value || !canManage"
                    variant="outlined"
                    density="comfortable"
                    hide-details
                    style="max-width: 110px"
                  />
                </div>

                <div class="inline-radio-row mb-3">
                  <span class="inline-radio-label">Apply On</span>
                  <v-radio-group
                    v-model="rewardDraft.discountApplicability"
                    :readonly="recordForm.readonly.value || !canManage"
                    inline
                    density="compact"
                    hide-details
                    class="inline-radio-group"
                  >
                    <v-radio label="Order" value="order" color="primary" class="mr-2" />
                    <v-radio label="Cheapest Product" value="cheapest" color="primary" class="mr-2" />
                    <v-radio label="Specific Products" value="specific" color="primary" />
                  </v-radio-group>
                </div>
              </template>

              <template v-else-if="rewardDraft.rewardType === 'points'">
                <NumberField
                  v-model="rewardDraft.discount"
                  label="Points *"
                  :min="0"
                  :max="AMOUNT_MAX"
                  :readonly="recordForm.readonly.value || !canManage"
                  variant="outlined"
                  density="comfortable"
                  hide-details="auto"
                  class="mb-3"
                />
              </template>

              <v-text-field
                v-model="rewardDraft.description"
                label="Description on order"
                :readonly="recordForm.readonly.value || !canManage"
                variant="outlined"
                density="comfortable"
                hide-details="auto"
                @update:model-value="descriptionDirty = true"
              />
            </div>

            <!-- Right column: DISCOUNT / AMONG / FREE SHIPPING -->
            <div v-if="rewardDraft.rewardType === 'discount'">
              <div class="wizard-section-label">DISCOUNT</div>
              <div class="d-flex flex-column ga-3">
                <MoneyField
                  v-model="rewardDraft.discountMaxAmount"
                  label="Max Discount"
                  hint="0 means no maximum cap"
                  persistent-hint
                  :readonly="recordForm.readonly.value || !canManage"
                  variant="outlined"
                  density="comfortable"
                />
                <template v-if="rewardDraft.discountApplicability !== 'order'">
                  <v-autocomplete
                    v-model="rewardDraft.discountProductIds"
                    :items="productOptions"
                    :loading="productSearchLoading"
                    label="Discounted Products"
                    placeholder="Select products"
                    multiple
                    chips
                    closable-chips
                    clearable
                    :readonly="recordForm.readonly.value || !canManage"
                    variant="outlined"
                    density="comfortable"
                    hide-details="auto"
                    @update:search="searchProducts"
                  />
                  <v-autocomplete
                    v-model="rewardDraft.discountProductCategoryIds"
                    :items="categoryOptions"
                    label="Discounted Prod. Categories"
                    placeholder="Select categories"
                    multiple
                    chips
                    closable-chips
                    clearable
                    :readonly="recordForm.readonly.value || !canManage"
                    variant="outlined"
                    density="comfortable"
                    hide-details="auto"
                  />
                  <v-autocomplete
                    v-model="rewardDraft.discountProductTagId"
                    :items="tagOptions"
                    label="Discounted Prod. Tag"
                    placeholder="Any tag"
                    clearable
                    :readonly="recordForm.readonly.value || !canManage"
                    variant="outlined"
                    density="comfortable"
                    hide-details="auto"
                  />
                </template>
                <v-alert v-else type="info" variant="tonal" density="compact">
                  Applies the discount across the entire order.
                </v-alert>
              </div>
            </div>

            <div v-else-if="rewardDraft.rewardType === 'product'">
              <div class="wizard-section-label">AMONG</div>
              <div class="d-flex flex-column ga-3">
                <NumberField
                  v-model="rewardDraft.rewardProductQty"
                  label="Quantity rewarded"
                  integer
                  :min="1"
                  :max="LIMIT_MAX"
                  :readonly="recordForm.readonly.value || !canManage"
                  variant="outlined"
                  density="comfortable"
                  hide-details="auto"
                />
                <v-autocomplete
                  v-model="rewardDraft.rewardProductId"
                  :items="productOptions"
                  :loading="productSearchLoading"
                  label="Product"
                  placeholder="Select product"
                  clearable
                  :readonly="recordForm.readonly.value || !canManage"
                  variant="outlined"
                  density="comfortable"
                  hide-details="auto"
                  @update:search="searchProducts"
                />
                <v-autocomplete
                  v-model="rewardDraft.rewardProductTagId"
                  :items="tagOptions"
                  label="Product Tag"
                  placeholder="Any tag"
                  clearable
                  :readonly="recordForm.readonly.value || !canManage"
                  variant="outlined"
                  density="comfortable"
                  hide-details="auto"
                />
              </div>
            </div>

            <div v-else-if="rewardDraft.rewardType === 'free_shipping'">
              <div class="wizard-section-label">FREE SHIPPING</div>
              <MoneyField
                v-model="rewardDraft.discountMaxAmount"
                label="Max Discount"
                hint="0 means no maximum cap"
                persistent-hint
                :readonly="recordForm.readonly.value || !canManage"
                variant="outlined"
                density="comfortable"
              />
            </div>
          </div>
        </v-card-text>

        <v-card-actions class="px-5 py-3 border-t d-flex ga-2 justify-start">
          <template v-if="canManage && !recordForm.readonly.value">
            <v-btn color="primary" variant="flat" class="text-none" @click="commitReward(false)">Save &amp; Close</v-btn>
            <v-btn color="primary" variant="tonal" class="text-none" @click="commitReward(true)">Save &amp; New</v-btn>
            <v-btn color="secondary" variant="tonal" class="text-none" @click="rewardDialogOpen = false">Discard</v-btn>
          </template>
          <v-btn v-else color="secondary" variant="tonal" class="text-none" @click="rewardDialogOpen = false">Close</v-btn>
        </v-card-actions>
      </v-card>
    </v-dialog>

    <RecordFormDialogs
      v-model:discard-open="recordForm.discardOpen.value"
      v-model:delete-open="recordForm.deleteOpen.value"
      v-model:notice="recordForm.notice.value"
      :deleting="recordForm.deleting.value"
      :delete-message="`Delete the program &quot;${savedName}&quot;? A program used on orders cannot be deleted; deactivate it instead.`"
      @confirm-discard="recordForm.confirmDiscard"
      @confirm-delete="recordForm.erase(() => salesApiService.deleteLoyaltyProgram(id!))"
    />
  </div>
</template>

<style scoped>
.loyalty-name-field :deep(input) {
  font-size: 1.25rem;
  font-weight: 600;
}

.odoo-tabs {
  border-bottom: 1px solid var(--erp-border);
}

.odoo-tabs :deep(.v-tab) {
  text-transform: none;
  font-weight: 500;
  letter-spacing: 0;
}

.odoo-tabs :deep(.v-tab--selected) {
  font-weight: 600;
  border-bottom: 2px solid rgb(var(--v-theme-primary));
}

.odoo-tab-panel {
  border-top: 1px solid transparent;
}

.rules-rewards-grid {
  align-items: start;
  gap: 24px;
}

.loyalty-box-card {
  border: 1px solid var(--erp-border);
  border-radius: 6px;
  padding: 12px 14px;
  background: rgb(var(--v-theme-surface));
  transition: border-color 0.15s ease, background-color 0.15s ease;
}

.loyalty-box-card.clickable {
  cursor: pointer;
}

.loyalty-box-card.clickable:hover {
  border-color: rgb(var(--v-theme-primary));
}

.loyalty-add-box {
  justify-content: center;
  height: 44px;
  border-style: dashed;
}

.wizard-section-label {
  font-size: 11px;
  font-weight: 700;
  letter-spacing: 0.06em;
  color: rgb(var(--v-theme-primary));
  border-bottom: 1px solid var(--erp-border);
  padding-bottom: 4px;
  margin-bottom: 12px;
}

.inline-radio-row {
  display: flex;
  align-items: center;
  flex-wrap: nowrap;
  gap: 10px;
}

.inline-radio-label {
  font-size: 13px;
  font-weight: 500;
  color: var(--erp-text-secondary);
  white-space: nowrap;
  flex-shrink: 0;
}

.inline-radio-group {
  flex: 1 1 auto;
  min-width: 0;
}

.inline-radio-group :deep(.v-selection-control-group--inline) {
  flex-wrap: nowrap;
  gap: 4px;
}

.inline-radio-group :deep(.v-label) {
  font-size: 13px;
  white-space: nowrap;
}

.date-problem {
  display: flex;
  align-items: center;
  margin: 0;
  font-size: 13px;
  color: var(--erp-status-error);
}
</style>
