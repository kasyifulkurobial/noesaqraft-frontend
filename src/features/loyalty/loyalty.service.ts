import { apiClient } from '@/lib/api-client';
import type {
  GiftCardProgramDto,
  CreateGiftCardProgramInput,
  UpdateGiftCardProgramInput,
  LoyaltyCardDto,
  GenerateLoyaltyCardsInput,
  AdjustLoyaltyCardInput,
  SalesGiftCardProgramType,
} from '@nusa-erp/core-manifest';

export type LoyaltyProgramType = 'PROMOTION' | 'COUPON' | 'LOYALTY_CARD' | 'EWALLET' | 'GIFT_CARD';
export type LoyaltyRewardType = 'PERCENT' | 'FIXED' | 'POINTS';

export interface LoyaltyRuleItem {
  id: string;
  sequence?: number;
  code: string | null;
  minimumQty: number;
  minimumAmount: number;
  minimumAmountTaxMode: 'tax_included' | 'tax_excluded';
  productIds: string[];
  categoryIds: string[];
  productTagId: string | null;
}

export interface LoyaltyRewardItem {
  id: string;
  sequence?: number;
  rewardType: 'discount' | 'product' | 'free_shipping' | 'points';
  discount: number;
  discountMode: 'percent' | 'per_order';
  discountApplicability: 'order' | 'cheapest' | 'specific';
  discountMaxAmount: number;
  discountProductIds: string[];
  discountProductCategoryIds: string[];
  discountProductTagId: string | null;
  rewardProductId: string | null;
  rewardProductQty: number;
  rewardProductTagId?: string | null;
  description: string | null;
}

export interface LoyaltyProgramRecord {
  id: string;
  companyId?: string;
  companyName?: string | null;
  name: string;
  programType: LoyaltyProgramType;
  rewardType: LoyaltyRewardType;
  rewardValue: number;
  minPurchase: number;
  promoCode: string | null;
  usageLimit: number | null;
  perCustomerLimit: number | null;
  limitUsage: boolean;
  currencyCode: string;
  pricelistIds: string[];
  availableOnSales: boolean;
  availableOnPos: boolean;
  isActive: boolean;
  startDate: string | null;
  endDate: string | null;
  discountCount?: number;
  rules: LoyaltyRuleItem[];
  rewards: LoyaltyRewardItem[];
}

export interface LoyaltyProgramPayload {
  name: string;
  programType: LoyaltyProgramType;
  rewardType?: LoyaltyRewardType;
  rewardValue?: number;
  minPurchase?: number;
  promoCode?: string | null;
  usageLimit?: number | null;
  perCustomerLimit?: number | null;
  limitUsage?: boolean;
  currencyCode?: string;
  pricelistIds?: string[];
  availableOnSales?: boolean;
  availableOnPos?: boolean;
  isActive: boolean;
  startDate: string | null;
  endDate: string | null;
  rules?: Array<Omit<LoyaltyRuleItem, 'id'> & { id?: string }>;
  rewards?: Array<Omit<LoyaltyRewardItem, 'id'> & { id?: string }>;
}

export const PROGRAM_TYPE_LABEL: Record<LoyaltyProgramType, string> = {
  PROMOTION: 'Promotion',
  COUPON: 'Discount Code',
  LOYALTY_CARD: 'Loyalty Card',
  EWALLET: 'eWallet',
  GIFT_CARD: 'Gift Card',
};

export const PROGRAM_TYPE_DESCRIPTION: Record<LoyaltyProgramType, string> = {
  PROMOTION: 'Automatically grant a discount or reward when customers match conditional rules.',
  COUPON: 'Define discount codes on conditional rules then share them with your customers for rewards.',
  LOYALTY_CARD: 'Customers earn points on purchases and redeem them for rewards in Point of Sale.',
  EWALLET: 'Managed in Point of Sale as stored customer eWallet balance.',
  GIFT_CARD: 'Managed in Point of Sale / Gift Cards & eWallet as prepaid gift cards.',
};

/** Loyalty cards, eWallets and point rewards exist only at the Point of Sale: Sales orders cannot use them and Sales cannot edit them */
export const isPosOnlyProgram = (p: Pick<LoyaltyProgramRecord, 'programType' | 'rewardType'>) =>
  p.programType === 'LOYALTY_CARD' || p.programType === 'EWALLET' || p.programType === 'GIFT_CARD' || p.rewardType === 'POINTS';

export const formatIdr = (amount: number, currencyCode = 'IDR') => {
  const curr = (currencyCode || 'IDR').toUpperCase();
  try {
    return new Intl.NumberFormat('id-ID', { style: 'currency', currency: curr, maximumFractionDigits: curr === 'IDR' ? 0 : 2 }).format(amount);
  } catch {
    return `${curr} ${Number(amount).toLocaleString('id-ID')}`;
  }
};

