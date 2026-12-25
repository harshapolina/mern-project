import { hasAcceptedChatRules } from "../services/chatRulesService.js";
import { HttpError } from "../utils/httpError.js";

/** Guards every chat route that creates or changes content. Reading, reporting and blocking stay open. */
export function requireChatRules(req, _res, next) {
  if (hasAcceptedChatRules(req.auth.user)) return next();
  return next(new HttpError(403, "Accept the chat rules before you post.", { code: "CHAT_RULES_REQUIRED" }));
}
