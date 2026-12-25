import { Router } from "express";
import {
  deleteBlock,
  deleteGroupAdmin,
  deleteGroupMember,
  getBlocks,
  getConversationById,
  getConversations,
  getDirectory,
  deleteAttachment,
  getGroupImage,
  getGroupMembers,
  getMessageAttachment,
  getMessages,
  getMessagesAround,
  getMessageSearch,
  getReportAttachment,
  getReports,
  getRules,
  getUnreadCount,
  patchMessage,
  patchGroup,
  patchReport,
  postAttachment,
  postBlock,
  postConversation,
  postGroup,
  postGroupAdmin,
  postGroupMembers,
  postLeaveGroup,
  postMessage,
  postRead,
  postReport,
  postRules,
  postTransferAdmin,
  removeMessage,
} from "../controllers/conversationController.js";
import { authenticate } from "../middleware/authenticate.js";
import { loadHrAccessContext, requireEntitledModule } from "../middleware/hrAccessEnforcement.js";
import { requireChatRules } from "../middleware/requireChatRules.js";

const router = Router();

router.use(authenticate, requireEntitledModule("chat"));

router.get("/directory", getDirectory);
router.get("/search", getMessageSearch);
router.get("/unread-count", getUnreadCount);
router.get("/rules", getRules);
router.post("/rules", postRules);
router.get("/blocks", getBlocks);
router.post("/blocks", postBlock);
router.delete("/blocks/:userId", deleteBlock);
router.post("/reports", postReport);
router.get("/reports", loadHrAccessContext, getReports);
router.get("/reports/:reportId/attachments/:fileId", loadHrAccessContext, getReportAttachment);
router.patch("/reports/:reportId", loadHrAccessContext, patchReport);
router.get("/", getConversations);
router.post("/groups", requireChatRules, postGroup);
router.post("/", postConversation);
router.post("/:id/attachments", requireChatRules, postAttachment);
router.delete("/:id/attachments/:fileId", deleteAttachment);
router.get("/:id/messages/:messageId/attachments/:fileId", getMessageAttachment);
router.get("/:id/messages/around/:messageId", getMessagesAround);
router.get("/:id/messages", getMessages);
router.post("/:id/messages", requireChatRules, postMessage);
router.patch("/:id/messages/:messageId", requireChatRules, patchMessage);
router.delete("/:id/messages/:messageId", removeMessage);
router.post("/:id/read", postRead);
router.get("/:id/members", getGroupMembers);
router.post("/:id/members", postGroupMembers);
router.delete("/:id/members/:userId", deleteGroupMember);
router.post("/:id/leave", postLeaveGroup);
router.post("/:id/admins/transfer", postTransferAdmin);
router.post("/:id/admins", postGroupAdmin);
router.delete("/:id/admins/:userId", deleteGroupAdmin);
router.get("/:id/image", getGroupImage);
router.patch("/:id", requireChatRules, patchGroup);
router.get("/:id", getConversationById);

export default router;
