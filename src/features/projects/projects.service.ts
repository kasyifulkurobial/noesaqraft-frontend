import { apiClient } from '@/lib/api-client';
import type {
  CompanyUserDto,
  PageResult,
  ProjectDetailDto,
  ProjectPage,
  ProjectPayload,
  ProjectStatus,
  ProjectTaskDto,
  ProjectTaskPayload,
  ProjectTaskPriority,
  ProjectTaskStatus,
  TimeEntryDto,
  TimeEntryPayload,
} from '@nusa-erp/core-manifest';

function qs(params: Record<string, string | number | boolean | undefined | null>): string {
  const q = new URLSearchParams();
  for (const [k, v] of Object.entries(params)) if (v !== undefined && v !== null && v !== '') q.append(k, String(v));
  const s = q.toString();
  return s ? `?${s}` : '';
}

export interface TaskQuery {
  status?: ProjectTaskStatus;
  priority?: ProjectTaskPriority;
  search?: string;
  assignee?: string;
  projectId?: string;
  milestoneId?: string;
}

export interface TimeEntryQuery {
  projectId?: string;
  user?: 'me';
  status?: TimeEntryDto['status'];
  search?: string;
  dateFrom?: string;
  dateTo?: string;
  billable?: 'true' | 'false';
  page?: number;
  limit?: number;
}

export const projectsApi = {
  getProjects: (params: { status?: ProjectStatus; customerId?: string; salesOrderId?: string; search?: string; page?: number; limit?: number } = {}) =>
    apiClient.get<ProjectPage>(`/projects${qs({ ...params })}`),
  getProject: (id: string) => apiClient.get<ProjectDetailDto>(`/projects/${id}`),
  createProject: (payload: ProjectPayload) => apiClient.post<ProjectDetailDto>('/projects', payload),
  updateProject: (id: string, payload: ProjectPayload) => apiClient.put<ProjectDetailDto>(`/projects/${id}`, payload),
  deleteProject: (id: string) => apiClient.delete<{ id: string; deleted: true }>(`/projects/${id}`),
  addMilestone: (id: string, payload: { name: string; dueDate?: string | null }) => apiClient.post<ProjectDetailDto>(`/projects/${id}/milestones`, payload),
  updateMilestone: (milestoneId: string, payload: { name: string; dueDate?: string | null; completed: boolean }) => apiClient.put<ProjectDetailDto>(`/projects/milestones/${milestoneId}`, payload),
  deleteMilestone: (milestoneId: string) => apiClient.delete<ProjectDetailDto>(`/projects/milestones/${milestoneId}`),
  getTasks: (projectId: string, params: TaskQuery = {}) => apiClient.get<ProjectTaskDto[]>(`/projects/${projectId}/tasks${qs({ ...params })}`),
  getAllTasks: (params: TaskQuery = {}) => apiClient.get<ProjectTaskDto[]>(`/projects/tasks${qs({ ...params })}`),
  getMyTasks: (params: Omit<TaskQuery, 'assignee'> = {}) => apiClient.get<ProjectTaskDto[]>(`/projects/tasks${qs({ ...params, assignee: 'me' })}`),
  getTask: (id: string) => apiClient.get<ProjectTaskDto>(`/projects/tasks/${id}`),
  createTask: (projectId: string, payload: ProjectTaskPayload) => apiClient.post<ProjectTaskDto>(`/projects/${projectId}/tasks`, payload),
  updateTask: (id: string, payload: ProjectTaskPayload) => apiClient.put<ProjectTaskDto>(`/projects/tasks/${id}`, payload),
  deleteTask: (id: string) => apiClient.delete<{ id: string; deleted: true }>(`/projects/tasks/${id}`),
  moveTask: (id: string, version: number, status: ProjectTaskStatus, sortOrder: number) => apiClient.post<ProjectTaskDto>(`/projects/tasks/${id}/move`, { version, status, sortOrder }),
  getTimeEntries: (params: TimeEntryQuery = {}) => apiClient.get<PageResult<TimeEntryDto>>(`/projects/time-entries${qs({ ...params })}`),
  logTime: (projectId: string, payload: TimeEntryPayload) => apiClient.post<TimeEntryDto>(`/projects/${projectId}/time-entries`, payload),
  updateTimeEntry: (id: string, payload: Omit<TimeEntryPayload, 'idempotencyKey'> & { version: number }) => apiClient.put<TimeEntryDto>(`/projects/time-entries/${id}`, payload),
  submitTimeEntry: (id: string) => apiClient.post<TimeEntryDto>(`/projects/time-entries/${id}/submit`, {}),
  deleteTimeEntry: (id: string) => apiClient.delete<{ id: string; deleted: true }>(`/projects/time-entries/${id}`),
  setTimeStatus: (id: string, version: number, status: 'APPROVED' | 'REJECTED', reason?: string | null) =>
    apiClient.post<TimeEntryDto>(`/projects/time-entries/${id}/status`, { version, status, ...(reason ? { reason } : {}) }),
  getUsers: () => apiClient.get<CompanyUserDto[]>('/projects/users'),
  forContact: (contactId: string) => apiClient.get<{ count: number }>(`/projects/integrations/contacts/${contactId}`),
  forSalesOrder: (salesOrderId: string) => apiClient.get<{ count: number }>(`/projects/integrations/sales-orders/${salesOrderId}`),
};
