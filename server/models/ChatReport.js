import mongoose from "mongoose";
import { MESSAGE_BODY_MAX } from "./Message.js";

export const CHAT_REPORT_KINDS = Object.freeze({
  MESSAGE: "MESSAGE",
  USER: "USER",
});

export const CHAT_REPORT_REASONS = Object.freeze({
  HARASSMENT: "HARASSMENT",
  HATE: "HATE",
  SEXUAL: "SEXUAL",
  THREAT: "THREAT",
  SPAM: "SPAM",
  PRIVACY: "PRIVACY",
  OTHER: "OTHER",
});

export const CHAT_REPORT_STATUSES = Object.freeze({
  OPEN: "OPEN",
  RESOLVED: "RESOLVED",
  DISMISSED: "DISMISSED",
});

export const CHAT_REPORT_TEXT_MAX = 1000;

export function createChatReportSchema() {
  const schema = new mongoose.Schema(
    {
      kind: {
        type: String,
        enum: Object.values(CHAT_REPORT_KINDS),
        required: true,
      },
      /** What was reported, e.g. "message:<id>". Stops one person opening the same report twice. */
      targetKey: { type: String, required: true },
      reporterUserId: { type: mongoose.Schema.Types.ObjectId, ref: "User", required: true },
      reportedUserId: { type: mongoose.Schema.Types.ObjectId, ref: "User", required: true },
      /** Lets HR Admins with a custom employee scope see only their own people. */
      reportedEmployeeId: { type: mongoose.Schema.Types.ObjectId, ref: "Employee", default: null },
      conversationId: { type: mongoose.Schema.Types.ObjectId, ref: "Conversation", default: null },
      messageId: { type: mongoose.Schema.Types.ObjectId, ref: "Message", default: null },
      reason: {
        type: String,
        enum: Object.values(CHAT_REPORT_REASONS),
        required: true,
      },
      details: { type: String, trim: true, maxlength: CHAT_REPORT_TEXT_MAX, default: "" },
      /** Copy taken when reported, so a later edit or delete cannot hide what was said. */
      messageSnapshot: {
        type: {
          _id: false,
          body: { type: String, maxlength: MESSAGE_BODY_MAX, default: "" },
          sentAt: { type: Date, default: null },
          attachments: {
            type: [
              {
                _id: false,
                fileId: { type: mongoose.Schema.Types.ObjectId, required: true },
                fileName: { type: String, required: true },
                mimeType: { type: String, required: true },
                originalMimeType: { type: String, default: "" },
                size: { type: Number, required: true },
                storageKey: { type: String, required: true },
              },
            ],
            default: [],
          },
        },
        default: null,
      },
      status: {
        type: String,
        enum: Object.values(CHAT_REPORT_STATUSES),
        default: CHAT_REPORT_STATUSES.OPEN,
      },
      messageRemoved: { type: Boolean, default: false },
      reviewNote: { type: String, trim: true, maxlength: CHAT_REPORT_TEXT_MAX, default: "" },
      reviewedBy: { type: mongoose.Schema.Types.ObjectId, ref: "User", default: null },
      reviewedAt: { type: Date, default: null },
    },
    {
      timestamps: true,
      collection: "chat_reports",
    }
  );

  schema.index(
    { reporterUserId: 1, targetKey: 1 },
    { unique: true, partialFilterExpression: { status: CHAT_REPORT_STATUSES.OPEN } }
  );
  schema.index({ status: 1, createdAt: -1 });
  schema.index({ messageId: 1 });

  return schema;
}

export function getChatReportModel(connection) {
  return connection.models.ChatReport || connection.model("ChatReport", createChatReportSchema());
}
