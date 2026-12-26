/**
 * Universal Collaboration: Activities & Chatter
 * Shared TypeScript contracts for universal activities, scheduling, chatter timeline,
 * log notes, tracking changes, and document attachments.
 */

export type ActivityTypeCategory = 'NONE' | 'UPLOAD_DOCUMENT' | 'PHONECALL' | 'MEETING';
export type ActivityTypeDecoration = 'WARNING' | 'DANGER' | null;
export type ActivityDelayUnit = 'DAYS' | 'WEEKS' | 'MONTHS';
export type ActivityDelayFrom = 'CURRENT_DATE' | 'PREVIOUS_ACTIVITY';
export type ActivityChainingType = 'SUGGEST' | 'TRIGGER';

export interface ActivityTypeDto {
  id: string;
  companyId: string;
  name: string;
  category: ActivityTypeCategory;
  defaultUserId: string | null;
  defaultUserName?: string | null;
  icon: string;
  decorationType: ActivityTypeDecoration;
  sequence: number;
  defaultSummary: string | null;
  defaultNote: string | null;
  defaultDelayDays: number;
  delayUnit: ActivityDelayUnit;
  delayFrom: ActivityDelayFrom;
  resModel: string | null;
  chainingType: ActivityChainingType;
  suggestedNextTypeIds: string[];
  nextActivityTypeId: string | null;
  nextActivityTypeName?: string | null;
  isActive: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface CreateActivityTypeDto {
  name: string;
  category?: ActivityTypeCategory;
  defaultUserId?: string | null;
  icon?: string;
  decorationType?: ActivityTypeDecoration;
  sequence?: number;
  defaultSummary?: string | null;
  defaultNote?: string | null;
  defaultDelayDays?: number;
  delayUnit?: ActivityDelayUnit;
  delayFrom?: ActivityDelayFrom;
  resModel?: string | null;
  chainingType?: ActivityChainingType;
  suggestedNextTypeIds?: string[];
  nextActivityTypeId?: string | null;
  isActive?: boolean;
}

export interface UpdateActivityTypeDto extends Partial<CreateActivityTypeDto> {}

export type ActivityStatus = 'PLANNED' | 'DONE' | 'CANCELLED';
export type ActivityUrgency = 'OVERDUE' | 'TODAY' | 'PLANNED' | 'DONE';

export interface RecordActivityDto {
  id: string;
  companyId: string;
  documentType: string; // 'CRM_RECORD', 'SALES_ORDER', 'INVOICE', 'PURCHASE_ORDER', 'CONTACT', etc.
  documentId: string;
  documentNumber: string | null;
  activityTypeId: string;
  activityTypeName: string;
  activityTypeIcon: string;
  summary: string;
  note: string | null;
  dueDate: string; // YYYY-MM-DD
  assignedToId: string;
  assignedToName: string;
  createdById: string;
  createdByName: string;
  status: ActivityStatus;
  urgency: ActivityUrgency;
  doneAt: string | null;
  feedback: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface CreateRecordActivityDto {
  documentType: string;
  documentId: string;
  documentNumber?: string | null;
  activityTypeId: string;
  summary: string;
  note?: string | null;
  dueDate: string; // YYYY-MM-DD
  assignedToId?: string;
}

export interface UpdateRecordActivityDto extends Partial<CreateRecordActivityDto> {}

export interface MarkActivityDoneDto {
  feedback?: string | null;
}

export interface ActivityCountsSummary {
  overdue: number;
  today: number;
  future: number;
  total: number;
}

export interface ActivitySummaryDto {
  totalPending: number;
  overdue: number;
  today: number;
  future: number;
  byDocumentType: Record<string, ActivityCountsSummary>;
}

export type ChatterMessageType = 'NOTE' | 'MESSAGE' | 'TRACKING';

export interface TrackingChangeItem {
  field: string;
  label?: string;
  oldValue: any;
  newValue: any;
}

/** Largest file or picture that can be uploaded; the server stores it compressed */
export const UPLOAD_MAX_BYTES = 5 * 1024 * 1024;

export interface ChatterAttachmentDto {
  id: string;
  companyId: string;
  documentType: string;
  documentId: string;
  messageId?: string | null;
  fileName: string;
  fileSize: number;
  mimeType: string;
  fileData?: string;
  uploadedById: string;
  uploadedByName: string;
  createdAt: string;
}

export interface CreateChatterAttachmentDto {
  documentType: string;
  documentId: string;
  messageId?: string | null;
  fileName: string;
  fileSize: number;
  mimeType: string;
  fileData: string; // Base64 data URL
}

export interface ChatterMessageDto {
  id: string;
  companyId: string;
  documentType: string;
  documentId: string;
  messageType: ChatterMessageType;
  body: string;
  trackingData?: TrackingChangeItem[] | null;
  authorId: string | null;
  authorName: string;
  authorInitials: string;
  attachments?: ChatterAttachmentDto[];
  createdAt: string;
}

export interface CreateChatterMessageDto {
  documentType: string;
  documentId: string;
  messageType?: ChatterMessageType;
  body: string;
  trackingData?: TrackingChangeItem[];
  attachmentIds?: string[];
}

export interface DocumentMailLogSummaryDto {
  id: string;
  subject: string;
  recipientEmail: string;
  recipientName?: string | null;
  sentAt: string;
  hasAttachment: boolean;
  attachmentName?: string | null;
}

export interface DocumentChatterFeedDto {
  documentType: string;
  documentId: string;
  activities: RecordActivityDto[];
  messages: ChatterMessageDto[];
  attachments: ChatterAttachmentDto[];
  mailLogs: DocumentMailLogSummaryDto[];
}
