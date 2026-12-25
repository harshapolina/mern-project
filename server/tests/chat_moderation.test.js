process.env.NODE_ENV = "test";
process.env.JWT_SECRET = "test-jwt-secret-that-is-at-least-32-chars";
process.env.JWT_ISSUER = "hrms-platform";
process.env.JWT_AUDIENCE = "hrms-company-users";
process.env.CENTRAL_DB_NAME = "platform";
process.env.CLIENT_URL = "http://localhost:5173";
process.env.BCRYPT_ROUNDS = "4";
process.env.AUTH_COOKIE_NAME = "hrms_auth";

import assert from "node:assert/strict";
import { after, before, beforeEach, describe, it } from "node:test";
import { MongoMemoryServer } from "mongodb-memory-server";
import sharp from "sharp";
import request from "supertest";
import { createApp } from "../app.js";
import { connectCentralDB, disconnectAll, getCompanyModels } from "../config/db.js";
import { AUDIT_ACTIONS } from "../models/AuditLog.js";
import Company, { COMPANY_STATUSES } from "../models/Company.js";
import { EMPLOYEE_STATUSES } from "../models/Employee.js";
import { USER_ROLES } from "../models/User.js";
import { getAuthCookieName } from "../utils/authCookie.js";
import { hashPassword } from "../utils/password.js";
import { acceptedChatRules } from "./helpers/chatRules.js";

const PASSWORD = "ChatPass123!";
let mongo;
let app;
let acme;
let globex;
let models;
let globexModels;
const users = {};
const cookies = {};

async function login(companyCode, email) {
  const res = await request(app).post("/api/auth/login").send({ companyCode, email, password: PASSWORD });
  assert.equal(res.status, 200, res.body?.message);
  return res.headers["set-cookie"].find((value) => value.startsWith(`${getAuthCookieName()}=`));
}

function call(method, path, who, body) {
  const req = request(app)[method](`/api/conversations${path}`).set("Cookie", cookies[who]);
  return body === undefined ? req : req.send(body);
}

async function openChat(from, to) {
  const res = await call("post", "", from, { participantUserId: String(users[to]._id) });
  assert.equal(res.status, 200, res.body?.message);
  return res.body.conversation.id;
}

async function say(from, conversationId, body = "Hello", extra = {}) {
  const res = await call("post", `/${conversationId}/messages`, from, { body, ...extra });
  assert.equal(res.status, 201, res.body?.message);
  return res.body.message;
}

async function reportMessage(who, messageId, extra = {}) {
  return call("post", "/reports", who, { kind: "MESSAGE", messageId, reason: "HARASSMENT", ...extra });
}

