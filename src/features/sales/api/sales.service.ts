import { apiClient } from '@/lib/api-client';
import { productExtrasApi } from '@/features/products/product-extras.service';
import { mailTemplatesApi } from '@/features/collaboration/mail-templates.service';
import { paymentApi } from '@/features/payment/payment.service';
import { deliveryApi } from '@/features/delivery/delivery.service';
import { loyaltyApi } from '@/features/loyalty/loyalty.service';
import { subscriptionsApi } from '@/features/subscriptions/subscriptions.service';
import type { LoyaltyProgramPayload, LoyaltyProgramRecord } from '../loyalty-program';
import type {
  SalesOrderListItemDto,
  SalesOrderDetailDto,
  PaginatedSalesOrdersResponse,
  SalesDashboardMetricsDto,
  CreateSalesOrderInput,
  UpdateSalesOrderInput,
  CancelSalesOrderInput,
  SalesPromotionDto,
  SubscriptionPlanDto,
  SubscriptionCloseReasonDto,
  SubscriptionListItemDto,
  SubscriptionSummaryKpiDto,
  ProcessRecurringInvoicesResultDto,
  CreateSubscriptionPlanPayload,
  UpdateSubscriptionPlanPayload,
  CreateSubscriptionCloseReasonPayload,
  UpdateSubscriptionCloseReasonPayload,
  DeliveryCarrierDto,
  CreateDeliveryCarrierInput,
  UpdateDeliveryCarrierInput,
  ProductTagDto,
  CreateProductTagInput,
  UpdateProductTagInput,
  ProductComboDto,
  CreateProductComboInput,
  UpdateProductComboInput,
  QuotationDocumentDto,
  CreateQuotationDocumentInput,
  UpdateQuotationDocumentInput,
  PaymentProviderDto,
  CreatePaymentProviderInput,
  UpdatePaymentProviderInput,
  PaymentMethodDto,
  CreatePaymentMethodInput,
  UpdatePaymentMethodInput,
  MailTemplateDto,
  CreateMailTemplateInput,
  UpdateMailTemplateInput,
  GiftCardProgramDto,
  CreateGiftCardProgramInput,
  UpdateGiftCardProgramInput,
  LoyaltyCardDto,
  GenerateLoyaltyCardsInput,
  AdjustLoyaltyCardInput,
  SalesGiftCardProgramType,
  CommissionPlanDto,
  CreateCommissionPlanInput,
  UpdateCommissionPlanInput,
  CommissionAdjustmentDto,
  CreateCommissionAdjustmentInput,
  UpdateCommissionAdjustmentInput,
  CommissionAchievementRowDto,
  CommissionReportRowDto,
} from '@nusa-erp/core-manifest';

export interface SalesQueryParams {
  search?: string;
  status?: string;
  customerId?: string;
  productId?: string;
  opportunityId?: string;
  salespersonId?: string;
  teamId?: string;
  invoiceStatus?: 'NOTHING' | 'TO_INVOICE' | 'INVOICED' | 'UPSELLING';
  /** Quotations created from a CRM opportunity only (quotations list). */
  fromOpportunity?: boolean;
  startDate?: string;
  endDate?: string;
  page?: number;
  limit?: number;
  sortBy?: string;
  sortOrder?: 'asc' | 'desc';
}

/** A price list a quotation can use on a date (active and within its dates) */
export interface AvailablePriceListDto {
  id: string;
  name: string;
  currencyCode: string;
  startDate: string | null;
  endDate: string | null;
}

export interface WhatsAppShareDto {
  customerPhone: string | null;
  customerName: string;
  documentNumber: string;
  totalAmount: string;
  messageText: string;
  /** wa.me link with the customer's phone and the message */
  whatsappUrl: string;
}

/** Documents per status of the whole filtered list (every page), `GET /sales/{quotations|orders}/status-counts`; the `status` filter is ignored */
export interface SalesStatusCountsDto {
  total: number;
  counts: Record<'DRAFT' | 'SENT' | 'CONFIRMED' | 'CANCELLED', number>;
}

