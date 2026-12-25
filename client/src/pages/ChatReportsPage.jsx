import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { useQueryClient } from "@tanstack/react-query";
import { chatReportReasonLabel } from "@shared/chatReports.js";
import AppHeader from "../components/AppHeader";
import AppModal from "../components/AppModal";
import MessageAttachments from "../components/chat/MessageAttachments";
import SegmentedTabs from "../components/SegmentedTabs";
import { CHAT_REPORT_PAGE_SIZE, useChatReportsQuery } from "../hooks/useChatQueries";
import { qk } from "../lib/queryKeys";
import api from "../services/api";
import "./Messages.css";
import "./ChatReportsPage.css";

const NOTE_MAX = 1000;
const EMPTY_TEXT = {
  OPEN: "No reports are waiting for review.",
  RESOLVED: "No resolved reports yet.",
  DISMISSED: "No dismissed reports yet.",
};

function dateTime(value) {
  return value ? new Date(value).toLocaleString([], { dateStyle: "medium", timeStyle: "short" }) : "";
}

function personLine(person) {
  return [person.jobTitle, person.department].filter(Boolean).join(" · ");
}

function whereText(conversation) {
  if (!conversation) return "";
  return conversation.type === "GROUP" ? `in group ${conversation.name}` : "in a direct chat";
}

export default function ChatReportsPage() {
  const queryClient = useQueryClient();
  const [status, setStatus] = useState("OPEN");
  const [offset, setOffset] = useState(0);
  const [review, setReview] = useState(null);
  const query = useChatReportsQuery({ status, offset });
  const reports = query.data?.reports || [];
  const total = query.data?.total || 0;

  // Closing the last report on a page would otherwise leave an empty page behind.
  useEffect(() => {
    if (query.isSuccess && offset > 0 && reports.length === 0) {
      setOffset(Math.max(0, offset - CHAT_REPORT_PAGE_SIZE));
    }
  }, [query.isSuccess, offset, reports.length]);

  function changeStatus(next) {
    setStatus(next);
    setOffset(0);
  }

  return (
    <main className="container-wide msg-page">
      <AppHeader title="Chat reports" subtitle="Messages and people your colleagues have reported.">
        <Link className="btn-secondary" to="/admin/messages">Back to messages</Link>
      </AppHeader>
      <SegmentedTabs
        ariaLabel="Report status"
        value={status}
        onChange={changeStatus}
        tabs={[
          { value: "OPEN", label: "Open", badge: query.data?.openCount || null },
          { value: "RESOLVED", label: "Resolved" },
          { value: "DISMISSED", label: "Dismissed" },
        ]}
      />
      {query.isLoading ? <p className="msg-muted">Loading reports…</p> : null}
      {query.isError ? (
        <div className="msg-banner" role="alert">
          {query.error?.response?.data?.message || "Reports could not be loaded."}{" "}
          <button type="button" className="btn-secondary btn-sm" onClick={() => query.refetch()}>Try again</button>
        </div>
      ) : null}
      {query.isSuccess && reports.length === 0 ? <div className="msg-empty"><p>{EMPTY_TEXT[status]}</p></div> : null}
      <ul className="chat-reports">
        {reports.map((report) => (
          <li key={report.id}>
            <ReportCard report={report} onReview={() => setReview(report)} />
          </li>
        ))}
      </ul>
      {total > CHAT_REPORT_PAGE_SIZE ? (
        <nav className="chat-report-pages" aria-label="Report pages">
          <button type="button" className="btn-secondary btn-sm" disabled={offset === 0} onClick={() => setOffset(offset - CHAT_REPORT_PAGE_SIZE)}>Newer</button>
          <span>{offset + 1}–{Math.min(offset + CHAT_REPORT_PAGE_SIZE, total)} of {total}</span>
          <button type="button" className="btn-secondary btn-sm" disabled={offset + CHAT_REPORT_PAGE_SIZE >= total} onClick={() => setOffset(offset + CHAT_REPORT_PAGE_SIZE)}>Older</button>
        </nav>
      ) : null}
      <ReviewDialog
        report={review}
        onClose={() => setReview(null)}
        onDone={() => queryClient.invalidateQueries({ queryKey: qk.chatReports() })}
      />
    </main>
  );
}

