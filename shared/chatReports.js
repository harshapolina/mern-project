/** Reasons a person can pick when reporting in chat. Keys match server/models/ChatReport.js. */
export const CHAT_REPORT_REASONS = Object.freeze([
  { key: "HARASSMENT", label: "Harassment or bullying" },
  { key: "HATE", label: "Hate or discrimination" },
  { key: "SEXUAL", label: "Sexual content" },
  { key: "THREAT", label: "Threats or violence" },
  { key: "SPAM", label: "Spam or scam" },
  { key: "PRIVACY", label: "Shares private information" },
  { key: "OTHER", label: "Something else" },
]);

export function chatReportReasonLabel(key) {
  return CHAT_REPORT_REASONS.find((reason) => reason.key === key)?.label || "Something else";
}