before(async () => {
  mongo = await MongoMemoryServer.create();
  process.env.MONGO_URI = mongo.getUri();
  await connectCentralDB();
  app = createApp();
  acme = await Company.create({
    companyName: "Acme Safety",
    slug: "acme-safety",
    databaseName: "company_acme_safety",
    status: COMPANY_STATUSES.ACTIVE,
    config: { hrAccessEnforcement: { mode: "ENFORCED" } },
  });
  globex = await Company.create({
    companyName: "Globex Safety",
    slug: "globex-safety",
    databaseName: "company_globex_safety",
    status: COMPANY_STATUSES.ACTIVE,
  });
  models = await getCompanyModels(acme);
  globexModels = await getCompanyModels(globex);
  await Promise.all([models.ChatBlock.init(), models.ChatReport.init(), models.ConversationMember.init()]);
  const passwordHash = await hashPassword(PASSWORD);

  const person = async (target, key, role, extra = {}) => {
    const user = await target.User.create({
      email: `${key}@safety.test`,
      passwordHash,
      role,
      fullName: `${key[0].toUpperCase()}${key.slice(1)} Person`,
      isActive: true, chatRules: acceptedChatRules,
      ...extra,
    });
    if (role === USER_ROLES.EMPLOYEE) {
      const employee = await target.Employee.create({
        employeeCode: key.toUpperCase(),
        fullName: user.fullName,
        email: user.email,
        userId: user._id,
        status: EMPLOYEE_STATUSES.ACTIVE,
        job: { jobTitle: "Analyst", department: "Finance", joiningDate: new Date("2024-01-01") },
      });
      user.employeeId = employee._id;
      await user.save();
    }
    users[key] = user;
  };
  const access = (permissions, employeeIds) => ({
    hrAccess: {
      version: 1,
      configuredAt: new Date(),
      updatedAt: new Date(),
      permissions,
      employeeScope: { mode: employeeIds ? "CUSTOM" : "COMPANY", departmentIds: [], employeeIds: employeeIds || [] },
    },
  });

  for (const key of ["ada", "ben", "cara"]) await person(models, key, USER_ROLES.EMPLOYEE);
  await person(models, "owner", USER_ROLES.COMPANY_ADMIN);
  await person(models, "hana", USER_ROLES.HR_ADMIN, access(["chat.moderate"]));
  await person(models, "limited", USER_ROLES.HR_ADMIN, access(["people.view"]));
  await person(models, "scoped", USER_ROLES.HR_ADMIN, access(["chat.moderate"], [users.cara.employeeId]));
  await person(globexModels, "gia", USER_ROLES.EMPLOYEE);
  await person(globexModels, "gus", USER_ROLES.HR_ADMIN);

  for (const key of ["ada", "ben", "cara", "owner", "hana", "limited", "scoped"]) {
    cookies[key] = await login("acme-safety", `${key}@safety.test`);
  }
  for (const key of ["gia", "gus"]) cookies[key] = await login("globex-safety", `${key}@safety.test`);
});

after(async () => {
  await disconnectAll();
  if (mongo) await mongo.stop();
});

beforeEach(async () => {
  for (const target of [models, globexModels]) {
    for (const name of ["ChatBlock", "ChatReport", "Conversation", "ConversationMember", "Message", "ChatFile", "Notification"]) {
      await target[name].deleteMany({});
    }
  }
});

describe("chat blocking", () => {
  it("stops messages, edits and uploads in both directions until unblocked", async () => {
    const chat = await openChat("ada", "ben");
    const old = await say("ben", chat, "Before the block");
    const before = await call("get", `/${chat}`, "ada");
    assert.equal(before.body.conversation.canMessage, true);

    assert.equal((await call("post", "/blocks", "ada", { userId: String(users.ben._id) })).status, 200);
    assert.equal((await call("post", "/blocks", "ada", { userId: String(users.ben._id) })).status, 200);
    assert.equal(await models.ChatBlock.countDocuments({}), 1);

    for (const who of ["ada", "ben"]) {
      const sent = await call("post", `/${chat}/messages`, who, { body: "Blocked?" });
      assert.equal(sent.status, 403);
      assert.equal(sent.body.code, "CHAT_BLOCKED");
      const upload = await call("post", `/${chat}/attachments`, who, { fileName: "a.txt", fileData: "aGVsbG8=" });
      assert.equal(upload.status, 403);
    }
    const edit = await call("patch", `/${chat}/messages/${old.id}`, "ben", { body: "Changed after the block" });
    assert.equal(edit.status, 403);
    assert.equal(await models.Message.countDocuments({}), 1);
    assert.equal(await models.Notification.countDocuments({ userId: users.ben._id }), 0);

    const mine = (await call("get", `/${chat}`, "ada")).body.conversation;
    assert.deepEqual([mine.canMessage, mine.blockedByMe], [false, true]);
    const theirs = (await call("get", `/${chat}`, "ben")).body.conversation;
    assert.deepEqual([theirs.canMessage, theirs.blockedByMe], [false, false]);
    assert.equal((await call("get", `/${chat}/messages`, "ada")).body.messages.length, 1, "history stays readable");

    const list = await call("get", "/blocks", "ada");
    assert.deepEqual(list.body.people.map((row) => row.userId), [String(users.ben._id)]);
    assert.deepEqual((await call("get", "/blocks", "ben")).body.people, []);

    // The blocked person cannot lift someone else's block.
    await call("delete", `/blocks/${users.ada._id}`, "ben");
    assert.equal((await call("post", `/${chat}/messages`, "ben", { body: "Still blocked" })).status, 403);

    assert.equal((await call("delete", `/blocks/${users.ben._id}`, "ada")).status, 200);
    await say("ben", chat, "Back again");
  });

  it("stops new chats and groups between the pair, but not a shared group", async () => {
    const group = await call("post", "/groups", "cara", {
      name: "Team",
      memberUserIds: [String(users.ada._id), String(users.ben._id)],
    });
    assert.equal(group.status, 201, group.body?.message);
    await call("post", "/blocks", "ada", { userId: String(users.ben._id) });

    for (const [from, to] of [["ben", "ada"], ["ada", "ben"]]) {
      assert.equal((await call("post", "", from, { participantUserId: String(users[to]._id) })).status, 403);
      const pair = await call("post", "/groups", from, { name: "Pair", memberUserIds: [String(users[to]._id)] });
      assert.equal(pair.status, 403);
    }
    const own = await call("post", "/groups", "ben", { name: "Own", memberUserIds: [String(users.cara._id)] });
    const add = await call("post", `/${own.body.conversation.id}/members`, "ben", { userIds: [String(users.ada._id)] });
    assert.equal(add.status, 403);

    await say("ben", group.body.conversation.id, "Hello team");
  });

  it("keeps blocks inside one company and rejects bad targets", async () => {
    assert.equal((await call("post", "/blocks", "ada", { userId: String(users.gia._id) })).status, 404);
    assert.equal((await call("post", "/blocks", "ada", { userId: String(users.ada._id) })).status, 400);
    assert.equal((await call("post", "/blocks", "ada", { userId: "nope" })).status, 400);
    assert.equal(await models.ChatBlock.countDocuments({}), 0);
    assert.equal(await globexModels.ChatBlock.countDocuments({}), 0);
  });
});

