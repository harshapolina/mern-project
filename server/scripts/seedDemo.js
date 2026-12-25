/**
 * Demo data for local development (called by devLocal.js after the API is up).
 * People, attendance history and location sessions are written directly because
 * the API does not accept past dates; everything else goes through the real API.
 */
import { getCompanyModels } from "../config/db.js";
import Company from "../models/Company.js";
import { USER_ROLES } from "../models/User.js";
import { getCompanyBusinessDate } from "../utils/companyTime.js";
import { hashPassword } from "../utils/password.js";

const MINUTE = 60_000;
const DAY = 24 * 60 * MINUTE;
const OFFICE = { latitude: 12.9716, longitude: 77.5946 };
const TIME_ZONE = "Asia/Kolkata";

/** `live` decides what HR sees on the Live Tracking map today. */
const PEOPLE = [
  { name: "Aarav Sharma", title: "Senior Software Engineer", dept: "Engineering", salary: 120000, live: "MOVING", area: "MG Road", at: [12.9756, 77.6066] },
  { name: "Diya Patel", title: "Engineering Manager", dept: "Engineering", salary: 180000, live: "MOVING", area: "Indiranagar", at: [12.9784, 77.6408] },
  { name: "Rohan Gupta", title: "Frontend Developer", dept: "Engineering", salary: 85000, live: "PUNCH_ONLY", area: "Koramangala", at: [12.9352, 77.6245], manager: 1 },
  { name: "Ananya Iyer", title: "QA Engineer", dept: "Engineering", salary: 70000, live: "ON_LEAVE", area: "Jayanagar", at: [12.925, 77.5938], manager: 1 },
  { name: "Vikram Singh", title: "Sales Lead", dept: "Sales", salary: 95000, live: "MOVING", area: "Whitefield", at: [12.9698, 77.75] },
  { name: "Sneha Reddy", title: "Field Sales Executive", dept: "Sales", salary: 55000, live: "MOVING", area: "Electronic City", at: [12.8452, 77.6602], manager: 4 },
  { name: "Arjun Nair", title: "Field Sales Executive", dept: "Sales", salary: 52000, live: "STALE", area: "Hebbal", at: [13.0358, 77.597], manager: 4 },
  { name: "Kavya Joshi", title: "Account Executive", dept: "Sales", salary: 60000, live: "NO_LOCATION", area: "Yelahanka", at: [13.1007, 77.5963], manager: 4 },
  { name: "Rahul Verma", title: "Operations Manager", dept: "Operations", salary: 90000, live: "PUNCH_ONLY", area: "Peenya", at: [13.0285, 77.5197] },
  { name: "Meera Krishnan", title: "Logistics Coordinator", dept: "Operations", salary: 48000, live: "MOVING", area: "Yeshwanthpur", at: [13.0238, 77.5529], manager: 8 },
  { name: "Aditya Rao", title: "Delivery Supervisor", dept: "Operations", salary: 45000, live: "COMPLETED", area: "Banashankari", at: [12.9255, 77.5468], manager: 8 },
  { name: "Ishita Desai", title: "Finance Analyst", dept: "Finance", salary: 75000, live: "ABSENT", area: "Malleshwaram", at: [13.0031, 77.5643] },
  { name: "Karthik Menon", title: "Accountant", dept: "Finance", salary: 58000, live: "PUNCH_ONLY", area: "Rajajinagar", at: [12.9915, 77.5544], manager: 11 },
  { name: "Pooja Bhat", title: "HR Executive", dept: "Human Resources", salary: 62000, live: "PUNCH_ONLY", area: "Office", at: [12.9718, 77.5949] },
];

const emailFor = (index, name) =>
  index === 0 ? process.env.SEED_EMPLOYEE_EMAIL : `${name.toLowerCase().replace(/\s+/g, ".")}@acme.test`;
