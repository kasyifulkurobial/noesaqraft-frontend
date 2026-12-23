import { apiClient } from '@/lib/api-client';
import type {
  CreateProductComboInput,
  CreateProductTagInput,
  ProductComboDto,
  ProductTagDto,
  UpdateProductComboInput,
  UpdateProductTagInput,
} from '@nusa-erp/core-manifest';

export const productExtrasApi = {
  getProductTags: () => apiClient.get<ProductTagDto[]>('/product-tags'),
  getProductTagById: (id: string) => apiClient.get<ProductTagDto>(`/product-tags/${id}`),
  createProductTag: (payload: CreateProductTagInput) => apiClient.post<ProductTagDto>('/product-tags', payload),
  updateProductTag: (id: string, payload: UpdateProductTagInput) => apiClient.put<ProductTagDto>(`/product-tags/${id}`, payload),
  deleteProductTag: (id: string) => apiClient.delete<{ success: boolean; id: string }>(`/product-tags/${id}`),

  getComboChoices: () => apiClient.get<ProductComboDto[]>('/product-combos'),
  getComboChoiceById: (id: string) => apiClient.get<ProductComboDto>(`/product-combos/${id}`),
  createComboChoice: (payload: CreateProductComboInput) => apiClient.post<ProductComboDto>('/product-combos', payload),
  updateComboChoice: (id: string, payload: UpdateProductComboInput) => apiClient.put<ProductComboDto>(`/product-combos/${id}`, payload),
  deleteComboChoice: (id: string) => apiClient.delete<{ success: boolean; id: string }>(`/product-combos/${id}`),
};