describe("chat reporting", () => {
  it("stores a message report with a copy, once, and tells only eligible reviewers", async () => {
    const chat = await openChat("ada", "ben");
    const message = await say("ben", chat, "Something nasty");
    await models.Notification.deleteMany({});

    const created = await reportMessage("ada", message.id, { details: "Not the first time" });
    assert.equal(created.status, 201, created.body?.message);
    const again = await reportMessage("ada", message.id);
    assert.equal(again.status, 409);
    assert.equal(again.body.code, "ALREADY_REPORTED");

    const told = (await models.Notification.find({}).lean()).map((row) => String(row.userId)).sort();
    assert.deepEqual(told, [users.owner._id, users.hana._id].map(String).sort());

    // Editing and deleting afterwards does not change what HR sees.
    await call("patch", `/${chat}/messages/${message.id}`, "ben", { body: "Something nice" });
    await call("delete", `/${chat}/messages/${message.id}`, "ben");
    const list = await call("get", "/reports", "hana");
    assert.equal(list.status, 200, list.body?.message);
    assert.equal(list.body.openCount, 1);
    const [report] = list.body.reports;
    assert.equal(report.message.body, "Something nasty");
    assert.equal(report.message.available, false);
    assert.equal(report.details, "Not the first time");
    assert.equal(report.reporter.userId, String(users.ada._id));
    assert.equal(report.reported.userId, String(users.ben._id));
  });

  it("only accepts reports the person is entitled to make", async () => {
    const chat = await openChat("ada", "ben");
    const message = await say("ben", chat);
    assert.equal((await reportMessage("cara", message.id)).status, 404, "not in the conversation");
    assert.equal((await reportMessage("gia", message.id)).status, 404, "another company");
    assert.equal((await reportMessage("ben", message.id)).status, 400, "own message");
    assert.equal((await reportMessage("ada", message.id, { reason: "NOPE" })).status, 400);
    assert.equal((await reportMessage("ada", message.id, { reason: "OTHER" })).status, 400, "other needs details");
    assert.equal((await reportMessage("ada", message.id, { details: "x".repeat(1001) })).status, 400);
    assert.equal((await reportMessage("ada", { $ne: null })).status, 400);
    const outsider = { kind: "USER", userId: String(users.gia._id), reason: "SPAM" };
    assert.equal((await call("post", "/reports", "ada", outsider)).status, 404);
    assert.equal(await models.ChatReport.countDocuments({}), 0);
    assert.equal(await globexModels.ChatReport.countDocuments({}), 0);

    const person = await call("post", "/reports", "cara", { kind: "USER", userId: String(users.ben._id), reason: "SPAM" });
    assert.equal(person.status, 201);
  });
});