const point = ([latitude, longitude], capturedAt, address = "") => ({
  latitude, longitude, accuracy: 12, capturedAt, receivedAt: capturedAt, address,
});
const wander = ([lat, lng], step) => [lat + Math.sin(step / 3) * 0.004, lng + Math.cos(step / 4) * 0.005];
const utcDay = (offset) => {
  const key = getCompanyBusinessDate(new Date(Date.now() + offset * DAY), TIME_ZONE);
  return new Date(`${key}T00:00:00.000Z`);
};
const dateKey = (offset) => utcDay(offset).toISOString().slice(0, 10);
const nextWorkday = (offset) => {
  let day = offset;
  while ([0, 6].includes(utcDay(day).getUTCDay())) day += 1;
  return day;
};

function assertThrowawayDatabase() {
  if (!/^mongodb:\/\/127\.0\.0\.1[:/]/.test(process.env.MONGO_URI || "")) {
    throw new Error("Demo data can only be loaded into a local throwaway database.");
  }
}

function trail(at, start, end) {
  const count = 20;
  return Array.from({ length: count }, (_, i) =>
    point(wander(at, i), new Date(start.getTime() + ((end - start) * i) / (count - 1)))
  );
}

async function seedPeople(models, company) {
  const { User, Employee, EmployeeCompensation } = models;
  const passwordHash = await hashPassword(process.env.SEED_EMPLOYEE_PASSWORD);
  const employees = [];
  for (const [i, person] of PEOPLE.entries()) {
    const email = emailFor(i, person.name);
    const user = await User.findOneAndUpdate(
      { email },
      { $set: { email, fullName: person.name, role: USER_ROLES.EMPLOYEE, isActive: true }, $setOnInsert: { passwordHash } },
      { upsert: true, returnDocument: "after", setDefaultsOnInsert: true }
    );
    const phone = `98450${String(10000 + i * 137)}`;
    const employee = await Employee.create({
      userId: user._id,
      employeeCode: `ACM-${String(i + 1).padStart(3, "0")}`,
      fullName: person.name,
      email,
      phoneNumber: phone,
      dateOfBirth: new Date(Date.UTC(1988 + (i % 10), i % 12, 5 + i)),
      city: "Bengaluru",
      gender: i % 2 ? "Female" : "Male",
      job: {
        jobTitle: person.title,
        department: person.dept,
        jobGrade: person.manager === undefined ? "L5" : "L3",
        workLocation: "Bengaluru HQ",
        joiningDate: utcDay(-400 - i * 45),
        reportingManagerId: person.manager === undefined ? null : employees[person.manager]._id,
        workArrangement: { mode: person.dept === "Sales" ? "HYBRID" : "OFFICE" },
      },
      residentialAddress: { street: `${10 + i}, ${person.area}`, city: "Bengaluru", state: "Karnataka", postalCode: "560001" },
      emergencyContact: { name: `${person.name.split(" ")[1]} Family`, relationship: "Parent", phone },
      bankDetails: { accountHolderName: person.name, accountNumber: `000000${1000 + i}`, bankName: "Demo Bank", ifscCode: "DEMO0000001" },
      taxDetails: { panNumber: `DEMOP${1000 + i}X` },
      invitation: { status: "ACCEPTED", acceptedAt: utcDay(-300) },
      skills: person.dept === "Engineering" ? ["React", "Node.js", "Testing"] : [person.dept],
    });
    await User.updateOne({ _id: user._id }, { $set: { employeeId: employee._id } });
    await EmployeeCompensation.create({
      employeeId: employee._id,
      revisions: [{
        effectiveFromDate: employee.job.joiningDate,
        monthlyCostToCompany: person.salary,
        salaryComponents: {
          basicSalary: person.salary * 0.4,
          houseRentAllowance: person.salary * 0.2,
          conveyanceAllowance: person.salary * 0.1,
          specialAllowance: person.salary * 0.3,
        },
      }],
    });
    employees.push(employee);
  }
  employees[0].job.reportingManagerId = employees[1]._id;
  await employees[0].save();
  await User.updateOne({ email: process.env.SEED_HR_ADMIN_EMAIL }, { $set: { fullName: "Eleanor Thomas" } });
  await Company.updateOne(
    { _id: company._id },
    { $set: { "subscription.maxEmployeeSeats": 100, "subscription.seatUsage": employees.length, "subscription.status": "ACTIVE" } }
  );
  return employees;
}

