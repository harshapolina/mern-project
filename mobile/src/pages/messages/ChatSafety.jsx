import { useEffect, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { CHAT_REPORT_REASONS } from "@shared/chatReports.js";
import ConfirmDialog from "../../components/ConfirmDialog";
import { ErrorState, Skeleton } from "../../components/EmptyState";
import Modal from "../../components/Modal";
import ProfileAvatar from "../../components/ProfileAvatar";
import { useToast } from "../../components/Toast";
import { chatKeys } from "../../hooks/useChatQueries";
import api from "../../services/api";

const DETAILS_MAX = 1000;

/** @param {{ target: { kind: "MESSAGE", messageId: string, name: string } | { kind: "USER", userId: string, name: string } | null }} props */
export function ReportDialog({ target, onClose }) {
  const toast = useToast();
  const [reason, setReason] = useState("");
  const [details, setDetails] = useState("");
  const [error, setError] = useState("");
  const [sending, setSending] = useState(false);

  useEffect(() => {
    setReason("");
    setDetails("");
    setError("");
    setSending(false);
  }, [target]);

  const submit = async () => {
    if (!reason) {
      setError("Choose a reason.");
      return;
    }
    if (reason === "OTHER" && !details.trim()) {
      setError("Tell HR what is wrong.");
      return;
    }
    setSending(true);
    setError("");
    try {
      const { name: _name, ...ids } = target;
      await api.post("/conversations/reports", { ...ids, reason, details: details.trim() });
      toast.push("Report sent to HR.");
      onClose();
    } catch (err) {
      setError(err.response?.data?.message || "The report could not be sent. Try again.");
      setSending(false);
    }
  };

  return (
    <Modal
      open={Boolean(target)}
      onClose={onClose}
      locked={sending}
      title={target?.kind === "MESSAGE" ? "Report message" : `Report ${target?.name || "person"}`}
      footer={
        <>
          <button type="button" className="btn-secondary" onClick={onClose} disabled={sending}>
            Cancel
          </button>
          <button type="button" className="btn-danger" onClick={submit} disabled={sending}>
            {sending ? "Sending…" : "Send report"}
          </button>
        </>
      }
    >
      <p className="caption" style={{ marginTop: 0 }}>
        HR will see your name{target?.kind === "MESSAGE" ? " and a copy of this message" : ""}.{" "}
        {target?.name || "The other person"} is not told.
      </p>
      <fieldset className="msg-reasons">
        <legend>What is wrong?</legend>
        {CHAT_REPORT_REASONS.map((item) => (
          <label key={item.key}>
            <input
              type="radio"
              name="chat-report-reason"
              value={item.key}
              checked={reason === item.key}
              onChange={() => {
                setReason(item.key);
                setError("");
              }}
            />
            {item.label}
          </label>
        ))}
      </fieldset>
      <div className="form-grid">
        <label>
          {reason === "OTHER" ? "Details" : "Details (optional)"}
          <textarea
            value={details}
            maxLength={DETAILS_MAX}
            onChange={(event) => setDetails(event.target.value)}
          />
        </label>
      </div>
      {error ? <p className="field-error" role="alert">{error}</p> : null}
    </Modal>
  );
}

/** @param {{ person: { userId: string, name: string } | null }} props */
export function BlockDialog({ person, onClose, onBlocked }) {
  const toast = useToast();
  const queryClient = useQueryClient();
  const [busy, setBusy] = useState(false);

  const block = async () => {
    setBusy(true);
    try {
      await api.post("/conversations/blocks", { userId: person.userId });
      queryClient.invalidateQueries({ queryKey: chatKeys.blocks() });
      toast.push(`${person.name} is blocked.`);
      onBlocked?.();
      onClose();
    } catch (err) {
      toast.push(err.response?.data?.message || "Could not block this person.");
    } finally {
      setBusy(false);
    }
  };

  return (
    <ConfirmDialog
      open={Boolean(person)}
      title={`Block ${person?.name || "this person"}?`}
      message="You won't be able to message each other one-to-one. You will both still see messages in groups you share. You can unblock at any time."
      confirmLabel="Block"
      danger
      busy={busy}
      onClose={onClose}
      onConfirm={block}
    />
  );
}

export function useUnblock() {
  const toast = useToast();
  const queryClient = useQueryClient();
  return async (person) => {
    try {
      await api.delete(`/conversations/blocks/${person.userId}`);
      await queryClient.invalidateQueries({ queryKey: chatKeys.blocks() });
      toast.push(`${person.name} is unblocked.`);
      return true;
    } catch (err) {
      toast.push(err.response?.data?.message || "Could not unblock this person.");
      return false;
    }
  };
}

export function BlockedPeopleModal({ open, onClose }) {
  const unblock = useUnblock();
  const [busyId, setBusyId] = useState("");
  const query = useQuery({
    queryKey: chatKeys.blocks(),
    enabled: open,
    queryFn: async () => (await api.get("/conversations/blocks")).data?.people || [],
  });
  const people = query.data || [];

  const remove = async (person) => {
    setBusyId(person.userId);
    await unblock({ userId: person.userId, name: person.displayName });
    setBusyId("");
  };

  return (
    <Modal open={open} onClose={onClose} title="Blocked people">
      {query.isLoading ? <Skeleton /> : null}
      {query.isError ? (
        <ErrorState
          message={query.error?.response?.data?.message || "Blocked people could not be loaded."}
          onRetry={() => query.refetch()}
        />
      ) : null}
      {query.isSuccess && people.length === 0 ? (
        <p className="caption">You have not blocked anyone. To block someone, open your chat with them and tap the menu.</p>
      ) : null}
      <ul className="msg-blocked-list">
        {people.map((person) => (
          <li key={person.userId}>
            <ProfileAvatar name={person.displayName} size={40} />
            <span className="msg-row-body">
              <span className="msg-row-name">{person.displayName}</span>
              <span className="caption">{person.jobTitle}</span>
            </span>
            <button
              type="button"
              className="btn-secondary"
              disabled={busyId === person.userId}
              aria-label={`Unblock ${person.displayName}`}
              onClick={() => remove(person)}
            >
              Unblock
            </button>
          </li>
        ))}
      </ul>
    </Modal>
  );
}
