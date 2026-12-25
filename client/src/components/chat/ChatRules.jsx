import { useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useAuth } from "../../context/AuthContext";
import AppModal from "../AppModal";
import { qk } from "../../lib/queryKeys";
import api from "../../services/api";

export function useChatRules() {
  const { user } = useAuth();
  return useQuery({
    queryKey: qk.chatRules(String(user?._id || user?.id || "")),
    queryFn: async () => (await api.get("/conversations/rules")).data?.rules || null,
    staleTime: 5 * 60_000,
  });
}

/** Shows the chat rules, and asks for agreement until the person has accepted them. */
export function ChatRulesModal({ open, onClose }) {
  const queryClient = useQueryClient();
  const query = useChatRules();
  const rules = query.data;
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");

  const close = () => {
    setError("");
    onClose();
  };

  const accept = async () => {
    setSaving(true);
    setError("");
    try {
      await api.post("/conversations/rules", { version: rules.version });
      await queryClient.invalidateQueries({ queryKey: qk.chatRules() });
      close();
    } catch (err) {
      setError(err.response?.data?.message || "Your answer could not be saved. Try again.");
      if (err.response?.data?.code === "CHAT_RULES_CHANGED") query.refetch();
    } finally {
      setSaving(false);
    }
  };

  const footer = rules && !rules.accepted ? (
    <>
      <button type="button" className="btn-secondary" onClick={close} disabled={saving}>
        Not now
      </button>
      <button type="button" className="btn-primary" onClick={accept} disabled={saving}>
        {saving ? "Saving…" : "I agree"}
      </button>
    </>
  ) : null;

  return (
    <AppModal open={open} onClose={close} locked={saving} title="Chat rules" footer={footer}>
      {query.isLoading ? <p className="msg-muted">Loading…</p> : null}
      {query.isError && !rules ? (
        <>
          <p className="msg-banner" role="alert">
            {query.error?.response?.data?.message || "The chat rules could not be loaded."}
          </p>
          <button type="button" className="btn-secondary" onClick={() => query.refetch()}>Try again</button>
        </>
      ) : null}
      {rules ? (
        <div className="msg-rules">
          <p>{rules.intro}</p>
          <ul>
            {rules.forbidden.map((rule) => <li key={rule}>{rule}</li>)}
          </ul>
          <p>{rules.outcome}</p>
          <p>{rules.help}</p>
          {rules.accepted ? <p className="msg-muted">You have accepted these rules.</p> : null}
        </div>
      ) : null}
      {error ? <p className="msg-banner" role="alert">{error}</p> : null}
    </AppModal>
  );
}
