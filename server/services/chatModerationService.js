import { AUDIT_ACTIONS } from "../models/AuditLog.js";
import {
  CHAT_REPORT_KINDS,
  CHAT_REPORT_REASONS,
  CHAT_REPORT_STATUSES,
  CHAT_REPORT_TEXT_MAX,
} from "../models/ChatReport.js";
import { CONVERSATION_TYPES } from "../models/Conversation.js";
import { NOTIFICATION_TYPES } from "../models/Notification.js";
import { USER_ROLES } from "../models/User.js";
import { HttpError } from "../utils/httpError.js";
import { readStoredAttachment } from "./chatAttachmentService.js";
import {
  assertObjectId,
  employeesByUser,
  loadPortalUser,
  publicCard,
  requireActiveMember,
  syncUnreadNotificationPreview,
} from "./conversationService.js";
import {
  assertHrPermission,
  hasHrPermission,
  isEmployeeIdInScope,
  mergeEmployeeIdScopeFilter,
  resolveHrAccessContext,
} from "./hrAccessEnforcementService.js";

export const CHAT_MODERATE_PERMISSION = "chat.moderate";

const REVIEWER_ROLES = Object.freeze([USER_ROLES.HR_ADMIN, USER_ROLES.COMPANY_ADMIN]);
const PAGE_DEFAULT = 20;
const PAGE_MAX = 50;

function cleanText(value, label) {
  const text = typeof value === "string" ? value.trim() : "";
  if (text.length > CHAT_REPORT_TEXT_MAX) {
    throw new HttpError(400, `${label} cannot be longer than ${CHAT_REPORT_TEXT_MAX} characters.`);
  }
  return text;
}

async function cardsByUserId(models, ids) {
  const wanted = [...new Set(ids.filter(Boolean).map(String))];
  if (wanted.length === 0) return new Map();
  const users = await models.User.find({ _id: { $in: wanted } }).select("fullName email role employeeId").lean();
  const employees = await employeesByUser(models.Employee, users);
  return new Map(users.map((user) => [String(user._id), publicCard(user, employees.get(String(user._id)))]));
}

// --- Blocking ---------------------------------------------------------------

export async function listBlocks(req) {
  const { user, models } = req.auth;
  const rows = await models.ChatBlock.find({ blockerUserId: user._id }).sort({ createdAt: -1 }).lean();
  const cards = await cardsByUserId(models, rows.map((row) => row.blockedUserId));
  return rows
    .map((row) => {
      const card = cards.get(String(row.blockedUserId));
      return card ? { ...card, blockedAt: row.createdAt } : null;
    })
    .filter(Boolean);
}

export async function blockUser(req) {
  const { user, models } = req.auth;
  const targetId = assertObjectId(req.body?.userId, "Choose a colleague to block.");
  if (String(targetId) === String(user._id)) throw new HttpError(400, "You cannot block yourself.");
  if (!(await loadPortalUser(models.User, targetId))) {
    throw new HttpError(404, "That person is not available in your company.");
  }
  const pair = { blockerUserId: user._id, blockedUserId: targetId };
  try {
    await models.ChatBlock.updateOne(pair, { $setOnInsert: pair }, { upsert: true });
  } catch (error) {
    if (error?.code !== 11000) throw error;
  }
  return { userId: String(targetId), blocked: true };
}

export async function unblockUser(req, userId) {
  const { user, models } = req.auth;
  const targetId = assertObjectId(userId, "Choose a colleague to unblock.");
  await models.ChatBlock.deleteMany({ blockerUserId: user._id, blockedUserId: targetId });
  return { userId: String(targetId), blocked: false };
}

// --- Reporting --------------------------------------------------------------

async function messageTarget(models, user, body) {
  const messageId = assertObjectId(body.messageId, "Choose a message to report.");
  const message = await models.Message.findById(messageId).lean();
  if (!message) throw new HttpError(404, "That message is no longer available.");
  const member = await requireActiveMember(models, message.conversationId, user._id);
  const visible = !member.joinedAt || new Date(message.createdAt) >= new Date(member.joinedAt);
  if (!visible || message.deletedAt) throw new HttpError(404, "That message is no longer available.");
  return {
    targetKey: `message:${message._id}`,
    reportedUserId: message.senderUserId,
    conversationId: message.conversationId,
    messageId: message._id,
    messageSnapshot: {
      body: message.body || "",
      sentAt: message.createdAt,
      attachments: message.attachments || [],
    },
  };
}