function ReportCard({ report, onReview }) {
  const { message, reported, reporter } = report;
  return (
    <article className="chat-report">
      <header>
        <div>
          <h2>{chatReportReasonLabel(report.reason)}</h2>
          <p>
            {report.kind === "MESSAGE" ? "Message from" : "Report about"} <strong>{reported.displayName}</strong>
            {personLine(reported) ? ` (${personLine(reported)})` : ""} {whereText(report.conversation)}
          </p>
        </div>
        {report.status === "OPEN" ? (
          <button type="button" className="btn-primary" onClick={onReview}>Review</button>
        ) : null}
      </header>
      {message ? (
        <blockquote>
          {message.body ? <p>{message.body}</p> : null}
          <MessageAttachments basePath={`/conversations/reports/${report.id}`} files={message.attachments} />
          <footer>
            Sent {dateTime(message.sentAt)}
            {message.available ? "" : " · No longer shown in the chat"}
          </footer>
        </blockquote>
      ) : null}
      {report.details ? <p className="chat-report-details">“{report.details}”</p> : null}
      <p className="msg-muted">Reported by {reporter.displayName} on {dateTime(report.createdAt)}</p>
      {report.reviewedAt ? (
        <p className="msg-muted">
          {report.status === "RESOLVED" ? "Resolved" : "Dismissed"} by {report.reviewedBy?.displayName} on {dateTime(report.reviewedAt)}
          {report.messageRemoved ? " · Message removed" : ""}
          {report.reviewNote ? ` · Note: ${report.reviewNote}` : ""}
        </p>
      ) : null}
    </article>
  );
}

function ReviewDialog({ report, onClose, onDone }) {
  const [note, setNote] = useState("");
  const [removeMessage, setRemoveMessage] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    setNote("");
    setRemoveMessage(false);
    setSaving(false);
    setError("");
  }, [report]);

  async function close(status) {
    setSaving(true);
    setError("");
    try {
      await api.patch(`/conversations/reports/${report.id}`, {
        status,
        note: note.trim(),
        removeMessage: status === "RESOLVED" && removeMessage,
      });
      onDone();
      onClose();
    } catch (err) {
      setError(err.response?.data?.message || "The report could not be updated.");
      setSaving(false);
      if (err.response?.status === 409) onDone();
    }
  }

  return (
    <AppModal
      open={Boolean(report)}
      onClose={onClose}
      locked={saving}
      title="Review report"
      subtitle={report ? `${chatReportReasonLabel(report.reason)} · ${report.reported.displayName}` : ""}
      footer={(
        <>
          <button type="button" className="btn-secondary" disabled={saving || removeMessage} onClick={() => close("DISMISSED")}>Dismiss</button>
          <button type="button" className="btn-primary" disabled={saving} onClick={() => close("RESOLVED")}>
            {removeMessage ? "Remove message and resolve" : "Resolve"}
          </button>
        </>
      )}
    >
      {error ? <p className="msg-banner" role="alert">{error}</p> : null}
      <p className="chat-report-help">
        Resolve when you have acted on the report. Dismiss when nothing is wrong. A closed report cannot be reopened.
      </p>
      {report?.message?.available ? (
        <label className="chat-report-check">
          <input type="checkbox" checked={removeMessage} onChange={(event) => setRemoveMessage(event.target.checked)} />
          Remove this message for everyone in the chat
        </label>
      ) : null}
      <label className="msg-field">
        Note for HR (optional)
        <textarea value={note} rows={3} maxLength={NOTE_MAX} onChange={(event) => setNote(event.target.value)} />
      </label>
    </AppModal>
  );
}
