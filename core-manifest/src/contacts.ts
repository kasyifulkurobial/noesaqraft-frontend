import type { TaxIdType } from './tax-identity.js';

export type ContactType = 'PERSON' | 'COMPANY';

export interface ContactBankAccountDto {
  id?: string;
  bankName: string;
  accountNumber: string;
  accountHolder: string;
  branch?: string | null;
  isPrimary?: boolean;
}

export type ContactAddressType = 'CONTACT' | 'INVOICE' | 'DELIVERY' | 'OTHER';

export const CONTACT_ADDRESS_TYPES: ContactAddressType[] = ['CONTACT', 'INVOICE', 'DELIVERY', 'OTHER'];

export interface ContactTagRef {
  id: string;
  name: string;
  colorHex: string | null;
}

/** A contact that already has the email, tax number or name being entered */
export interface ContactDuplicateDto {
  id: string;
  name: string;
  type: ContactType;
  email: string | null;
  taxIdNumber: string | null;
  reasons: Array<'EMAIL' | 'TAX_ID' | 'NAME'>;
}

export interface ContactMergeResultDto {
  targetId: string;
  mergedContacts: number;
  /** What was pointed at the kept contact, by kind */
  moved: Record<string, number>;
}

export interface ContactAddressDto {
  id?: string;
  /** What the address is for: documents take the invoice and delivery addresses from here (default CONTACT) */
  type?: ContactAddressType;
  label: string;
  street: string;
  street2?: string | null;
  city: string;
  province: string;
  postalCode: string;
  countryCode?: string;
  isPrimary?: boolean;
}

export interface ContactListItemDto {
  id: string;
  companyId: string;
  type: ContactType;
  name: string;
  email?: string | null;
  phone?: string | null;
  mobile?: string | null;
  website?: string | null;
  parentContactId?: string | null;
  parentContactName?: string | null;
  isCustomer: boolean;
  isVendor: boolean;
  notes?: string | null;
  isActive: boolean;
  primaryCity?: string | null;
  /** When the photo or logo was last set; null = none */
  imageUpdatedAt?: string | null;
  tags?: ContactTagRef[];
  /** Tax identity; numbers are stored as digits only */
  taxIdType: TaxIdType | null;
  taxIdNumber: string | null;
  nitku: string | null;
  isPkp: boolean;
  creditLimit?: string;
  bankAccounts?: ContactBankAccountDto[];
  createdAt: string;
  updatedAt: string;
}

/** The same fields on create, update and read */
export interface ContactProfileFields {
  jobPosition?: string | null;
  industry?: string | null;
  /** Company registration number, when it differs from the tax number */
  companyRegistry?: string | null;
  /** What a new quotation or invoice of this customer starts with */
  salespersonId?: string | null;
  customerPaymentTermId?: string | null;
  customerPaymentMethod?: string | null;
  priceListId?: string | null;
  deliveryCarrierId?: string | null;
  /** Customer code and exemption reason in Avalara */
  avalaraPartnerCode?: string | null;
  avalaraExemption?: string | null;
  tax1099Box?: string | null;
  /** Address on the Peppol network: scheme (EAS) and number */
  peppolScheme?: string | null;
  peppolId?: string | null;
  /** Shown to whoever picks the contact on a sales or a purchase document */
  saleWarning?: string | null;
  purchaseWarning?: string | null;
  /** MANUAL: the automatic follow-up levels skip this customer */
  followUpMode?: 'AUTOMATIC' | 'MANUAL';
  followUpUserId?: string | null;
  /** No automatic reminder before this day */
  nextFollowUpDate?: string | null;
}

export interface ContactDetailDto extends ContactListItemDto, ContactProfileFields {
  /** Set by hand on the contact; empty = detected from the fiscal positions */
  fiscalPositionId?: string | null;
  internalReference?: string | null;
  /** What a new bill of this vendor starts with */
  vendorPaymentTermId?: string | null;
  vendorPaymentTermName?: string | null;
  vendorPaymentMethod?: string | null;
  fiscalPositionName?: string | null;
  salespersonName?: string | null;
  customerPaymentTermName?: string | null;
  priceListName?: string | null;
  deliveryCarrierName?: string | null;
  followUpUserName?: string | null;
  parentContact?: {
    id: string;
    name: string;
    type?: ContactType;
  } | null;
  addresses: ContactAddressDto[];
  subContacts?: Array<{
    id: string;
    name: string;
    type: ContactType;
    email?: string | null;
    phone?: string | null;
    mobile?: string | null;
    jobPosition?: string | null;
    imageUpdatedAt?: string | null;
    isActive?: boolean;
  }>;
}

export interface PaginatedContactsResponse {
  data: ContactListItemDto[];
  total: number;
  page: number;
  limit: number;
  totalPages: number;
}