async function personTarget(models, body) {
  const userId = assertObjectId(body.userId, "Choose a colleague to report.");
  if (!(await loadPortalUser(models.User, userId))) {
    throw new HttpError(404, "That person is not available in your company.");
  }
  return { targetKey: `user:${userId}`, reportedUserId: userId };
}

/** One personal notice per eligible reviewer. The person reported is never told. */
async function notifyReviewers(req, report) {
  const { models, company } = req.auth;
  const reviewers = await models.User.find({
    role: { $in: REVIEWER_ROLES },
    isActive: true,
    _id: { $nin: [report.reportedUserId, report.reporterUserId] },
  }).select("role hrAccess").lean();
  for (const reviewer of reviewers) {
    const access = await resolveHrAccessContext({ user: reviewer, company, models });
    if (!hasHrPermission(access, CHAT_MODERATE_PERMISSION)) continue;
    if (!isEmployeeIdInScope(access, report.reportedEmployeeId)) continue;
    await models.Notification.create({
      userId: reviewer._id,
      role: null,
      title: "New chat report",
      message: "Someone reported a chat message or colleague. Review it in HRMS on the web.",
      type: NOTIFICATION_TYPES.SYSTEM,
      link: "/admin/messages/reports",
      isRead: false,
      metadata: { chatReportId: String(report._id) },
    });
  }
}

export async function createReport(req) {
  const { user, models } = req.auth;
  const body = req.body || {};
  if (!Object.values(CHAT_REPORT_KINDS).includes(body.kind)) {
    throw new HttpError(400, "Choose what to report.");
  }
  if (!Object.values(CHAT_REPORT_REASONS).includes(body.reason)) {
    throw new HttpError(400, "Choose a reason.");
  }
  const details = cleanText(body.details, "Details");
  if (body.reason === CHAT_REPORT_REASONS.OTHER && !details) {
    throw new HttpError(400, "Tell HR what is wrong.");
  }
  const target = body.kind === CHAT_REPORT_KINDS.MESSAGE
    ? await messageTarget(models, user, body)
    : await personTarget(models, body);
  if (String(target.reportedUserId) === String(user._id)) {
    throw new HttpError(400, "You cannot report yourself.");
  }

  const reported = await models.User.findById(target.reportedUserId).select("employeeId").lean();
  let report;
  try {
    report = await models.ChatReport.create({
      ...target,
      kind: body.kind,
      reason: body.reason,
      details,
      reporterUserId: user._id,
      reportedEmployeeId: reported?.employeeId || null,
    });
  } catch (error) {
    if (error?.code === 11000) {
      throw new HttpError(409, "You already reported this. HR has it for review.", { code: "ALREADY_REPORTED" });
    }
    throw error;
  }
  try {
    await notifyReviewers(req, report);
  } catch (error) {
    if (process.env.NODE_ENV !== "test") {
      console.warn("[chat] report notification was not saved:", error.message);
    }
  }
  return { id: String(report._id), status: report.status };
}

// --- HR review --------------------------------------------------------------

/** Limits every review query to what this person may see, and never reports about themselves. */
function reviewFilter(req, filter = {}) {
  const { user } = req.auth;
  if (!REVIEWER_ROLES.includes(user.role)) {
    throw new HttpError(403, "You do not have access to chat reports.");
  }
  assertHrPermission(req.hrAccess, CHAT_MODERATE_PERMISSION);
  return mergeEmployeeIdScopeFilter(
    req.hrAccess,
    { $and: [filter, { reportedUserId: { $ne: user._id } }] },
    "reportedEmployeeId"
  );
}

async function reportDtos(models, reports) {
  const cards = await cardsByUserId(
    models,
    reports.flatMap((report) => [report.reporterUserId, report.reportedUserId, report.reviewedBy])
  );
  const messages = await models.Message.find({
    _id: { $in: reports.map((report) => report.messageId).filter(Boolean) },
  }).select("deletedAt").lean();
  const available = new Set(messages.filter((row) => !row.deletedAt).map((row) => String(row._id)));
  const conversations = await models.Conversation.find({
    _id: { $in: reports.map((report) => report.conversationId).filter(Boolean) },
  }).select("type name").lean();
  const conversationById = new Map(conversations.map((row) => [String(row._id), row]));
  const person = (id) => cards.get(String(id)) || { userId: String(id), displayName: "Former colleague" };

  return reports.map((report) => {
    const conversation = conversationById.get(String(report.conversationId));
    const isGroup = conversation?.type === CONVERSATION_TYPES.GROUP;
    return {
      id: String(report._id),
      kind: report.kind,
      reason: report.reason,
      details: report.details,
      status: report.status,
      createdAt: report.createdAt,
      reporter: person(report.reporterUserId),
      reported: person(report.reportedUserId),
      conversation: conversation
        ? { type: conversation.type, name: isGroup ? conversation.name || "Group" : "" }
        : null,
      message: report.messageSnapshot
        ? {
            body: report.messageSnapshot.body,
            sentAt: report.messageSnapshot.sentAt,
            available: available.has(String(report.messageId)),
            attachments: (report.messageSnapshot.attachments || []).map((file) => ({
              id: String(file.fileId),
              fileName: file.fileName,
              mimeType: file.mimeType,
              size: file.size,
            })),
          }
        : null,
      messageRemoved: report.messageRemoved,
      reviewNote: report.reviewNote,
      reviewedAt: report.reviewedAt,
      reviewedBy: report.reviewedBy ? person(report.reviewedBy) : null,
    };
  });
}