describe("chat report review", () => {
  async function personReport(who, target) {
    const res = await call("post", "/reports", who, { kind: "USER", userId: String(users[target]._id), reason: "THREAT" });
    assert.equal(res.status, 201, res.body?.message);
    return res.body.report.id;
  }

  it("is limited by role, permission, employee scope and company", async () => {
    const benReport = await personReport("ada", "ben");
    const caraReport = await personReport("ada", "cara");
    const close = { status: "DISMISSED" };

    for (const who of ["ada", "ben", "limited"]) {
      assert.equal((await call("get", "/reports", who)).status, 403, who);
      assert.equal((await call("patch", `/reports/${benReport}`, who, close)).status, 403, who);
    }
    assert.equal((await call("get", "/reports", "owner")).body.total, 2);

    const scoped = await call("get", "/reports", "scoped");
    assert.deepEqual(scoped.body.reports.map((row) => row.id), [caraReport]);
    assert.equal(scoped.body.openCount, 1);
    assert.equal((await call("patch", `/reports/${benReport}`, "scoped", close)).status, 404);

    const other = await call("get", "/reports", "gus");
    assert.equal(other.status, 200);
    assert.equal(other.body.total, 0);
    assert.equal((await call("patch", `/reports/${benReport}`, "gus", close)).status, 404);
  });

  it("hides reports from the person they are about", async () => {
    const id = await personReport("ada", "hana");
    assert.equal((await call("get", "/reports", "hana")).body.total, 0);
    assert.equal((await call("patch", `/reports/${id}`, "hana", { status: "DISMISSED" })).status, 404);
    assert.equal(await models.Notification.countDocuments({ userId: users.hana._id }), 0);
    assert.equal((await call("get", "/reports", "owner")).body.total, 1);
  });

  it("closes a report once, can remove the message, and records it in the audit log", async () => {
    const chat = await openChat("ada", "ben");
    const message = await say("ben", chat, "Remove me");
    const id = (await reportMessage("ada", message.id)).body.report.id;

    const invalid = await call("patch", `/reports/${id}`, "hana", { status: "DISMISSED", removeMessage: true });
    assert.equal(invalid.status, 400);
    assert.equal((await call("patch", `/reports/${id}`, "hana", { status: "OPEN" })).status, 400);

    const done = await call("patch", `/reports/${id}`, "hana", { status: "RESOLVED", removeMessage: true, note: "Spoke to Ben" });
    assert.equal(done.status, 200, done.body?.message);
    assert.equal(done.body.report.messageRemoved, true);
    assert.equal(done.body.report.message.available, false);
    assert.equal(done.body.report.message.body, "Remove me");
    const [seen] = (await call("get", `/${chat}/messages`, "ada")).body.messages;
    assert.deepEqual([seen.deleted, seen.body], [true, ""]);

    assert.equal((await call("patch", `/reports/${id}`, "owner", { status: "DISMISSED" })).status, 409);
    const audit = await models.AuditLog.findOne({ action: AUDIT_ACTIONS.CHAT_REPORT_REVIEWED, targetId: id }).lean();
    assert.equal(String(audit.actorUserId), String(users.hana._id));
    assert.equal((await call("get", "/reports", "hana")).body.total, 0);
    assert.equal((await call("get", "/reports?status=RESOLVED", "hana")).body.total, 1);
  });

  it("keeps reported files for reviewers after the sender deletes the message", async () => {
    const chat = await openChat("ada", "ben");
    const image = await sharp({ create: { width: 8, height: 8, channels: 3, background: "#c33" } }).png().toBuffer();
    const upload = await call("post", `/${chat}/attachments`, "ben", {
      fileName: "photo.png",
      fileData: image.toString("base64"),
    });
    assert.equal(upload.status, 201, upload.body?.message);
    const fileId = upload.body.file.id;
    const message = await say("ben", chat, "", { attachmentIds: [fileId] });
    const id = (await reportMessage("ada", message.id)).body.report.id;
    await call("delete", `/${chat}/messages/${message.id}`, "ben");

    const path = `/reports/${id}/attachments/${fileId}`;
    const file = await call("get", path, "hana");
    assert.equal(file.status, 200, file.body?.message);
    assert.ok(file.body.length > 0);
    assert.equal((await call("get", path, "ada")).status, 403);
    assert.equal((await call("get", path, "gus")).status, 404);
    assert.equal((await call("get", `/${chat}/messages/${message.id}/attachments/${fileId}`, "ada")).status, 404);
  });
});

