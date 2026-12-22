import { apiClient } from '@/lib/api-client';
import type {
  AttributeCreateVariant,
  AttributeDisplayType,
  CreateTemplatePayload,
  GenerateVariantsPayload,
  GenerateVariantsResult,
  ProductAttributeDto,
  ProductTemplateDetailDto,
  ProductTemplateListItemDto,
  ProductVariantInfoDto,
  UpdateAttributePayload,
  UpdateAttributeValuePayload,
  UpdateTemplatePayload,
} from '@nusa-erp/core-manifest';

function qs(params: Record<string, string | number | boolean | undefined | null>): string {
  const q = new URLSearchParams();
  for (const [k, v] of Object.entries(params)) if (v !== undefined && v !== null && v !== '') q.append(k, String(v));
  const s = q.toString();
  return s ? `?${s}` : '';
}

/** Product templates and variants (shared Products extension used by Retail and Garment). */
export const variantsApi = {
  getAttributes: () => apiClient.get<ProductAttributeDto[]>('/product-variants/attributes'),
  getAttribute: (id: string) => apiClient.get<ProductAttributeDto>(`/product-variants/attributes/${id}`),
  createAttribute: (payload: {
    name: string;
    displayType?: AttributeDisplayType;
    createVariant?: AttributeCreateVariant;
    sequence?: number;
    isActive?: boolean;
    values: Array<{ name: string; code: string; isCustom?: boolean; htmlColor?: string | null; sequence?: number; priceExtra?: number }>;
  }) => apiClient.post<ProductAttributeDto[]>('/product-variants/attributes', payload),
  updateAttribute: (id: string, payload: UpdateAttributePayload) =>
    apiClient.patch<ProductAttributeDto[]>(`/product-variants/attributes/${id}`, payload),
  deleteAttribute: (id: string) =>
    apiClient.delete<ProductAttributeDto[]>(`/product-variants/attributes/${id}`),
  addValue: (attributeId: string, payload: { name: string; code: string; priceExtra?: number }) =>
    apiClient.post<ProductAttributeDto[]>(`/product-variants/attributes/${attributeId}/values`, payload),
  updateValue: (attributeId: string, valueId: string, payload: UpdateAttributeValuePayload) =>
    apiClient.patch<ProductAttributeDto[]>(`/product-variants/attributes/${attributeId}/values/${valueId}`, payload),
  deleteValue: (attributeId: string, valueId: string) =>
    apiClient.delete<ProductAttributeDto[]>(`/product-variants/attributes/${attributeId}/values/${valueId}`),
  getTemplates: (search?: string) => apiClient.get<ProductTemplateListItemDto[]>(`/product-variants/templates${qs({ search })}`),
  getTemplate: (id: string) => apiClient.get<ProductTemplateDetailDto>(`/product-variants/templates/${id}`),
  createTemplate: (payload: CreateTemplatePayload) => apiClient.post<ProductTemplateDetailDto>('/product-variants/templates', payload),
  updateTemplate: (id: string, payload: UpdateTemplatePayload) =>
    apiClient.patch<ProductTemplateDetailDto>(`/product-variants/templates/${id}`, payload),
  deleteTemplate: (id: string) =>
    apiClient.delete<{ success: boolean; message: string }>(`/product-variants/templates/${id}`),
  generateVariants: (id: string, payload: GenerateVariantsPayload) =>
    apiClient.post<GenerateVariantsResult>(`/product-variants/templates/${id}/variants`, payload),
  attachTemplateAttribute: (id: string, attributeId: string, valueIds?: string[]) =>
    apiClient.post<ProductTemplateDetailDto>(`/product-variants/templates/${id}/attributes`, { attributeId, valueIds }),
  updateTemplateAttributeValues: (id: string, attributeId: string, valueIds: string[]) =>
    apiClient.patch<ProductTemplateDetailDto>(`/product-variants/templates/${id}/attributes/${attributeId}`, { valueIds }),
  detachTemplateAttribute: (id: string, attributeId: string) =>
    apiClient.delete<ProductTemplateDetailDto>(`/product-variants/templates/${id}/attributes/${attributeId}`),
  promoteFromProduct: (productId: string, attributeId: string, variantSelection: 'CONFIGURATOR' | 'GRID' = 'CONFIGURATOR', valueIds?: string[]) =>
    apiClient.post<ProductTemplateDetailDto>(`/product-variants/from-product/${productId}`, { attributeId, variantSelection, valueIds }),
  getVariantInfo: (productId: string) => apiClient.get<ProductVariantInfoDto>(`/product-variants/products/${productId}`),
};
