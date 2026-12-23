import { apiClient } from '@/lib/api-client';
import type {
  DeliveryCarrierDto,
  CreateDeliveryCarrierInput,
  UpdateDeliveryCarrierInput,
} from '@nusa-erp/core-manifest';

/**
 * Independent Delivery domain API service (mirrors Odoo's `delivery` module).
 * Routes directly to `/delivery-methods` without depending on Sales.
 */
export const deliveryApi = {
  async getDeliveryMethods(): Promise<DeliveryCarrierDto[]> {
    return apiClient.get<DeliveryCarrierDto[]>('/delivery-methods');
  },

  async getDeliveryMethodById(id: string): Promise<DeliveryCarrierDto> {
    return apiClient.get<DeliveryCarrierDto>(`/delivery-methods/${id}`);
  },

  async createDeliveryMethod(payload: CreateDeliveryCarrierInput): Promise<DeliveryCarrierDto> {
    return apiClient.post<DeliveryCarrierDto>('/delivery-methods', payload);
  },

  async updateDeliveryMethod(id: string, payload: UpdateDeliveryCarrierInput): Promise<DeliveryCarrierDto> {
    return apiClient.put<DeliveryCarrierDto>(`/delivery-methods/${id}`, payload);
  },

  async deleteDeliveryMethod(id: string): Promise<{ success: boolean; id: string }> {
    return apiClient.delete<{ success: boolean; id: string }>(`/delivery-methods/${id}`);
  },
};