function attendanceDay({ company, employee, person, key, checkIn, checkOut }) {
  const minutes = checkOut ? Math.round((checkOut - checkIn) / MINUTE) : 0;
  const checkInLocation = point(person.at, checkIn, `${person.area}, Bengaluru`);
  const checkOutLocation = checkOut ? point(person.at, checkOut, `${person.area}, Bengaluru`) : null;
  return {
    companyId: company._id,
    employeeId: employee._id,
    date: key,
    status: "PRESENT",
    checkIn,
    checkOut,
    checkInLocation,
    checkOutLocation,
    durationMinutes: minutes,
    workingHours: checkOut ? `${Math.floor(minutes / 60)}h ${minutes % 60}m` : "",
    sessions: [{
      sessionType: "OFFICE",
      status: checkOut ? "COMPLETED" : "ACTIVE",
      checkIn, checkOut, checkInLocation, checkOutLocation,
      durationMinutes: minutes,
    }],
  };
}

async function seedAttendance({ Attendance, LiveTrackingSession, LocationException }, company, employees) {
  const rows = [];
  const tracks = [];
  for (let offset = -45; offset < 0; offset += 1) {
    const day = utcDay(offset);
    if ([0, 6].includes(day.getUTCDay())) continue;
    for (const [i, employee] of employees.entries()) {
      if ((i * 7 - offset * 3) % 19 === 0) continue; // an occasional absence
      const late = (i - offset) % 9 === 0 ? 55 : 0;
      // 09:10-09:25 IST is 03:40-03:55 UTC
      const checkIn = new Date(day.getTime() + (3 * 60 + 40 + (i % 15) + late) * MINUTE);
      const checkOut = new Date(checkIn.getTime() + (8 * 60 + 20 + ((i - offset) % 50)) * MINUTE);
      rows.push(attendanceDay({ company, employee, person: PEOPLE[i], key: dateKey(offset), checkIn, checkOut }));
      if (offset >= -14 && ["MOVING", "STALE"].includes(PEOPLE[i].live)) {
        const startedAt = new Date(checkIn.getTime() + 60 * MINUTE);
        const expiresAt = new Date(startedAt.getTime() + 120 * MINUTE);
        const stoppedAt = i % 2 ? expiresAt : new Date(startedAt.getTime() + 75 * MINUTE);
        const breadcrumbs = trail(PEOPLE[i].at, startedAt, stoppedAt);
        tracks.push({
          employeeId: employee._id, status: i % 2 ? "EXPIRED" : "STOPPED",
          startedAt, expiresAt, stoppedAt, breadcrumbs, lastLocation: breadcrumbs.at(-1),
          deviceInfo: { userAgent: "Demo device", clientPlatform: "android" },
        });
      }
    }
  }

  const now = Date.now();
  const todayKey = dateKey(0);
  const midnight = new Date(`${todayKey}T00:00:00+05:30`).getTime();
  // Keep today's punches in the past and inside today, whatever time the seed runs.
  const sinceMidnight = Math.max(now - midnight, 4 * MINUTE);
  const ago = (minutes) => new Date(now - Math.min(minutes * MINUTE, sinceMidnight * (minutes / 240)));
  for (const [i, employee] of employees.entries()) {
    const person = PEOPLE[i];
    if (["ON_LEAVE", "ABSENT"].includes(person.live)) continue;
    const checkIn = ago(100 + i * 5);
    const checkOut = person.live === "COMPLETED" ? ago(10) : null;
    const row = attendanceDay({ company, employee, person, key: todayKey, checkIn, checkOut });
    if (person.live === "NO_LOCATION") {
      row.checkInLocation = null;
      row.sessions[0].checkInLocation = null;
    }
    rows.push(row);
    if (!["MOVING", "STALE", "NO_LOCATION"].includes(person.live)) continue;
    const startedAt = ago(60);
    const lastSeen = new Date(now - (person.live === "STALE" ? 25 * MINUTE : 0));
    const breadcrumbs = person.live === "NO_LOCATION" ? [] : trail(person.at, startedAt, lastSeen);
    tracks.push({
      employeeId: employee._id, status: "ACTIVE", startedAt,
      expiresAt: new Date(now + 120 * MINUTE),
      breadcrumbs, lastLocation: breadcrumbs.at(-1) || null,
      deviceInfo: { userAgent: "Demo device", clientPlatform: "android" },
    });
  }
  const saved = await Attendance.create(rows);
  for (const row of saved.filter((r) => r.date === todayKey && !r.checkOut)) {
    row.openSessionId = row.sessions[0]._id;
    await row.save();
  }
  await LiveTrackingSession.insertMany(tracks);
  await LocationException.create({
    companyId: company._id, employeeId: employees[6]._id, workDate: todayKey, type: "OUTSIDE_GEOFENCE",
    location: { latitude: PEOPLE[6].at[0], longitude: PEOPLE[6].at[1], accuracy: 12, address: "Hebbal, Bengaluru" },
    permittedLocation: { label: "Bengaluru HQ", ...OFFICE, radiusMeters: 300 },
    distanceMeters: 7100, message: "Checked in outside the office radius.",
  });
}

