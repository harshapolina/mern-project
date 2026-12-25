import { CHAT_RULES, CHAT_RULES_VERSION } from "../constants/chatRules.js";
import { HttpError } from "../utils/httpError.js";

export function hasAcceptedChatRules(user) {
  return user?.chatRules?.version === CHAT_RULES_VERSION;
}

export function getChatRules(req) {
  return { version: CHAT_RULES_VERSION, ...CHAT_RULES, accepted: hasAcceptedChatRules(req.auth.user) };
}

export async function acceptChatRules(req) {
  const { user, models } = req.auth;
  if (req.body?.version !== CHAT_RULES_VERSION) {
    throw new HttpError(409, "The chat rules have changed. Read the new rules, then accept them.", {
      code: "CHAT_RULES_CHANGED",
    });
  }
  // The filter keeps the first acceptance date when someone accepts twice.
  await models.User.updateOne(
    { _id: user._id, "chatRules.version": { $ne: CHAT_RULES_VERSION } },
    { $set: { chatRules: { version: CHAT_RULES_VERSION, acceptedAt: new Date() } } }
  );
  return { accepted: true };
}
