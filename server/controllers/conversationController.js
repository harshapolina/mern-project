import {
  addGroupMembers,
  createGroup,
  demoteGroupAdmin,
  leaveGroup,
  listGroupMembers,
  promoteGroupAdmin,
  readGroupImage,
  removeGroupMember,
  transferGroupAdmin,
  updateGroup,
} from "../services/conversationGroupService.js";
import {
  contentDisposition,
  discardConversationFile,
  readMessageAttachment,
  uploadConversationFile,
} from "../services/chatAttachmentService.js";
import {
  getConversation,
  listConversations,
  deleteMessage,
  editMessage,
  listMessages,
  listMessagesAround,
  markConversationRead,
  openDirectConversation,
  searchDirectory,
  searchMessages,
  sendMessage,
  unreadTotal,
} from "../services/conversationService.js";
import {
  blockUser,
  createReport,
  listBlocks,
  listReports,
  readReportAttachment,
  reviewReport,
  unblockUser,
} from "../services/chatModerationService.js";
import { acceptChatRules, getChatRules } from "../services/chatRulesService.js";

function sendFile(res, file) {
  const inline = String(file.mimeType || "").startsWith("image/");
  res.set("Content-Type", file.mimeType);
  res.set("Content-Length", String(file.body.length));
  res.set("X-Content-Type-Options", "nosniff");
  res.set("Cache-Control", "private, no-store");
  res.set("Content-Disposition", contentDisposition(file.fileName, inline));
  res.status(200).end(file.body);
}

export function getRules(req, res) {
  res.json({ success: true, rules: getChatRules(req) });
}

export async function postRules(req, res, next) {
  try {
    const result = await acceptChatRules(req);
    res.json({ success: true, ...result });
  } catch (error) {
    next(error);
  }
}

export async function getBlocks(req, res, next) {
  try {
    const people = await listBlocks(req);
    res.json({ success: true, people });
  } catch (error) {
    next(error);
  }
}

export async function postBlock(req, res, next) {
  try {
    const result = await blockUser(req);
    res.json({ success: true, ...result });
  } catch (error) {
    next(error);
  }
}

export async function deleteBlock(req, res, next) {
  try {
    const result = await unblockUser(req, req.params.userId);
    res.json({ success: true, ...result });
  } catch (error) {
    next(error);
  }
}

export async function postReport(req, res, next) {
  try {
    const report = await createReport(req);
    res.status(201).json({ success: true, report });
  } catch (error) {
    next(error);
  }
}

export async function getReports(req, res, next) {
  try {
    const page = await listReports(req);
    res.json({ success: true, ...page });
  } catch (error) {
    next(error);
  }
}

export async function patchReport(req, res, next) {
  try {
    const report = await reviewReport(req, req.params.reportId);
    res.json({ success: true, report });
  } catch (error) {
    next(error);
  }
}

export async function getReportAttachment(req, res, next) {
  try {
    sendFile(res, await readReportAttachment(req, req.params.reportId, req.params.fileId));
  } catch (error) {
    next(error);
  }
}

export async function getDirectory(req, res, next) {
  try {
    const people = await searchDirectory(req);
    res.json({ success: true, people });
  } catch (error) {
    next(error);
  }
}

export async function getConversations(req, res, next) {
  try {
    const result = await listConversations(req);
    // NEW-B04: paging meta is additive — legacy clients that only read
    // `conversations` keep working.
    if (Array.isArray(result)) {
      return res.json({ success: true, conversations: result });
    }
    res.json({
      success: true,
      conversations: result.conversations || [],
      total: result.total,
      limit: result.limit,
      offset: result.offset,
      hasMore: Boolean(result.hasMore),
    });
  } catch (error) {
    next(error);
  }
}

export async function postConversation(req, res, next) {
  try {
    const conversation = await openDirectConversation(req);
    res.status(200).json({ success: true, conversation });
  } catch (error) {
    next(error);
  }
}

export async function getConversationById(req, res, next) {
  try {
    const conversation = await getConversation(req, req.params.id);
    res.json({ success: true, conversation });
  } catch (error) {
    next(error);
  }
}

export async function getMessageSearch(req, res, next) {
  try {
    const search = await searchMessages(req);
    res.json({ success: true, ...search });
  } catch (error) {
    next(error);
  }
}

