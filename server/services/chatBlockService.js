import { CONVERSATION_TYPES } from "../models/Conversation.js";
import { HttpError } from "../utils/httpError.js";

/** Same wording for both sides, so it does not state who blocked whom. */
function blockedError() {
  return new HttpError(403, "You can't message this person right now.", { code: "CHAT_BLOCKED" });
}

export async function blockStateBetween(models, userId, otherUserId) {
  const rows = await models.ChatBlock.find({
    $or: [
      { blockerUserId: userId, blockedUserId: otherUserId },
      { blockerUserId: otherUserId, blockedUserId: userId },
    ],
  }).select("blockerUserId").lean();
  return {
    blocked: rows.length > 0,
    blockedByMe: rows.some((row) => String(row.blockerUserId) === String(userId)),
  };
}

export async function assertNotBlocked(models, userId, otherUserId) {
  const { blocked } = await blockStateBetween(models, userId, otherUserId);
  if (blocked) throw blockedError();
}

/** Blocks apply to one-to-one chats only. Group messages are not affected. */
export async function assertConversationNotBlocked(models, conversationId, userId) {
  const conversation = await models.Conversation.findById(conversationId).select("type directKey").lean();
  if (!conversation || conversation.type !== CONVERSATION_TYPES.DIRECT) return;
  const otherUserId = String(conversation.directKey || "").split(":").find((id) => id && id !== String(userId));
  if (otherUserId) await assertNotBlocked(models, userId, otherUserId);
}
