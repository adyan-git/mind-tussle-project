import "../../middleware/asyncErrors.js";
import express from "express";
import jwt from "jsonwebtoken";
import mongoose from "mongoose";
import request from "supertest";
import userRoutes from "../../routes/userRoutes.js";
import apiRoutes from "../../routes/api.js";
import debugRoutes from "../../routes/debugRoutes.js";
import writtenTestRoutes from "../../routes/writtenTestRoutes.js";
import errorHandler from "../../services/errorHandler.js";
import User from "../../models/User.js";
import Report from "../../models/Report.js";
import WrittenTestReport from "../../models/WrittenTestReport.js";

// Uses import.meta, which Jest cannot parse here.
jest.mock("../../services/aiQuestionGenerator.js", () => ({ SCORE_THRESHOLDS: {}, DIFFICULTY_CONFIG: {} }));

// Saving a report imports these late, after Jest has reset the database connection.
jest.mock("../../models/Quiz.js", () => ({ __esModule: true, default: { findOne: async () => null } }));
jest.mock("../../routes/activityRoutes.js", () => ({ createActivity: async () => {} }));
jest.mock("../../controllers/activityController.js", () => ({ createActivity: async () => {} }));
jest.mock("../../controllers/notificationController.js", () => ({ createNotification: async () => {} }));

const app = express();
app.use(express.json());
app.use("/api/users", userRoutes);
app.use("/api", apiRoutes);
app.use("/api/debug", debugRoutes);
app.use("/api/written-tests", writtenTestRoutes);
app.use(errorHandler);

const as = (user, method, url, body) => request(app)[method](url)
  .set("Authorization", `Bearer ${jwt.sign({ id: user._id, role: user.role }, process.env.JWT_SECRET)}`)
  .send(body);

const report = (username) => ({ username, quizName: "Quiz", testName: "Test", score: 1, total: 1, questions: [] });
const id = new mongoose.Types.ObjectId();

describe("access control", () => {
  let user, other, admin;

  beforeEach(async () => {
    [user, other, admin] = await User.create([
      { name: "Asha", email: "asha@example.com", password: "stored-hash" },
      { name: "Ben", email: "ben@example.com" },
      { name: "Admin", email: "admin@example.com", role: "admin" },
    ]);
  });

  afterEach(() => Promise.all([User, Report, WrittenTestReport].map((model) => model.deleteMany({}))));

  it.each([
    ["get", "/api/users"],
    ["get", "/api/reports"],
    ["get", "/api/written-test-reports"],
    ["post", "/api/migrate/quiz-difficulty"],
    ["get", `/api/debug/user/${id}/xp`],
    ["post", `/api/debug/user/${id}/reset-xp`],
    ["post", "/api/debug/fix-google-users"],
    ["post", "/api/written-tests/create"],
    ["post", `/api/written-tests/${id}/add-question`],
    ["delete", "/api/written-tests/delete/Test?title=x"],
    ["delete", `/api/written-tests/${id}/questions/0`],
  ])("keeps normal users out of %s %s", async (method, url) => {
    expect((await as(user, method, url)).status).toBe(403);
  });

  it("lists users for an admin without password hashes", async () => {
    const res = await as(admin, "get", "/api/users");

    expect(res.status).toBe(200);
    expect(res.text).toContain("asha@example.com");
    expect(res.text).not.toContain("stored-hash");
  });

  it("limits account details and themes to their owner", async () => {
    expect((await as(user, "get", `/api/users/${user._id}`)).status).toBe(200);
    expect((await as(user, "get", `/api/users/${other._id}`)).status).toBe(403);
    expect((await as(user, "post", `/api/users/${user._id}/theme`, { theme: "Default" })).status).toBe(200);
    expect((await as(user, "post", `/api/users/${other._id}/theme`, { theme: "Default" })).status).toBe(403);
  });

  it.each([["reports", Report], ["written-test-reports", WrittenTestReport]])("limits %s to their owner", async (path, Model) => {
    const mine = await Model.create(report("Asha"));
    const theirs = await Model.create(report("Ben"));

    const list = await as(user, "get", `/api/${path}/user?username=Ben`);
    expect(list.text).toContain(String(mine._id));
    expect(list.text).not.toContain(String(theirs._id));

    const removed = { _id: new mongoose.Types.ObjectId(), role: "user" };
    expect((await as(removed, "get", `/api/${path}/user`)).text).not.toContain(String(theirs._id));

    expect((await as(user, "get", `/api/${path}/${theirs._id}`)).status).toBe(403);
    expect((await as(user, "delete", `/api/${path}/${theirs._id}`)).status).toBe(403);
    expect((await as(user, "get", `/api/${path}/${mine._id}`)).status).toBe(200);
    expect((await as(user, "delete", `/api/${path}/${mine._id}`)).status).toBe(200);
    expect((await as(admin, "delete", `/api/${path}/${theirs._id}`)).status).toBe(200);
  });

  describe.each([["reports", Report], ["written-test-reports", WrittenTestReport]])("%s ownership", (path, Model) => {
    const question = { questionText: "Q", options: ["a", "b"], userAnswer: "A", userAnswerText: "a", correctAnswer: "A", correctAnswerText: "a", answerTime: 20 };

    it("follows the account, not the name", async () => {
      const created = await as(user, "post", `/api/${path}`, { ...report("Asha"), questions: [question] });
      expect(created.status).toBe(201);
      const saved = await Model.findOne({ user: user._id });
      const namesake = await User.create({ name: "Asha", email: "asha2@example.com" });

      expect((await as(namesake, "get", `/api/${path}/user`)).text).not.toContain(String(saved._id));
      expect((await as(namesake, "get", `/api/${path}/${saved._id}`)).status).toBe(403);
      expect((await as(namesake, "delete", `/api/${path}/${saved._id}`)).status).toBe(403);

      await as(user, "put", "/api/users/profile", { name: "Asha Rao" });
      expect((await as(user, "get", `/api/${path}/${saved._id}`)).status).toBe(200);
    });

    it("protects old reports that only have a name", async () => {
      const old = await Model.create(report("Asha"));
      const newcomer = await User.create({ _id: mongoose.Types.ObjectId.createFromTime(Date.now() / 1000 + 60), name: "Asha", email: "asha3@example.com" });

      expect((await as(newcomer, "get", `/api/${path}/${old._id}`)).status).toBe(403);
      expect((await as(other, "put", "/api/users/profile", { name: "Asha" })).status).toBe(400);
      expect((await as(other, "get", `/api/${path}/${old._id}`)).status).toBe(403);
      expect((await as(user, "get", `/api/${path}/${old._id}`)).status).toBe(200);
    });

    it("hides an old report when two accounts could own it", async () => {
      const namesake = await User.create({ name: "Asha", email: "asha4@example.com" });
      const old = await Model.create(report("Asha"));

      expect((await as(user, "get", `/api/${path}/${old._id}`)).status).toBe(403);
      expect((await as(namesake, "get", `/api/${path}/${old._id}`)).status).toBe(403);
      expect((await as(admin, "get", `/api/${path}/${old._id}`)).status).toBe(200);
    });
  });

  it("rejects a password login on a Google-only account", async () => {
    const res = await request(app).post("/api/users/login").send({ email: "ben@example.com", password: "anything" });
    expect(res.status).toBe(401);
  });

  it("answers with an error when a handler throws", async () => {
    expect((await as(user, "get", "/api/reports/not-an-id")).status).toBe(500);
  });
});
