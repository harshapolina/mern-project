/**
 * Rules everyone accepts before posting in chat. Both apps show this text as served.
 * Raise the version when the meaning changes: everyone is then asked to accept again.
 */
export const CHAT_RULES_VERSION = 1;

export const CHAT_RULES = Object.freeze({
  intro: "Chat is for work. To post, you agree not to share:",
  forbidden: Object.freeze([
    "Harassment, bullying, threats, or anything that encourages violence or self-harm",
    "Hate or discrimination against a person or group",
    "Sexual content of any kind, including any that involves children",
    "Spam, scams or anything illegal",
    "Private information about others, or files you have no right to share",
  ]),
  outcome:
    "HR reviews reported messages and can remove them. Breaking these rules can lead to action by your company.",
  help: "To report a message or block someone, use the chat menus in the mobile app.",
});
