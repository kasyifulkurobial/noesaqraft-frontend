import { apiClient } from '@/lib/api-client';
import type {
  SubscriptionPlanDto,
  SubscriptionCloseReasonDto,
  SubscriptionListItemDto,
  SubscriptionSummaryKpiDto,
  ProcessRecurringInvoicesResultDto,
  CreateSubscriptionPlanPayload,
  UpdateSubscriptionPlanPayload,
  CreateSubscriptionCloseReasonPayload,
  UpdateSubscriptionCloseReasonPayload,
} from '@nusa-erp/core-manifest';

/**
 * Independent Subscriptions domain API service (mirrors Odoo's `sale_subscription` module).
 * Routes directly to `/subscriptions` without depending on Sales controllers.
 */
export const subscriptionsApi = {
  async getSubscriptions(params?: {
    search?: string;
    status?: string;
    subscriptionState?: string;
    planId?: string;
    customerId?: string;
    page?: number;
    limit?: number;
  }): Promise<{ data: SubscriptionListItemDto[]; meta: { total: number; page: number; limit: number; totalPages: number } }> {
    const query = new URLSearchParams();
    if (params) {
      if (params.search) query.append('search', params.search.slice(0, 100));
      if (params.status) query.append('status', params.status);
      if (params.subscriptionState) query.append('subscriptionState', params.subscriptionState);
      if (params.planId) query.append('planId', params.planId);
      if (params.customerId) query.append('customerId', params.customerId);
      if (params.page) query.append('page', String(params.page));
      if (params.limit) query.append('limit', String(params.limit));
    }
    const qs = query.toString();
    return apiClient.get(`/subscriptions${qs ? `?${qs}` : ''}`);
  },

  async getSubscriptionKpis(): Promise<SubscriptionSummaryKpiDto> {
    return apiClient.get<SubscriptionSummaryKpiDto>('/subscriptions/kpis');
  },

  async pauseSubscription(id: string): Promise<any> {
    return apiClient.post(`/subscriptions/${id}/pause`);
  },

  async resumeSubscription(id: string): Promise<any> {
    return apiClient.post(`/subscriptions/${id}/resume`);
  },

  async closeSubscription(id: string, payload: { closeReasonId: string; closeReasonDetail?: string }): Promise<any> {
    return apiClient.post(`/subscriptions/${id}/close`, payload);
  },

  async renewSubscription(id: string): Promise<any> {
    return apiClient.post(`/subscriptions/${id}/renew`);
  },

  async generateSubscriptionInvoice(id: string): Promise<{ invoice: any; created: boolean; nextInvoiceDate: string }> {
    return apiClient.post(`/subscriptions/${id}/generate-invoice`);
  },

  async updateSubscriptionSettings(id: string, payload: { planId?: string; nextInvoiceDate?: string; subscriptionEndDate?: string | null }): Promise<any> {
    return apiClient.patch(`/subscriptions/${id}/settings`, payload);
  },

  async processDueRecurringInvoices(): Promise<ProcessRecurringInvoicesResultDto> {
    return apiClient.post<ProcessRecurringInvoicesResultDto>('/subscriptions/process-recurring');
  },

  async getSubscriptionPlans(): Promise<SubscriptionPlanDto[]> {
    return apiClient.get<SubscriptionPlanDto[]>('/subscriptions/plans');
  },

  async createSubscriptionPlan(payload: CreateSubscriptionPlanPayload): Promise<SubscriptionPlanDto> {
    return apiClient.post<SubscriptionPlanDto>('/subscriptions/plans', payload);
  },

  async updateSubscriptionPlan(id: string, payload: UpdateSubscriptionPlanPayload): Promise<SubscriptionPlanDto> {
    return apiClient.patch<SubscriptionPlanDto>(`/subscriptions/plans/${id}`, payload);
  },

  async deleteSubscriptionPlan(id: string): Promise<{ success: boolean }> {
    return apiClient.delete(`/subscriptions/plans/${id}`);
  },

  async getSubscriptionCloseReasons(): Promise<SubscriptionCloseReasonDto[]> {
    return apiClient.get<SubscriptionCloseReasonDto[]>('/subscriptions/close-reasons');
  },

  async createSubscriptionCloseReason(payload: CreateSubscriptionCloseReasonPayload): Promise<SubscriptionCloseReasonDto> {
    return apiClient.post<SubscriptionCloseReasonDto>('/subscriptions/close-reasons', payload);
  },

  async updateSubscriptionCloseReason(id: string, payload: UpdateSubscriptionCloseReasonPayload): Promise<SubscriptionCloseReasonDto> {
    return apiClient.patch<SubscriptionCloseReasonDto>(`/subscriptions/close-reasons/${id}`, payload);
  },

  async deleteSubscriptionCloseReason(id: string): Promise<{ success: boolean }> {
    return apiClient.delete(`/subscriptions/close-reasons/${id}`);
  },
};
