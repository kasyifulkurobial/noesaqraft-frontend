export type LoyaltyProgramType = 'PROMOTION' | 'COUPON' | 'LOYALTY_CARD' | 'EWALLET';
export type LoyaltyRewardType = 'PERCENT' | 'FIXED' | 'POINTS';

export interface LoyaltyProgramRecord {
  id: string;
  name: string;
  programType: LoyaltyProgramType;
  rewardType: LoyaltyRewardType;
  rewardValue: number;
  minPurchase: number;
  promoCode: string | null;
  usageLimit: number | null;
  perCustomerLimit: number | null;
  isActive: boolean;
  startDate: string | null;
  endDate: string | null;
}

export interface LoyaltyProgramPayload {
  name: string;
  programType: LoyaltyProgramType;
  rewardType: LoyaltyRewardType;
  rewardValue: number;
  minPurchase: number;
  promoCode: string | null;
  usageLimit: number | null;
  perCustomerLimit: number | null;
  isActive: boolean;
  startDate: string | null;
  endDate: string | null;
}

export const PROGRAM_TYPE_LABEL: Record<LoyaltyProgramType, string> = {
  PROMOTION: 'Promotion',
  COUPON: 'Discount code',
  LOYALTY_CARD: 'Loyalty card',
  EWALLET: 'eWallet & gift card',
};

/** Loyalty cards, eWallets and point rewards exist only at the Point of Sale: Sales orders cannot use them and Sales cannot edit them */
export const isPosOnlyProgram = (p: Pick<LoyaltyProgramRecord, 'programType' | 'rewardType'>) =>
  p.programType === 'LOYALTY_CARD' || p.programType === 'EWALLET' || p.rewardType === 'POINTS';

export const formatIdr = (amount: number) => new Intl.NumberFormat('id-ID', { style: 'currency', currency: 'IDR', maximumFractionDigits: 0 }).format(amount);

export function rewardText(p: Pick<LoyaltyProgramRecord, 'rewardType' | 'rewardValue'>): string {
  if (p.rewardType === 'PERCENT') return `${p.rewardValue}% off`;
  if (p.rewardType === 'FIXED') return `${formatIdr(p.rewardValue)} off`;
  return `${p.rewardValue}x loyalty points`;
}

/** The calendar day a stored date names (the API stores a typed day at UTC midnight) */
export const dayOf = (iso: string | null): string | null => (iso ? iso.slice(0, 10) : null);