/** Past or current leave cannot be requested through the API, so it is inserted. */
async function seedLeaveHistory({ LeaveRequest }, employees) {
  const leave = (i, code, from, to, status, reason) => ({
    employeeId: employees[i]._id, leaveTypeCode: code, fromDate: utcDay(from), toDate: utcDay(to),
    daysCount: to - from + 1, status, reason,
    decision: { decidedAt: utcDay(from - 2), remarks: status === "APPROVED" ? "Approved. Take care." : "Release week, please replan." },
  });
  await LeaveRequest.create([
    leave(3, "CASUAL", 0, 0, "APPROVED", "Family function"),
    leave(2, "SICK", -20, -20, "APPROVED", "Fever"),
    leave(5, "CASUAL", -30, -29, "REJECTED", "Short trip"),
  ]);
}

function apiClient(baseUrl) {
  return async function login(email, password) {
    const send = async (method, path, body, token) => {
      const res = await fetch(`${baseUrl}/api${path}`, {
        method,
        headers: { "Content-Type": "application/json", ...(token && { Authorization: `Bearer ${token}` }) },
        body: body && JSON.stringify(body),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(`${method} ${path} -> ${res.status} ${data.message || ""}`);
      return data;
    };
    const { token } = await send("POST", "/auth/login", { companyCode: process.env.SEED_COMPANY_CODE, email, password });
    return (method, path, body) => send(method, path, body, token);
  };
}

async function seedThroughApi(baseUrl, employees) {
  const failures = [];
  const attempt = async (label, run) => {
    try {
      return await run();
    } catch (error) {
      failures.push(`${label}: ${error.message}`);
      return null;
    }
  };
  const login = apiClient(baseUrl);
  const hr = await login(process.env.SEED_HR_ADMIN_EMAIL, process.env.SEED_HR_ADMIN_PASSWORD);
  const as = (i) => login(employees[i].email, process.env.SEED_EMPLOYEE_PASSWORD);
  const [aarav, diya, rohan, sneha, arjun] = await Promise.all([0, 1, 2, 5, 6].map(as));
  const id = (i) => String(employees[i]._id);

  await attempt("departments", () => hr("POST", "/departments/backfill-from-employees", {}));
  await attempt("department links", () => hr("POST", "/departments/backfill-department-links", {}));
  for (const title of ["Software Engineer", "Sales Executive", "Operations Manager"]) {
    await attempt("designation", () => hr("POST", "/designations", { title, grade: "L3" }));
  }
  for (const [name, projectType, members] of [
    ["Customer Portal", "MANDATE", [0, 1, 2, 3]],
    ["Retail Expansion", "RETAIL", [4, 5, 6, 7]],
  ]) {
    await attempt(`project ${name}`, async () => {
      const { project } = await hr("POST", "/projects", { name, projectType, description: `${name} programme` });
      for (const i of members) {
        await hr("POST", `/projects/${project.id || project._id}/members`, { employeeId: id(i), isPrimary: true });
      }
    });
  }

  const task = (title, assignee, priority, deadlineOffset, projectName) =>
    attempt(`task ${title}`, async () => {
      const { task: created } = await hr("POST", "/tasks", {
        title, assigneeId: id(assignee), priority, projectName,
        description: `${title} for ${projectName}.`,
        deadline: dateKey(deadlineOffset), acceptanceCriteria: ["Reviewed by the lead", "Notes added"],
      });
      return created._id || created.id;
    });
  const approved = await task("Build login screen", 0, "HIGH", 4, "Customer Portal");
  const submitted = await task("Write API documentation", 2, "MEDIUM", 3, "Customer Portal");
  await task("Prepare release checklist", 0, "CRITICAL", 2, "Customer Portal");
  await task("Visit Whitefield retailers", 5, "HIGH", 1, "Retail Expansion");
  await task("Collect dealer feedback", 6, "LOW", 7, "Retail Expansion");
  const finish = async (call, taskId) => {
    await call("POST", `/tasks/${taskId}/start`, {});
    await call("POST", `/tasks/${taskId}/submit`, {
      deliverables: [{ description: "Finished work", links: ["https://example.com/demo"] }],
      submissionNotes: "Ready for review.",
    });
  };
  if (approved) {
    await attempt("task approval", async () => {
      await finish(aarav, approved);
      await hr("POST", `/tasks/${approved}/review`, { decision: "APPROVED", comments: "Great work." });
    });
  }
  if (submitted) await attempt("task submission", () => finish(rohan, submitted));
  await attempt("recognition", () => hr("POST", "/impact-points/recognize", {
    recipientEmployeeId: id(5), points: 10, reason: "Closed three new retailers this week", ruleCode: "MANAGER_RECOGNITION",
  }));

  for (const [i, asset] of [
    { name: "MacBook Pro 14", category: "LAPTOP", manufacturer: "Apple", purchaseCost: 180000, to: 0 },
    { name: "ThinkPad X1", category: "LAPTOP", manufacturer: "Lenovo", purchaseCost: 140000, to: 1 },
    { name: "Galaxy Tab", category: "PHONE_TABLET", manufacturer: "Samsung", purchaseCost: 35000, to: 5 },
    { name: "Dell 27 Monitor", category: "MONITOR", manufacturer: "Dell", purchaseCost: 22000 },
  ].entries()) {
    await attempt(`asset ${asset.name}`, async () => {
      const { to, ...fields } = asset;
      const created = await hr("POST", "/assets", {
        ...fields, assetTag: `AST-${101 + i}`, serialNumber: `SN-DEMO-${101 + i}`, purchaseDate: dateKey(-200), location: "Bengaluru HQ",
      });
      if (to !== undefined) {
        await hr("POST", `/assets/${created.asset._id || created.asset.id}/assign`, { employeeId: id(to), assignedDate: dateKey(-30) });
      }
    });
  }

  const from = nextWorkday(7);
  await attempt("leave request 1", () => aarav("POST", "/employees/me/leave-requests", {
    leaveType: "CASUAL", startDate: dateKey(from), endDate: dateKey(from), reason: "Personal work",
  }));
  await attempt("leave request 2", () => sneha("POST", "/employees/me/leave-requests", {
    leaveType: "EARNED", startDate: dateKey(nextWorkday(14)), endDate: dateKey(nextWorkday(14)), reason: "Family visit",
  }));
  await attempt("remote work request", () => arjun("POST", "/employees/me/attendance/remote-requests", {
    workDate: dateKey(nextWorkday(3)), reason: "Client calls from home",
    location: { label: "Home", address: "Hebbal, Bengaluru", latitude: 13.0358, longitude: 77.597 },
  }));

  await attempt("announcement 1", () => hr("POST", "/announcements", {
    title: "Year-end town hall", body: "Join us on the 30th at 4 PM in the main hall.", priority: "IMPORTANT", audience: "COMPANY", publish: true,
  }));
  await attempt("announcement 2", () => hr("POST", "/announcements", {
    title: "Field teams: share your location", body: "Start location sharing when you begin a client visit.", priority: "NORMAL", audience: "COMPANY", publish: true,
  }));
  await attempt("messages", async () => {
    for (const person of [aarav, diya, hr]) {
      const { rules } = await person("GET", "/conversations/rules");
      await person("POST", "/conversations/rules", { version: rules.version });
    }
    const { conversation } = await aarav("POST", "/conversations", { participantUserId: String(employees[1].userId) });
    const path = `/conversations/${conversation.id || conversation._id}/messages`;
    await aarav("POST", path, { body: "Hi Diya, the login screen is ready for review." });
    await diya("POST", path, { body: "Thanks Aarav, I will check it today." });
    const { conversation: group } = await hr("POST", "/conversations/groups", {
      name: "Field team", memberUserIds: [4, 5, 6].map((i) => String(employees[i].userId)),
    });
    await hr("POST", `/conversations/${group.id || group._id}/messages`, { body: "Please keep location sharing on during client visits." });
  });

  for (const [fullName, position, department, salary] of [
    ["Neha Kapoor", "Backend Developer", "Engineering", 90000],
    ["Sanjay Kumar", "Sales Executive", "Sales", 50000],
  ]) {
    await attempt(`offer ${fullName}`, () => hr("POST", "/offer-letters", {
      candidate: { fullName, email: `${fullName.toLowerCase().replace(" ", ".")}@example.com` },
      position, department, monthlySalary: salary, workLocation: "Bengaluru HQ", employmentType: "Full-time",
      joiningDate: dateKey(30), reportingManager: "Diya Patel",
    }));
  }
  await attempt("payroll", async () => {
    const today = utcDay(0);
    const previous = new Date(Date.UTC(today.getUTCFullYear(), today.getUTCMonth() - 1, 1));
    const { cycle } = await hr("POST", "/payroll/cycles", {
      periodMonth: previous.getUTCMonth() + 1, periodYear: previous.getUTCFullYear(), notes: "Demo payroll",
    });
    await hr("POST", `/payroll/cycles/${cycle._id || cycle.id}/finalize`, {});
  });
  return failures;
}

/** Keeps the demo field staff moving so the map stays live while the API runs. */
function simulateMovement({ LiveTrackingSession }, employees) {
  let step = 20;
  const moving = employees.map((e, i) => ({ employeeId: e._id, person: PEOPLE[i] }));
  const timer = setInterval(async () => {
    step += 1;
    const now = new Date();
    try {
      for (const { employeeId, person } of moving) {
        if (!["MOVING", "STALE", "NO_LOCATION"].includes(person.live)) continue;
        const update = { $set: { expiresAt: new Date(now.getTime() + 120 * MINUTE) } };
        if (person.live === "MOVING") {
          const crumb = point(wander(person.at, step), now);
          update.$set.lastLocation = crumb;
          update.$push = { breadcrumbs: { $each: [crumb], $slice: -50 } };
        }
        // Only demo-device sessions: a session started from a real browser is left alone.
        await LiveTrackingSession.updateOne(
          { employeeId, status: "ACTIVE", "deviceInfo.userAgent": "Demo device" }, update
        );
      }
    } catch (error) {
      console.warn("[demo] movement update skipped:", error.message);
    }
  }, 20_000);
  timer.unref();
}

export async function loadDemoData(baseUrl) {
  assertThrowawayDatabase();
  const company = await Company.findOne({ slug: process.env.SEED_COMPANY_CODE });
  const models = await getCompanyModels(company);
  await models.CompanyHrPolicy.updateMany({}, {
    $set: {
      "locationRules.geofenceEnabled": true,
      "locationRules.geofenceRadiusMeters": 300,
      "locationRules.officeLatitude": OFFICE.latitude,
      "locationRules.officeLongitude": OFFICE.longitude,
      "locationRules.officeName": "Bengaluru HQ",
      "locationRules.officeAddress": "MG Road, Bengaluru",
      "locationRules.outOfRadiusPolicy": "WARN",
    },
  });
  const employees = await seedPeople(models, company);
  await seedAttendance(models, company, employees);
  await seedLeaveHistory(models, employees);
  const failures = await seedThroughApi(baseUrl, employees);
  simulateMovement(models, employees);
  return { employees: employees.length, failures };
}
