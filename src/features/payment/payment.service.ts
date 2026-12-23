import { apiClient } from '@/lib/api-client';
import type {
  PaymentProviderDto,
  CreatePaymentProviderInput,
  UpdatePaymentProviderInput,
  PaymentMethodDto,
  CreatePaymentMethodInput,
  UpdatePaymentMethodInput,
} from '@nusa-erp/core-manifest';

/**
 * Independent Payment domain API service (mirrors Odoo's `payment` module).
 * Routes directly to `/payment-providers` and `/payment-methods` without depending on Sales.
 */
export const paymentApi = {
  async getPaymentProviders(): Promise<PaymentProviderDto[]> {
    return apiClient.get<PaymentProviderDto[]>('/payment-providers');
  },

  async getPaymentProviderById(id: string): Promise<PaymentProviderDto> {
    return apiClient.get<PaymentProviderDto>(`/payment-providers/${id}`);
  },

  async createPaymentProvider(payload: CreatePaymentProviderInput): Promise<PaymentProviderDto> {
    return apiClient.post<PaymentProviderDto>('/payment-providers', payload);
  },

  async updatePaymentProvider(id: string, payload: UpdatePaymentProviderInput): Promise<PaymentProviderDto> {
    return apiClient.put<PaymentProviderDto>(`/payment-providers/${id}`, payload);
  },

  async deletePaymentProvider(id: string): Promise<{ deleted: true; id: string }> {
    return apiClient.delete<{ deleted: true; id: string }>(`/payment-providers/${id}`);
  },

  async getPaymentMethods(): Promise<PaymentMethodDto[]> {
    return apiClient.get<PaymentMethodDto[]>('/payment-methods');
  },

  async getPaymentMethodById(id: string): Promise<PaymentMethodDto> {
    return apiClient.get<PaymentMethodDto>(`/payment-methods/${id}`);
  },

  async createPaymentMethod(payload: CreatePaymentMethodInput): Promise<PaymentMethodDto> {
    return apiClient.post<PaymentMethodDto>('/payment-methods', payload);
  },

  async updatePaymentMethod(id: string, payload: UpdatePaymentMethodInput): Promise<PaymentMethodDto> {
    return apiClient.put<PaymentMethodDto>(`/payment-methods/${id}`, payload);
  },

  async deletePaymentMethod(id: string): Promise<{ deleted: true; id: string }> {
    return apiClient.delete<{ deleted: true; id: string }>(`/payment-methods/${id}`);
  },
};
