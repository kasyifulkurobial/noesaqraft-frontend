/**
 * Products Module Types & DTO Contracts
 * Shared between backend API core and frontend applications.
 */

export type ProductType = 'GOODS' | 'SERVICE' | 'COMBO';
export type CostingMethod = 'AVCO' | 'FIFO' | 'STANDARD';
export type ValuationMode = 'AUTOMATED' | 'MANUAL';
export type PurchaseBillingPolicy = 'ORDERED' | 'RECEIVED';
export type SalesInvoicePolicy = 'ORDERED' | 'DELIVERED';
export type TrackingMethod = 'NONE' | 'LOT' | 'SERIAL';

export interface AvataxCategoryDto {
  id: string;
  code: string;
  description: string;
}

export interface ProductCategoryDto {
  id: string;
  companyId: string;
  name: string;
  completeName?: string;
  code: string | null;
  parentId: string | null;
  parentName?: string | null;
  avataxCategoryId?: string | null;
  avataxCategory?: AvataxCategoryDto | null;
  costingMethod?: CostingMethod;
  valuationMode?: ValuationMode;
  isActive: boolean;
  productCount?: number;
  createdAt: string;
  updatedAt: string;
}

export interface UomCategoryDto {
  id: string;
  tenantId: string;
  name: string;
  isActive: boolean;
  uoms?: UomDto[];
  createdAt: string;
  updatedAt: string;
}