export function rewardText(p: Pick<LoyaltyProgramRecord, 'rewardType' | 'rewardValue' | 'currencyCode'>): string {
  if (p.rewardType === 'PERCENT') return `${p.rewardValue}% off`;
  if (p.rewardType === 'FIXED') return `${formatIdr(p.rewardValue, p.currencyCode)} off`;
  return `${p.rewardValue}x loyalty points`;
}

/** The calendar day a stored date names (the API stores a typed day at UTC midnight) */
export const dayOf = (iso: string | null): string | null => (iso ? iso.slice(0, 10) : null);

/**
 * Independent Loyalty API service (mirrors Odoo's `loyalty` module).
 * Routes directly to `/loyalty/programs` and `/loyalty/gift-cards-ewallet` without depending on Sales.
 */
export const loyaltyApi = {
  async getLoyaltyPrograms(params?: { search?: string; programType?: string; isActive?: boolean }): Promise<LoyaltyProgramRecord[]> {
    const query = new URLSearchParams();
    if (params) {
      if (params.search) query.append('search', params.search.slice(0, 100));
      if (params.programType) query.append('programType', params.programType);
      if (params.isActive !== undefined) query.append('isActive', String(params.isActive));
    }
    const qs = query.toString();
    return apiClient.get<LoyaltyProgramRecord[]>(`/loyalty/programs${qs ? `?${qs}` : ''}`);
  },

  async getLoyaltyProgram(id: string): Promise<LoyaltyProgramRecord> {
    return apiClient.get<LoyaltyProgramRecord>(`/loyalty/programs/${id}`);
  },

  async createLoyaltyProgram(payload: LoyaltyProgramPayload): Promise<LoyaltyProgramRecord> {
    return apiClient.post<LoyaltyProgramRecord>('/loyalty/programs', payload);
  },

  async updateLoyaltyProgram(id: string, payload: LoyaltyProgramPayload): Promise<LoyaltyProgramRecord> {
    return apiClient.patch<LoyaltyProgramRecord>(`/loyalty/programs/${id}`, payload);
  },

  async deleteLoyaltyProgram(id: string): Promise<any> {
    return apiClient.delete<any>(`/loyalty/programs/${id}`);
  },

  async getGiftCardPrograms(programType?: SalesGiftCardProgramType): Promise<GiftCardProgramDto[]> {
    const qs = programType ? `?programType=${programType}` : '';
    return apiClient.get<GiftCardProgramDto[]>(`/loyalty/gift-cards-ewallet${qs}`);
  },

  async getGiftCardProgram(id: string): Promise<GiftCardProgramDto> {
    return apiClient.get<GiftCardProgramDto>(`/loyalty/gift-cards-ewallet/${id}`);
  },

  async createGiftCardProgram(payload: CreateGiftCardProgramInput): Promise<GiftCardProgramDto> {
    return apiClient.post<GiftCardProgramDto>('/loyalty/gift-cards-ewallet', payload);
  },

  async updateGiftCardProgram(id: string, payload: UpdateGiftCardProgramInput): Promise<GiftCardProgramDto> {
    return apiClient.put<GiftCardProgramDto>(`/loyalty/gift-cards-ewallet/${id}`, payload);
  },

  async deleteGiftCardProgram(id: string): Promise<{ deleted: true; id: string }> {
    return apiClient.delete<{ deleted: true; id: string }>(`/loyalty/gift-cards-ewallet/${id}`);
  },

  async generateGiftCards(programId: string, payload: GenerateLoyaltyCardsInput): Promise<LoyaltyCardDto[]> {
    return apiClient.post<LoyaltyCardDto[]>(`/loyalty/gift-cards-ewallet/${programId}/cards/generate`, payload);
  },

  async getLoyaltyCard(cardId: string): Promise<LoyaltyCardDto> {
    return apiClient.get<LoyaltyCardDto>(`/loyalty/gift-cards-ewallet/cards/${cardId}`);
  },

  async adjustLoyaltyCard(cardId: string, payload: AdjustLoyaltyCardInput): Promise<LoyaltyCardDto> {
    return apiClient.put<LoyaltyCardDto>(`/loyalty/gift-cards-ewallet/cards/${cardId}`, payload);
  },

  async deleteLoyaltyCard(cardId: string): Promise<{ deleted: true; id: string }> {
    return apiClient.delete<{ deleted: true; id: string }>(`/loyalty/gift-cards-ewallet/cards/${cardId}`);
  },
};
