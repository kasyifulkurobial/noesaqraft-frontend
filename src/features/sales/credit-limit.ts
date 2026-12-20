/** The API refuses with a message that starts like this when the credit limit of the customer is exceeded */
export const CREDIT_LIMIT_PREFIX = 'Credit limit exceeded';

export const isCreditLimitRefusal = (message: unknown): message is string => typeof message === 'string' && message.startsWith(CREDIT_LIMIT_PREFIX);

/**
 * The text of the credit-limit dialog. The refusal ends with advice for those who cannot override, so the dialog cuts it off and
 * says its own. `action` is what the override does ("Confirm anyway", "Save anyway").
 */
export function creditLimitDialogMessage(refusal: string, canOverride: boolean, action: string): string {
  const reason = refusal.split(' Ask someone')[0]?.replace(/^Credit limit exceeded:\s*/, '') ?? '';
  return canOverride
    ? `${reason} ${action}? The override is recorded in the audit log.`
    : `${reason} Ask someone with the permission to override the credit limit, or settle part of the receivable first.`;
}