export type SalesStatusCountsParams = Omit<SalesQueryParams, 'status' | 'page' | 'limit' | 'sortBy' | 'sortOrder'>;

/** The query string of a quotation or order list: every filter, the sort and the page */
function listQuery(params?: SalesQueryParams): string {
  const query = new URLSearchParams();
  if (params?.search) query.append('search', params.search.slice(0, 100));
  for (const key of ['status', 'customerId', 'productId', 'opportunityId', 'salespersonId', 'teamId', 'invoiceStatus', 'startDate', 'endDate', 'sortBy', 'sortOrder'] as const) {
    if (params?.[key]) query.append(key, params[key]!);
  }
  if (params?.fromOpportunity) query.append('fromOpportunity', 'true');
  if (params?.page) query.append('page', String(params.page));
  if (params?.limit) query.append('limit', String(params.limit));
  const qs = query.toString();
  return qs ? `?${qs}` : '';
}

export const salesApiService = {
  // -------------------------------------------------------------
  // DASHBOARD METRICS
  // -------------------------------------------------------------
  async getDashboard(params?: { startDate?: string; endDate?: string }): Promise<SalesDashboardMetricsDto> {
    const query = new URLSearchParams();
    if (params?.startDate) query.append('startDate', params.startDate);
    if (params?.endDate) query.append('endDate', params.endDate);
    const qs = query.toString();
    return apiClient.get<SalesDashboardMetricsDto>(`/sales/dashboard${qs ? `?${qs}` : ''}`);
  },

  // -------------------------------------------------------------
  // QUOTATIONS
  // -------------------------------------------------------------
  async getQuotations(params?: SalesQueryParams): Promise<PaginatedSalesOrdersResponse> {
    return apiClient.get<PaginatedSalesOrdersResponse>(`/sales/quotations${listQuery(params)}`);
  },

  // -------------------------------------------------------------
  // ORDERS
  // -------------------------------------------------------------
  async getOrders(params?: SalesQueryParams): Promise<PaginatedSalesOrdersResponse> {
    return apiClient.get<PaginatedSalesOrdersResponse>(`/sales/orders${listQuery(params)}`);
  },

  async getQuotationStatusCounts(params?: SalesStatusCountsParams): Promise<SalesStatusCountsDto> {
    return apiClient.get<SalesStatusCountsDto>(`/sales/quotations/status-counts${listQuery(params)}`);
  },

  async getOrderStatusCounts(params?: SalesStatusCountsParams): Promise<SalesStatusCountsDto> {
    return apiClient.get<SalesStatusCountsDto>(`/sales/orders/status-counts${listQuery(params)}`);
  },

  async getOrderById(id: string): Promise<SalesOrderDetailDto> {
    return apiClient.get<SalesOrderDetailDto>(`/sales/orders/${id}`);
  },

  async createOrder(payload: CreateSalesOrderInput): Promise<SalesOrderDetailDto> {
    return apiClient.post<SalesOrderDetailDto>('/sales/orders', payload);
  },

  async updateOrder(id: string, payload: UpdateSalesOrderInput): Promise<SalesOrderDetailDto> {
    return apiClient.patch<SalesOrderDetailDto>(`/sales/orders/${id}`, payload);
  },

  async markAsSent(id: string): Promise<SalesOrderDetailDto> {
    return apiClient.post<SalesOrderDetailDto>(`/sales/orders/${id}/mark-sent`);
  },

  /** `overrideCreditLimit` confirms an order that takes the customer over their credit limit (needs sales.credit.override) */
  async confirmOrder(id: string, overrideCreditLimit = false): Promise<SalesOrderDetailDto> {
    return apiClient.post<SalesOrderDetailDto>(`/sales/orders/${id}/confirm`, overrideCreditLimit ? { overrideCreditLimit: true } : undefined);
  },

  async cancelOrder(id: string, payload: CancelSalesOrderInput): Promise<SalesOrderDetailDto> {
    return apiClient.post<SalesOrderDetailDto>(`/sales/orders/${id}/cancel`, payload);
  },

  // -------------------------------------------------------------
  // TO INVOICE & WORKFLOW (Phase 18.2)
  // -------------------------------------------------------------
  async getOrdersToInvoice(params?: SalesQueryParams): Promise<PaginatedSalesOrdersResponse> {
    const query = new URLSearchParams();
    if (params) {
      if (params.search) query.append('search', params.search.slice(0, 100));
      if (params.customerId) query.append('customerId', params.customerId);
      if (params.page) query.append('page', String(params.page));
      if (params.limit) query.append('limit', String(params.limit));
      if (params.sortBy) query.append('sortBy', params.sortBy);
      if (params.sortOrder) query.append('sortOrder', params.sortOrder);
    }
    const qs = query.toString();
    return apiClient.get<PaginatedSalesOrdersResponse>(`/sales/orders/to-invoice${qs ? `?${qs}` : ''}`);
  },

  async lockOrder(id: string): Promise<SalesOrderDetailDto> {
    return apiClient.post<SalesOrderDetailDto>(`/sales/orders/${id}/lock`);
  },

  async unlockOrder(id: string): Promise<SalesOrderDetailDto> {
    return apiClient.post<SalesOrderDetailDto>(`/sales/orders/${id}/unlock`);
  },

  async setToQuotation(id: string): Promise<SalesOrderDetailDto> {
    return apiClient.post<SalesOrderDetailDto>(`/sales/orders/${id}/set-to-quotation`);
  },

  async sendOrderEmail(id: string, payload: any): Promise<any> {
    return apiClient.post<any>(`/sales/orders/${id}/send-email`, payload);
  },

  async getWhatsAppShare(id: string): Promise<WhatsAppShareDto> {
    return apiClient.get<WhatsAppShareDto>(`/sales/orders/${id}/whatsapp-share`);
  },

  // -------------------------------------------------------------
  // PROMOTIONS (Discount & Loyalty programs on a quotation)
  // -------------------------------------------------------------
  async getEligiblePrograms(id: string): Promise<SalesPromotionDto[]> {
    return apiClient.get<SalesPromotionDto[]>(`/sales/orders/${id}/eligible-programs`);
  },

  async applyPromoCode(id: string, code: string): Promise<SalesOrderDetailDto> {
    return apiClient.post<SalesOrderDetailDto>(`/sales/orders/${id}/promo-code`, { code });
  },

  async applyReward(id: string, programId: string): Promise<SalesOrderDetailDto> {
    return apiClient.post<SalesOrderDetailDto>(`/sales/orders/${id}/rewards`, { programId });
  },

  async removeReward(id: string, lineId: string): Promise<SalesOrderDetailDto> {
    return apiClient.delete<SalesOrderDetailDto>(`/sales/orders/${id}/rewards/${lineId}`);
  },

  /** The copy, plus the names of the discounts of the original that could not be applied to it again */
  async duplicateOrder(id: string): Promise<SalesOrderDetailDto & { skippedRewards: string[] }> {
    return apiClient.post<SalesOrderDetailDto & { skippedRewards: string[] }>(`/sales/orders/${id}/duplicate`);
  },

  async deleteOrder(id: string): Promise<{ deleted: true }> {
    return apiClient.delete<{ deleted: true }>(`/sales/orders/${id}`);
  },

  /** Price lists usable on `date` (YYYY-MM-DD) */
  async getAvailablePriceLists(date: string): Promise<AvailablePriceListDto[]> {
    return apiClient.get<AvailablePriceListDto[]>(`/sales/price-lists?date=${encodeURIComponent(date)}`);
  },

  async priceLines(body: { priceListId: string | null; date?: string; lines: Array<{ productId: string; quantity: number; uomId?: string | null }> }): Promise<Array<{ unitPrice: number; discountPercent: number | null }>> {
    return apiClient.post('/sales/price-lines', body);
  },

  // -------------------------------------------------------------
  // QUOTATION TEMPLATES (Phase 18.2)
  // -------------------------------------------------------------
  async getQuotationTemplates(): Promise<any[]> {
    return apiClient.get<any[]>('/sales/quotation-templates');
  },

  async getQuotationTemplateById(id: string): Promise<any> {
    return apiClient.get<any>(`/sales/quotation-templates/${id}`);
  },

  async createQuotationTemplate(payload: any): Promise<any> {
    return apiClient.post<any>('/sales/quotation-templates', payload);
  },

  async updateQuotationTemplate(id: string, payload: any): Promise<any> {
    return apiClient.put<any>(`/sales/quotation-templates/${id}`, payload);
  },

  async deleteQuotationTemplate(id: string): Promise<{ success: boolean; id: string }> {
    return apiClient.delete<{ success: boolean; id: string }>(`/sales/quotation-templates/${id}`);
  },

  // -------------------------------------------------------------
  // DELIVERY METHODS (delegated to independent Delivery module)
  // -------------------------------------------------------------
  async getDeliveryMethods(): Promise<DeliveryCarrierDto[]> {
    return deliveryApi.getDeliveryMethods();
  },

  async getDeliveryMethodById(id: string): Promise<DeliveryCarrierDto> {
    return deliveryApi.getDeliveryMethodById(id);
  },

  async createDeliveryMethod(payload: CreateDeliveryCarrierInput): Promise<DeliveryCarrierDto> {
    return deliveryApi.createDeliveryMethod(payload);
  },

  async updateDeliveryMethod(id: string, payload: UpdateDeliveryCarrierInput): Promise<DeliveryCarrierDto> {
    return deliveryApi.updateDeliveryMethod(id, payload);
  },

  async deleteDeliveryMethod(id: string): Promise<{ success: boolean; id: string }> {
    return deliveryApi.deleteDeliveryMethod(id);
  },

  // -------------------------------------------------------------
  // PRODUCT TAGS (delegated to independent Products API)
  // -------------------------------------------------------------
  async getProductTags(): Promise<ProductTagDto[]> {
    return productExtrasApi.getProductTags();
  },

  async getProductTagById(id: string): Promise<ProductTagDto> {
    return productExtrasApi.getProductTagById(id);
  },

  async createProductTag(payload: CreateProductTagInput): Promise<ProductTagDto> {
    return productExtrasApi.createProductTag(payload);
  },

  async updateProductTag(id: string, payload: UpdateProductTagInput): Promise<ProductTagDto> {
    return productExtrasApi.updateProductTag(id, payload);
  },

  async deleteProductTag(id: string): Promise<{ success: boolean; id: string }> {
    return productExtrasApi.deleteProductTag(id);
  },

  // -------------------------------------------------------------
  // COMBO CHOICES (delegated to independent Products API)
  // -------------------------------------------------------------
  async getComboChoices(): Promise<ProductComboDto[]> {
    return productExtrasApi.getComboChoices();
  },

  async getComboChoiceById(id: string): Promise<ProductComboDto> {
    return productExtrasApi.getComboChoiceById(id);
  },

  async createComboChoice(payload: CreateProductComboInput): Promise<ProductComboDto> {
    return productExtrasApi.createComboChoice(payload);
  },

  async updateComboChoice(id: string, payload: UpdateProductComboInput): Promise<ProductComboDto> {
    return productExtrasApi.updateComboChoice(id, payload);
  },

  async deleteComboChoice(id: string): Promise<{ success: boolean; id: string }> {
    return productExtrasApi.deleteComboChoice(id);
  },

  // -------------------------------------------------------------
  // HEADERS / FOOTERS (Odoo 19 quotation.document)
  // -------------------------------------------------------------
  async getHeadersFooters(): Promise<QuotationDocumentDto[]> {
    return apiClient.get<QuotationDocumentDto[]>('/sales/headers-footers');
  },

  async getHeaderFooterById(id: string): Promise<QuotationDocumentDto> {
    return apiClient.get<QuotationDocumentDto>(`/sales/headers-footers/${id}`);
  },

  async createHeaderFooter(payload: CreateQuotationDocumentInput): Promise<QuotationDocumentDto> {
    return apiClient.post<QuotationDocumentDto>('/sales/headers-footers', payload);
  },

  async updateHeaderFooter(id: string, payload: UpdateQuotationDocumentInput): Promise<QuotationDocumentDto> {
    return apiClient.put<QuotationDocumentDto>(`/sales/headers-footers/${id}`, payload);
  },

  async deleteHeaderFooter(id: string): Promise<{ success: boolean; id: string }> {
    return apiClient.delete<{ success: boolean; id: string }>(`/sales/headers-footers/${id}`);
  },

  getHeaderFooterPdfUrl(id: string): string {
    const apiBase = (import.meta.env.VITE_API_BASE_URL as string) || 'http://localhost:4000/api/v1';
    return `${apiBase}/sales/headers-footers/${id}/pdf`;
  },

  // -------------------------------------------------------------
  // ONLINE PAYMENTS (delegated to independent Payment module)
  // -------------------------------------------------------------
  async getPaymentProviders(): Promise<PaymentProviderDto[]> {
    return paymentApi.getPaymentProviders();
  },

  async getPaymentProviderById(id: string): Promise<PaymentProviderDto> {
    return paymentApi.getPaymentProviderById(id);
  },

  async createPaymentProvider(payload: CreatePaymentProviderInput): Promise<PaymentProviderDto> {
    return paymentApi.createPaymentProvider(payload);
  },

  async updatePaymentProvider(id: string, payload: UpdatePaymentProviderInput): Promise<PaymentProviderDto> {
    return paymentApi.updatePaymentProvider(id, payload);
  },

  async deletePaymentProvider(id: string): Promise<{ deleted: true; id: string }> {
    return paymentApi.deletePaymentProvider(id);
  },

  async getPaymentMethods(): Promise<PaymentMethodDto[]> {
    return paymentApi.getPaymentMethods();
  },

  async getPaymentMethodById(id: string): Promise<PaymentMethodDto> {
    return paymentApi.getPaymentMethodById(id);
  },

  async createPaymentMethod(payload: CreatePaymentMethodInput): Promise<PaymentMethodDto> {
    return paymentApi.createPaymentMethod(payload);
  },

  async updatePaymentMethod(id: string, payload: UpdatePaymentMethodInput): Promise<PaymentMethodDto> {
    return paymentApi.updatePaymentMethod(id, payload);
  },

  async deletePaymentMethod(id: string): Promise<{ deleted: true; id: string }> {
    return paymentApi.deletePaymentMethod(id);
  },

  // -------------------------------------------------------------
  // EMAIL TEMPLATES (delegated to independent Collaboration mail-templates API)
  // -------------------------------------------------------------
  async getMailTemplates(model = 'sales.order'): Promise<MailTemplateDto[]> {
    return mailTemplatesApi.getMailTemplates(model);
  },

  async createMailTemplate(payload: CreateMailTemplateInput): Promise<MailTemplateDto> {
    return mailTemplatesApi.createMailTemplate(payload);
  },

  async updateMailTemplate(id: string, payload: UpdateMailTemplateInput): Promise<MailTemplateDto> {
    return mailTemplatesApi.updateMailTemplate(id, payload);
  },

  async deleteMailTemplate(id: string): Promise<{ deleted: true; id: string }> {
    return mailTemplatesApi.deleteMailTemplate(id);
  },

  async getSalesCustomers(params?: { search?: string; hasOrdersOnly?: boolean; page?: number; limit?: number }): Promise<any> {
    const query = new URLSearchParams();
    if (params) {
      if (params.search) query.append('search', params.search.slice(0, 100));
      if (params.hasOrdersOnly !== undefined) query.append('hasOrdersOnly', String(params.hasOrdersOnly));
      if (params.page) query.append('page', String(params.page));
      if (params.limit) query.append('limit', String(params.limit));
    }
    const qs = query.toString();
    return apiClient.get<any>(`/sales/customers${qs ? `?${qs}` : ''}`);
  },

  async getOrdersToUpsell(params?: SalesQueryParams): Promise<PaginatedSalesOrdersResponse> {
    const query = new URLSearchParams();
    if (params) {
      if (params.search) query.append('search', params.search.slice(0, 100));
      if (params.customerId) query.append('customerId', params.customerId);
      if (params.page) query.append('page', String(params.page));
      if (params.limit) query.append('limit', String(params.limit));
      if (params.sortBy) query.append('sortBy', params.sortBy);
      if (params.sortOrder) query.append('sortOrder', params.sortOrder);
    }
    const qs = query.toString();
    return apiClient.get<PaginatedSalesOrdersResponse>(`/sales/orders/upselling${qs ? `?${qs}` : ''}`);
  },


  // -------------------------------------------------------------
  // LOYALTY PROGRAMS (delegated to independent Loyalty module)
  // -------------------------------------------------------------
  async getLoyaltyPrograms(params?: { search?: string; programType?: string; isActive?: boolean }): Promise<LoyaltyProgramRecord[]> {
    return loyaltyApi.getLoyaltyPrograms(params);
  },

  async getLoyaltyProgram(id: string): Promise<LoyaltyProgramRecord> {
    return loyaltyApi.getLoyaltyProgram(id);
  },

  async createLoyaltyProgram(payload: LoyaltyProgramPayload): Promise<LoyaltyProgramRecord> {
    return loyaltyApi.createLoyaltyProgram(payload);
  },

  async updateLoyaltyProgram(id: string, payload: LoyaltyProgramPayload): Promise<LoyaltyProgramRecord> {
    return loyaltyApi.updateLoyaltyProgram(id, payload);
  },

  async deleteLoyaltyProgram(id: string): Promise<any> {
    return loyaltyApi.deleteLoyaltyProgram(id);
  },

  async getReportingBreakdown(params?: { groupBy?: 'sales' | 'salesperson' | 'product' | 'customer'; startDate?: string; endDate?: string }): Promise<any> {
    const query = new URLSearchParams();
    if (params) {
      if (params.groupBy) query.append('groupBy', params.groupBy);
      if (params.startDate) query.append('startDate', params.startDate);
      if (params.endDate) query.append('endDate', params.endDate);
    }
    const qs = query.toString();
    return apiClient.get<any>(`/sales/reports/breakdown${qs ? `?${qs}` : ''}`);
  },

  // -------------------------------------------------------------
  // SUBSCRIPTIONS & RECURRING BILLING (delegated to Subscriptions module)
  // -------------------------------------------------------------
  async getSubscriptions(params?: {
    search?: string;
    status?: string;
    subscriptionState?: string;
    planId?: string;
    customerId?: string;
    page?: number;
    limit?: number;
  }): Promise<{ data: SubscriptionListItemDto[]; meta: { total: number; page: number; limit: number; totalPages: number } }> {
    return subscriptionsApi.getSubscriptions(params);
  },

  async getSubscriptionKpis(): Promise<SubscriptionSummaryKpiDto> {
    return subscriptionsApi.getSubscriptionKpis();
  },

  async pauseSubscription(id: string): Promise<any> {
    return subscriptionsApi.pauseSubscription(id);
  },

  async resumeSubscription(id: string): Promise<any> {
    return subscriptionsApi.resumeSubscription(id);
  },

  async closeSubscription(id: string, payload: { closeReasonId: string; closeReasonDetail?: string }): Promise<any> {
    return subscriptionsApi.closeSubscription(id, payload);
  },

  async renewSubscription(id: string): Promise<any> {
    return subscriptionsApi.renewSubscription(id);
  },

  async generateSubscriptionInvoice(id: string): Promise<{ invoice: any; created: boolean; nextInvoiceDate: string }> {
    return subscriptionsApi.generateSubscriptionInvoice(id);
  },

  async updateSubscriptionSettings(id: string, payload: { planId?: string; nextInvoiceDate?: string; subscriptionEndDate?: string | null }): Promise<any> {
    return subscriptionsApi.updateSubscriptionSettings(id, payload);
  },

  async processDueRecurringInvoices(): Promise<ProcessRecurringInvoicesResultDto> {
    return subscriptionsApi.processDueRecurringInvoices();
  },

  // -------------------------------------------------------------
  // SUBSCRIPTION PLANS
  // -------------------------------------------------------------
  async getSubscriptionPlans(): Promise<SubscriptionPlanDto[]> {
    return subscriptionsApi.getSubscriptionPlans();
  },

  async createSubscriptionPlan(payload: CreateSubscriptionPlanPayload): Promise<SubscriptionPlanDto> {
    return subscriptionsApi.createSubscriptionPlan(payload);
  },

  async updateSubscriptionPlan(id: string, payload: UpdateSubscriptionPlanPayload): Promise<SubscriptionPlanDto> {
    return subscriptionsApi.updateSubscriptionPlan(id, payload);
  },

  async deleteSubscriptionPlan(id: string): Promise<{ success: boolean }> {
    return subscriptionsApi.deleteSubscriptionPlan(id);
  },

  // -------------------------------------------------------------
  // SUBSCRIPTION CLOSE REASONS
  // -------------------------------------------------------------
  async getSubscriptionCloseReasons(): Promise<SubscriptionCloseReasonDto[]> {
    return subscriptionsApi.getSubscriptionCloseReasons();
  },

  async createSubscriptionCloseReason(payload: CreateSubscriptionCloseReasonPayload): Promise<SubscriptionCloseReasonDto> {
    return subscriptionsApi.createSubscriptionCloseReason(payload);
  },

  async updateSubscriptionCloseReason(id: string, payload: UpdateSubscriptionCloseReasonPayload): Promise<SubscriptionCloseReasonDto> {
    return subscriptionsApi.updateSubscriptionCloseReason(id, payload);
  },

  async deleteSubscriptionCloseReason(id: string): Promise<{ success: boolean }> {
    return subscriptionsApi.deleteSubscriptionCloseReason(id);
  },

  getPdfDownloadUrl(id: string, type: 'quotation' | 'order' = 'order'): string {
    const apiBase = (import.meta.env.VITE_API_BASE_URL as string) || 'http://localhost:4000/api/v1';
    return `${apiBase}/sales/orders/${id}/pdf?type=${type}`;
  },

  // -------------------------------------------------------------
  // GIFT CARDS & EWALLET (delegated to independent Loyalty module)
  // -------------------------------------------------------------
  async getGiftCardPrograms(programType?: SalesGiftCardProgramType): Promise<GiftCardProgramDto[]> {
    return loyaltyApi.getGiftCardPrograms(programType);
  },

  async getGiftCardProgram(id: string): Promise<GiftCardProgramDto> {
    return loyaltyApi.getGiftCardProgram(id);
  },

  async createGiftCardProgram(payload: CreateGiftCardProgramInput): Promise<GiftCardProgramDto> {
    return loyaltyApi.createGiftCardProgram(payload);
  },

  async updateGiftCardProgram(id: string, payload: UpdateGiftCardProgramInput): Promise<GiftCardProgramDto> {
    return loyaltyApi.updateGiftCardProgram(id, payload);
  },

  async deleteGiftCardProgram(id: string): Promise<{ deleted: boolean; id: string }> {
    return loyaltyApi.deleteGiftCardProgram(id);
  },

  async generateGiftCards(programId: string, payload: GenerateLoyaltyCardsInput): Promise<LoyaltyCardDto[]> {
    return loyaltyApi.generateGiftCards(programId, payload);
  },

  async getLoyaltyCard(cardId: string): Promise<LoyaltyCardDto> {
    return loyaltyApi.getLoyaltyCard(cardId);
  },

  async adjustLoyaltyCard(cardId: string, payload: AdjustLoyaltyCardInput): Promise<LoyaltyCardDto> {
    return loyaltyApi.adjustLoyaltyCard(cardId, payload);
  },

  async deleteLoyaltyCard(cardId: string): Promise<{ deleted: boolean; id: string }> {
    return loyaltyApi.deleteLoyaltyCard(cardId);
  },

  // -------------------------------------------------------------
  // COMMISSIONS (Odoo 19 sale_commission)
  // -------------------------------------------------------------
  async getCommissionPlans(): Promise<CommissionPlanDto[]> {
    return apiClient.get<CommissionPlanDto[]>('/sales/commissions/plans');
  },

  async getCommissionPlan(id: string): Promise<CommissionPlanDto> {
    return apiClient.get<CommissionPlanDto>(`/sales/commissions/plans/${id}`);
  },

  async createCommissionPlan(payload: CreateCommissionPlanInput): Promise<CommissionPlanDto> {
    return apiClient.post<CommissionPlanDto>('/sales/commissions/plans', payload);
  },

  async updateCommissionPlan(id: string, payload: UpdateCommissionPlanInput): Promise<CommissionPlanDto> {
    return apiClient.put<CommissionPlanDto>(`/sales/commissions/plans/${id}`, payload);
  },

  async approveCommissionPlan(id: string): Promise<CommissionPlanDto> {
    return apiClient.post<CommissionPlanDto>(`/sales/commissions/plans/${id}/approve`);
  },

  async markCommissionPlanDone(id: string): Promise<CommissionPlanDto> {
    return apiClient.post<CommissionPlanDto>(`/sales/commissions/plans/${id}/done`);
  },

  async cancelCommissionPlan(id: string): Promise<CommissionPlanDto> {
    return apiClient.post<CommissionPlanDto>(`/sales/commissions/plans/${id}/cancel`);
  },

  async resetCommissionPlanDraft(id: string): Promise<CommissionPlanDto> {
    return apiClient.post<CommissionPlanDto>(`/sales/commissions/plans/${id}/draft`);
  },

  async regenerateCommissionTargets(id: string): Promise<CommissionPlanDto> {
    return apiClient.post<CommissionPlanDto>(`/sales/commissions/plans/${id}/generate-targets`);
  },

  async deleteCommissionPlan(id: string): Promise<{ deleted: boolean; id: string }> {
    return apiClient.delete(`/sales/commissions/plans/${id}`);
  },

  async getCommissionAdjustments(planId?: string): Promise<CommissionAdjustmentDto[]> {
    const qs = planId ? `?planId=${planId}` : '';
    return apiClient.get<CommissionAdjustmentDto[]>(`/sales/commissions/adjustments${qs}`);
  },

  async createCommissionAdjustment(payload: CreateCommissionAdjustmentInput): Promise<CommissionAdjustmentDto> {
    return apiClient.post<CommissionAdjustmentDto>('/sales/commissions/adjustments', payload);
  },

  async updateCommissionAdjustment(id: string, payload: UpdateCommissionAdjustmentInput): Promise<CommissionAdjustmentDto> {
    return apiClient.put<CommissionAdjustmentDto>(`/sales/commissions/adjustments/${id}`, payload);
  },

  async deleteCommissionAdjustment(id: string): Promise<{ deleted: boolean; id: string }> {
    return apiClient.delete(`/sales/commissions/adjustments/${id}`);
  },

  async getCommissionAchievements(params?: { my?: boolean; planId?: string }): Promise<CommissionAchievementRowDto[]> {
    const query = new URLSearchParams();
    if (params?.my) query.append('my', '1');
    if (params?.planId) query.append('planId', params.planId);
    const qs = query.toString();
    return apiClient.get<CommissionAchievementRowDto[]>(`/sales/commissions/achievements${qs ? `?${qs}` : ''}`);
  },

  async getCommissionReport(params?: { my?: boolean; planId?: string }): Promise<CommissionReportRowDto[]> {
    const query = new URLSearchParams();
    if (params?.my) query.append('my', '1');
    if (params?.planId) query.append('planId', params.planId);
    const qs = query.toString();
    return apiClient.get<CommissionReportRowDto[]>(`/sales/commissions/report${qs ? `?${qs}` : ''}`);
  },

  async getProductStats(id: string, scope: 'product' | 'template' = 'product'): Promise<{ soldQuantity: number; orderCount: number }> {
    return apiClient.get<{ soldQuantity: number; orderCount: number }>(`/sales/products/${id}/stats?scope=${scope}`);
  },
};
