import express from "express";
import jwt from "jsonwebtoken";
import request from "supertest";
import userRoutes from "../../routes/userRoutes.js";
import User from "../../models/User.js";

const app = express();
app.use(express.json());
app.use("/api/users", userRoutes);

const newUser = (overrides) => ({ name: "Test User", password: "test-password-1", ...overrides });
const tokenFor = (user) => jwt.sign({ id: user._id, email: user.email, role: user.role }, process.env.JWT_SECRET);
const updateRole = (actor, body) => request(app)
  .patch("/api/users/update-role")
  .set("Authorization", `Bearer ${tokenFor(actor)}`)
  .send(body);

describe("role security", () => {
  afterEach(() => User.deleteMany({}));

  it("creates a normal user when a public sign-up asks for admin", async () => {
    const res = await request(app).post("/api/users/register").send(newUser({ email: "a@example.com", role: "admin" }));

    expect(res.status).toBe(201);
    expect((await User.findOne({ email: "a@example.com" })).role).toBe("user");
  });

  it("still registers a user when no role is sent", async () => {
    const res = await request(app).post("/api/users/register").send(newUser({ email: "b@example.com" }));

    expect(res.status).toBe(201);
    expect((await User.findOne({ email: "b@example.com" })).role).toBe("user");
  });

  it("stops a normal user from making themselves admin", async () => {
    const user = await User.create(newUser({ email: "c@example.com" }));

    const res = await updateRole(user, { userId: user._id, role: "admin" });

    expect(res.status).toBe(403);
    expect((await User.findById(user._id)).role).toBe("user");
  });

  it("still lets an admin change a user's role", async () => {
    const admin = await User.create(newUser({ email: "d@example.com", role: "admin" }));
    const user = await User.create(newUser({ email: "e@example.com" }));

    const res = await updateRole(admin, { userId: user._id, role: "admin" });

    expect(res.status).toBe(200);
    expect((await User.findById(user._id)).role).toBe("admin");
  });
});
