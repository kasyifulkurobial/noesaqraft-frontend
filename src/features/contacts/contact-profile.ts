import type { ContactDetailDto, ContactProfileFields } from '@nusa-erp/core-manifest';

/** What the tabs of the contact form edit besides name, address and tax identity: sent as it is, null clears a value */
export type ContactProfile = Required<ContactProfileFields> & {
  fiscalPositionId: string | null;
  internalReference: string | null;
  vendorPaymentTermId: string | null;
  vendorPaymentMethod: string | null;
};

const EMPTY: ContactProfile = {
  jobPosition: null,
  industry: null,
  companyRegistry: null,
  salespersonId: null,
  customerPaymentTermId: null,
  customerPaymentMethod: null,
  priceListId: null,
  deliveryCarrierId: null,
  avalaraPartnerCode: null,
  avalaraExemption: null,
  tax1099Box: null,
  peppolScheme: null,
  peppolId: null,
  saleWarning: null,
  purchaseWarning: null,
  followUpMode: 'AUTOMATIC',
  followUpUserId: null,
  nextFollowUpDate: null,
  fiscalPositionId: null,
  internalReference: null,
  vendorPaymentTermId: null,
  vendorPaymentMethod: null,
};

export function profileOf(contact?: ContactDetailDto): ContactProfile {
  if (!contact) return { ...EMPTY };
  const entries = Object.keys(EMPTY).map((key) => [key, contact[key as keyof ContactProfile] ?? EMPTY[key as keyof ContactProfile]]);
  const profile = Object.fromEntries(entries) as ContactProfile;
  return { ...profile, nextFollowUpDate: profile.nextFollowUpDate?.slice(0, 10) ?? null };
}

export function profilePayload(profile: ContactProfile): ContactProfile {
  return Object.fromEntries(Object.entries(profile).map(([key, value]) => [key, typeof value === 'string' ? value.trim() || null : value])) as ContactProfile;
}

/** The customer code Avalara gets: the one set by hand, else one made from the contact */
export const avalaraCode = (contact: { id: string } | null, partnerCode: string | null | undefined): string =>
  partnerCode?.trim() || (contact ? `Contact ${contact.id.slice(0, 8)}` : '');
