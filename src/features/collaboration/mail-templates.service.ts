import { apiClient } from '@/lib/api-client';
import type {
  CreateMailTemplateInput,
  MailTemplateAttachmentDto,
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
  resetMailTemplate: (id: string) => apiClient.post<MailTemplateDto>(`/mail-templates/${id}/reset`, {}),
  getAttachments: (id: string) => apiClient.get<MailTemplateAttachmentDto[]>(`/mail-templates/${id}/attachments`),
  getAttachment: (id: string, attachmentId: string) => apiClient.get<MailTemplateAttachmentDto & { fileData: string }>(`/mail-templates/${id}/attachments/${attachmentId}`),
  addAttachment: (id: string, payload: { fileName: string; fileData: string; fileSize: number }) => apiClient.post<MailTemplateAttachmentDto>(`/mail-templates/${id}/attachments`, payload),
  deleteAttachment: (id: string, attachmentId: string) => apiClient.delete<{ deleted: true; id: string }>(`/mail-templates/${id}/attachments/${attachmentId}`),
};