export interface UomDto {
  id: string;
  tenantId: string;
  categoryId: string;
  categoryName?: string;
  name: string;
  symbol: string;
  conversionFactor: string; // Serialized Decimal string e.g. "1.000000" or "0.001000"
  roundingPrecision: string; // Serialized Decimal string e.g. "0.0010"
  isBaseUnit: boolean;
  isActive: boolean;
  /** DJP unit code used on e-Faktur (Phase 17.3) */
  coretaxUnitCode: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface UomConversionRequestDto {
  fromUomId: string;
  toUomId: string;
  quantity: number | string;
}

export interface UomConversionResultDto {
  fromUomId: string;
  fromName: string;
  fromSymbol: string;
  toUomId: string;
  toName: string;
  toSymbol: string;
  originalQuantity: string;
  convertedQuantity: string;
  conversionFactor: string;
  categoryName: string;
}

export interface ProductListItemDto {
  id: string;
  companyId: string;
  name: string;
  internalReference: string | null; // SKU
  barcode: string | null;
  description: string | null;
  productType: ProductType;
  categoryId: string | null;
  categoryName: string | null;
  baseUomId: string;
  baseUomName: string;
  baseUomSymbol: string;
  purchaseUomId: string | null;
  purchaseUomSymbol: string | null;
  salePrice: string; // Serialized Decimal string e.g. "1250000.00"
  /** Serialized Decimal string e.g. "950000.00"; null for a user who may not see product costs (products.read only) */
  purchasePrice: string | null;
  /** Serialized Decimal string per Base UoM (Phase 18.4b); null for a user who may not see product costs */
  averageCost?: string | null;
  purchasePolicy?: PurchaseBillingPolicy; // ORDERED or RECEIVED (Phase 18.4d)
  salesInvoicePolicy?: SalesInvoicePolicy; // ORDERED or DELIVERED (Odoo 19 sale.invoice_policy)
  /** Landed cost product (Phase 18.10): its vendor bill lines can be spread over receipts */
  landedCostOk?: boolean;
  landedCostSplitMethod?: 'EQUAL' | 'BY_QUANTITY' | 'BY_CURRENT_COST' | 'BY_WEIGHT' | 'BY_VOLUME' | null;
  /** Per base unit, for the By Weight / By Volume landed cost split */
  weight?: string;
  volume?: string;
  trackingMethod?: TrackingMethod; // NONE, LOT, or SERIAL (Phase 18.5a)
  useExpirationDate?: boolean;
  expirationTimeDays?: number | null;
  useTimeDays?: number | null;
  removalTimeDays?: number | null;
  alertTimeDays?: number | null;
  /** Default PPN codes for new document lines (Phase 17.2) */
  saleTaxCodeId: string | null;
  purchaseTaxCodeId: string | null;
  avataxCategoryId?: string | null;
  invoiceMailTemplateId?: string | null;
  templateId?: string | null;
  templateVariantCount?: number;
  imageUpdatedAt?: string | null;
  variantValues?: Array<{ attributeId: string; attributeName: string; valueId: string; valueName: string; htmlColor?: string | null }>;
  isFavorite?: boolean;
  quotationDescription?: string | null;
  saleWarning?: string | null;
  optionalProductIds?: string[];
  comboIds?: string[];
  tagIds?: string[];
  tags?: Array<{ id: string; name: string; color: string }>;
  currencyCode: string;
  canBeSold: boolean;
  canBePurchased: boolean;
  isActive: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface ProductDetailDto extends ProductListItemDto {
  category?: ProductCategoryDto | null;
  categoryBreadcrumb?: string | null;
  avataxCategory?: AvataxCategoryDto | null;
  invoiceMailTemplateName?: string | null;
  baseUom?: UomDto | null;
  purchaseUom?: UomDto | null;
  saleTaxCodeName?: string | null;
  purchaseTaxCodeName?: string | null;
  variantValues?: Array<{ attributeId: string; attributeName: string; valueId: string; valueName: string; htmlColor?: string | null }>;
  createdById: string | null;
  updatedById: string | null;
}

export interface PaginatedProductsResponse {
  data: ProductListItemDto[];
  meta: {
    total: number;
    page: number;
    limit: number;
    totalPages: number;
  };
}

// -------------------------------------------------------------
// PRODUCT PACKAGING (Phase 18.5d)
// -------------------------------------------------------------

export interface ProductPackagingDto {
  id: string;
  companyId: string;
  productId?: string;
  productName?: string;
  name: string;
  quantity: string;
  barcode: string | null;
  isDefaultSales: boolean;
  isDefaultPurchase: boolean;
  sequence: number;
  createdAt: string;
  updatedAt: string;
}

export interface CreateProductPackagingPayload {
  name: string;
  quantity: number | string;
  barcode?: string | null;
  isDefaultSales?: boolean;
  isDefaultPurchase?: boolean;
  sequence?: number;
}

export interface UpdateProductPackagingPayload {
  name?: string;
  quantity?: number | string;
  barcode?: string | null;
  isDefaultSales?: boolean;
  isDefaultPurchase?: boolean;
  sequence?: number;
}

export interface BarcodeLookupResultDto {
  type: 'PRODUCT' | 'PACKAGING';
  productId: string;
  productName: string;
  productSku: string | null;
  baseUomId: string;
  baseUomSymbol: string;
  salePrice: string;
  purchasePrice: string | null;
  packagingId: string | null;
  packagingName: string | null;
  packagingQuantity: string | null;
  matchedBarcode: string;
}

// -------------------------------------------------------------
// PRODUCT PRICELISTS (independent of Retail/Sales/POS, Odoo product.pricelist)
// -------------------------------------------------------------

export type PriceListApplyOn = 'ALL' | 'CATEGORY' | 'TEMPLATE' | 'PRODUCT';
export type PriceListComputePrice = 'FIXED' | 'DISCOUNT' | 'FORMULA';
export type PriceListBase = 'LIST_PRICE' | 'STANDARD_PRICE';

export interface PriceListItemDto {
  id: string;
  applyOn?: PriceListApplyOn;
  productId: string | null;
  productName: string | null;
  templateId: string | null;
  templateName: string | null;
  categoryId?: string | null;
  categoryName?: string | null;
  computePrice?: PriceListComputePrice;
  base?: PriceListBase;
  minQuantity?: number | string | null;
  fixedPrice: string | null;
  discountPercent: string | null;
  priceSurcharge?: string | null;
  startDate?: string | null;
  endDate?: string | null;
}

export interface PriceListRuleWithParentDto extends PriceListItemDto {
  priceListId: string;
  priceListName: string;
  currencyCode: string;
}

export interface PriceListDto {
  id: string;
  name: string;
  currencyCode: string;
  countryCodes?: string[];
  registerId: string | null;
  registerName: string | null;
  priority: number;
  startDate: string | null;
  endDate: string | null;
  isActive: boolean;
  version: number;
  itemCount: number;
  items?: PriceListItemDto[];
}

export interface PriceListPayload {
  name: string;
  currencyCode?: string;
  countryCodes?: string[];
  registerId?: string | null;
  priority: number;
  startDate?: string | null;
  endDate?: string | null;
  isActive: boolean;
  version?: number;
  items: Array<{
    applyOn?: PriceListApplyOn;
    productId?: string | null;
    templateId?: string | null;
    categoryId?: string | null;
    computePrice?: PriceListComputePrice;
    base?: PriceListBase;
    minQuantity?: number | null;
    fixedPrice?: number | null;
    discountPercent?: number | null;
    priceSurcharge?: number | null;
    startDate?: string | null;
    endDate?: string | null;
  }>;
}