describe("chat rules", () => {
  it("must be accepted before posting, and again when they change", async () => {
    const chat = await openChat("ada", "ben");
    const mine = await say("ada", chat, "Sent earlier");
    const theirs = await say("ben", chat, "Please read this");
    const group = await call("post", "/groups", "ada", { name: "Team", memberUserIds: [String(users.ben._id)] });
    assert.equal(group.status, 201, group.body?.message);
    const groupId = group.body.conversation.id;
    const setRules = (value) => models.User.updateOne({ _id: users.ada._id }, value);
    try {
      for (const state of [{ $unset: { chatRules: 1 } }, { $set: { chatRules: { version: 0, acceptedAt: new Date() } } }]) {
        await setRules(state);
        assert.equal((await call("get", "/rules", "ada")).body.rules.accepted, false);
        for (const [method, path, body] of [
          ["post", `/${chat}/messages`, { body: "Not yet" }],
          ["patch", `/${chat}/messages/${mine.id}`, { body: "Not yet" }],
          ["post", `/${chat}/attachments`, { fileName: "a.txt", fileData: "aGVsbG8=" }],
          ["post", "/groups", { name: "Not yet", memberUserIds: [String(users.ben._id)] }],
          ["patch", `/${groupId}`, { name: "Not yet" }],
        ]) {
          const res = await call(method, path, "ada", body);
          assert.equal(res.status, 403, `${method} ${path}`);
          assert.equal(res.body.code, "CHAT_RULES_REQUIRED");
        }
      }
      assert.equal(await models.Message.countDocuments({ body: "Not yet" }), 0);

      // Reading, reporting and blocking never depend on the rules.
      assert.equal((await call("get", `/${chat}/messages`, "ada")).body.messages.length, 2);
      assert.equal((await reportMessage("ada", theirs.id)).status, 201);
      assert.equal((await call("post", "/blocks", "ada", { userId: String(users.ben._id) })).status, 200);
      assert.equal((await call("delete", `/blocks/${users.ben._id}`, "ada")).status, 200);

      const { rules } = (await call("get", "/rules", "ada")).body;
      assert.ok(rules.forbidden.length > 0);
      for (const version of [undefined, rules.version + 1, String(rules.version)]) {
        assert.equal((await call("post", "/rules", "ada", { version })).status, 409);
      }
      assert.equal((await call("post", "/rules", "ada", { version: rules.version })).status, 200);
      const first = await models.User.findById(users.ada._id).lean();
      assert.ok(first.chatRules.acceptedAt instanceof Date);
      assert.equal((await call("post", "/rules", "ada", { version: rules.version })).status, 200);
      const again = await models.User.findById(users.ada._id).lean();
      assert.deepEqual(again.chatRules, first.chatRules, "keeps the first acceptance date");
      assert.equal((await call("get", "/rules", "ada")).body.rules.accepted, true);
      await say("ada", chat, "Now it works");
    } finally {
      await setRules({ $set: { chatRules: acceptedChatRules } });
    }
  });
});
