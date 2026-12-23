import { apiClient } from '@/lib/api-client';
import type {
  CreateMailTemplateInput,
  MailTemplateDto,
  UpdateMailTemplateInput,
} from '@nusa-erp/core-manifest';

export const mailTemplatesApi = {
  getMailTemplates: (model = 'sales.order') =>
    apiClient.get<MailTemplateDto[]>(`/mail-templates${model ? `?model=${encodeURIComponent(model)}` : ''}`),
  getMailTemplateById: (id: string) => apiClient.get<MailTemplateDto>(`/mail-templates/${id}`),
  createMailTemplate: (payload: CreateMailTemplateInput) => apiClient.post<MailTemplateDto>('/mail-templates', payload),
  updateMailTemplate: (id: string, payload: UpdateMailTemplateInput) => apiClient.put<MailTemplateDto>(`/mail-templates/${id}`, payload),
  deleteMailTemplate: (id: string) => apiClient.delete<{ deleted: true; id: string }>(`/mail-templates/${id}`),
};