export async function getMessagesAround(req, res, next) {
  try {
    const page = await listMessagesAround(req, req.params.id, req.params.messageId);
    res.json({ success: true, ...page });
  } catch (error) {
    next(error);
  }
}

export async function getMessages(req, res, next) {
  try {
    const page = await listMessages(req, req.params.id);
    res.json({ success: true, ...page });
  } catch (error) {
    next(error);
  }
}

export async function postMessage(req, res, next) {
  try {
    const message = await sendMessage(req, req.params.id);
    res.status(201).json({ success: true, message });
  } catch (error) {
    next(error);
  }
}

export async function patchMessage(req, res, next) {
  try {
    const message = await editMessage(req, req.params.id, req.params.messageId);
    res.json({ success: true, message });
  } catch (error) {
    next(error);
  }
}

export async function removeMessage(req, res, next) {
  try {
    const message = await deleteMessage(req, req.params.id, req.params.messageId);
    res.json({ success: true, message });
  } catch (error) {
    next(error);
  }
}

export async function postRead(req, res, next) {
  try {
    const read = await markConversationRead(req, req.params.id);
    res.json({ success: true, ...read });
  } catch (error) {
    next(error);
  }
}

export async function postGroup(req, res, next) {
  try {
    const conversation = await createGroup(req);
    res.status(201).json({ success: true, conversation });
  } catch (error) {
    next(error);
  }
}

export async function patchGroup(req, res, next) {
  try {
    const conversation = await updateGroup(req, req.params.id);
    res.json({ success: true, conversation });
  } catch (error) {
    next(error);
  }
}

export async function getGroupMembers(req, res, next) {
  try {
    const result = await listGroupMembers(req, req.params.id);
    res.json({ success: true, ...result });
  } catch (error) {
    next(error);
  }
}

export async function postGroupMembers(req, res, next) {
  try {
    const conversation = await addGroupMembers(req, req.params.id);
    res.json({ success: true, conversation });
  } catch (error) {
    next(error);
  }
}

export async function deleteGroupMember(req, res, next) {
  try {
    const result = await removeGroupMember(req, req.params.id, req.params.userId);
    res.json({ success: true, ...(result.left ? result : { conversation: result }) });
  } catch (error) {
    next(error);
  }
}

export async function postLeaveGroup(req, res, next) {
  try {
    const result = await leaveGroup(req, req.params.id);
    res.json({ success: true, ...result });
  } catch (error) {
    next(error);
  }
}

export async function postGroupAdmin(req, res, next) {
  try {
    const conversation = await promoteGroupAdmin(req, req.params.id);
    res.json({ success: true, conversation });
  } catch (error) {
    next(error);
  }
}

export async function deleteGroupAdmin(req, res, next) {
  try {
    const conversation = await demoteGroupAdmin(req, req.params.id, req.params.userId);
    res.json({ success: true, conversation });
  } catch (error) {
    next(error);
  }
}

export async function postTransferAdmin(req, res, next) {
  try {
    const conversation = await transferGroupAdmin(req, req.params.id);
    res.json({ success: true, conversation });
  } catch (error) {
    next(error);
  }
}

export async function getGroupImage(req, res, next) {
  try {
    const image = await readGroupImage(req, req.params.id);
    res.set("Content-Type", image.mimeType);
    res.set("Cache-Control", "private, max-age=60");
    res.status(200).end(image.data);
  } catch (error) {
    next(error);
  }
}

export async function postAttachment(req, res, next) {
  try {
    const file = await uploadConversationFile(req, req.params.id);
    res.status(201).json({ success: true, file });
  } catch (error) {
    next(error);
  }
}

export async function deleteAttachment(req, res, next) {
  try {
    const result = await discardConversationFile(req, req.params.id, req.params.fileId);
    res.json({ success: true, ...result });
  } catch (error) {
    next(error);
  }
}

export async function getMessageAttachment(req, res, next) {
  try {
    sendFile(res, await readMessageAttachment(req, req.params.id, req.params.messageId, req.params.fileId));
  } catch (error) {
    next(error);
  }
}

export async function getUnreadCount(req, res, next) {
  try {
    const summary = await unreadTotal(req);
    res.json({ success: true, ...summary });
  } catch (error) {
    next(error);
  }
}