export async function listReports(req) {
  const { models } = req.auth;
  const status = String(req.query.status || CHAT_REPORT_STATUSES.OPEN).toUpperCase();
  if (status !== "ALL" && !Object.values(CHAT_REPORT_STATUSES).includes(status)) {
    throw new HttpError(400, "Choose a valid report status.");
  }
  const limit = Math.min(PAGE_MAX, Math.max(1, Number.parseInt(req.query.limit, 10) || PAGE_DEFAULT));
  const offset = Math.max(0, Number.parseInt(req.query.offset, 10) || 0);
  const filter = reviewFilter(req, status === "ALL" ? {} : { status });
  const [rows, total, openCount] = await Promise.all([
    models.ChatReport.find(filter).sort({ createdAt: -1, _id: -1 }).skip(offset).limit(limit).lean(),
    models.ChatReport.countDocuments(filter),
    models.ChatReport.countDocuments(reviewFilter(req, { status: CHAT_REPORT_STATUSES.OPEN })),
  ]);
  return { reports: await reportDtos(models, rows), total, openCount, limit, offset };
}

async function loadReport(req, reportId) {
  const filter = reviewFilter(req, { _id: assertObjectId(reportId, "Report not found") });
  const report = await req.auth.models.ChatReport.findOne(filter).lean();
  if (!report) throw new HttpError(404, "Report not found");
  return report;
}

/** Attachments stay in storage: other reports about the message may still need them. */
async function removeReportedMessage(models, report) {
  await models.Message.updateOne(
    { _id: report.messageId, deletedAt: null },
    { $set: { deletedAt: new Date(), body: "" } }
  );
  await syncUnreadNotificationPreview(models, report.conversationId);
}

export async function reviewReport(req, reportId) {
  const { user, models } = req.auth;
  const report = await loadReport(req, reportId);
  const { status } = req.body || {};
  if (![CHAT_REPORT_STATUSES.RESOLVED, CHAT_REPORT_STATUSES.DISMISSED].includes(status)) {
    throw new HttpError(400, "Resolve or dismiss this report.");
  }
  const removeMessage = req.body.removeMessage === true;
  if (removeMessage && (status !== CHAT_REPORT_STATUSES.RESOLVED || !report.messageId)) {
    throw new HttpError(400, "Only a resolved message report can remove a message.");
  }
  const reviewNote = cleanText(req.body.note, "Note");
  if (report.status !== CHAT_REPORT_STATUSES.OPEN) {
    throw new HttpError(409, "This report was already reviewed.");
  }

  // Remove first: if that fails, the report stays open instead of closing with nothing done.
  if (removeMessage) await removeReportedMessage(models, report);
  const updated = await models.ChatReport.findOneAndUpdate(
    { _id: report._id, status: CHAT_REPORT_STATUSES.OPEN },
    { $set: { status, reviewNote, messageRemoved: removeMessage, reviewedBy: user._id, reviewedAt: new Date() } },
    { returnDocument: "after" }
  ).lean();
  if (!updated) throw new HttpError(409, "This report was already reviewed.");

  await models.AuditLog.create({
    actorUserId: user._id,
    actorEmail: user.email || "unknown",
    actorRole: user.role,
    action: AUDIT_ACTIONS.CHAT_REPORT_REVIEWED,
    targetType: "ChatReport",
    targetId: report._id,
    changes: { status, messageRemoved: removeMessage },
    ipAddress: req.ip || "",
  });
  const [dto] = await reportDtos(models, [updated]);
  return dto;
}

export async function readReportAttachment(req, reportId, fileId) {
  const report = await loadReport(req, reportId);
  const file = (report.messageSnapshot?.attachments || []).find((item) => String(item.fileId) === String(fileId));
  return readStoredAttachment(req.auth.models, file);
}
