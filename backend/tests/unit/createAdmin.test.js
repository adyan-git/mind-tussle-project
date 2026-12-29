import { spawn } from "child_process";
import bcrypt from "bcryptjs";
import mongoose from "mongoose";
import User from "../../models/User.js";

const password = "first-admin-pass";
const details = ["Site Admin", "Admin@Example.com", password, password];

const testUri = () => {
  const { host, port, name } = mongoose.connection;
  return `mongodb://${host}:${port}/${name}`;
};

const runScript = (answers, uri = testUri(), env = {}) => new Promise((resolve) => {
  const pending = uri ? [uri, ...answers] : [...answers];
  const child = spawn(process.execPath, ["scripts/createAdmin.js"], { env: { ...process.env, ...env } });
  let output = "";
  let seen = 0;

  const onData = (chunk) => {
    output += chunk;
    const prompts = output.match(/(URI|name|email|password|characters\))[^\n:]*: /gi) || [];
    while (seen < prompts.length && pending.length) {
      seen += 1;
      child.stdin.write(`${pending.shift()}\n`);
    }
  };

  child.stdout.on("data", onData);
  child.stderr.on("data", onData);
  child.on("close", (code) => resolve({ code, output }));
});

describe("createAdmin script", () => {
  afterEach(() => User.deleteMany({}));

  it("creates the first admin without printing the password", async () => {
    const { code, output } = await runScript(details);
    const admin = await User.findOne({ email: "admin@example.com" });

    expect(code).toBe(0);
    expect(admin.role).toBe("admin");
    expect(await bcrypt.compare(password, admin.password)).toBe(true);
    expect(output).not.toContain(password);
    expect(output).not.toContain("mongodb://");
  }, 20000);

  it("takes the connection string from ADMIN_DB_URI without asking for it", async () => {
    const { code, output } = await runScript(details, null, { ADMIN_DB_URI: testUri() });

    expect(code).toBe(0);
    expect(await User.countDocuments({ role: "admin" })).toBe(1);
    expect(output).not.toContain("mongodb://");
  }, 20000);

  it("refuses to run once an admin exists", async () => {
    await User.create({ name: "Existing", email: "existing@example.com", role: "admin" });

    const { code } = await runScript(details);

    expect(code).toBe(1);
    expect(await User.countDocuments()).toBe(1);
  }, 20000);

  it("leaves an existing account with the same email untouched", async () => {
    const user = await User.create({ name: "Player", email: "admin@example.com", password: "old-hash" });

    const { code } = await runScript(details);
    const after = await User.findById(user._id);

    expect(code).toBe(1);
    expect(after.toObject()).toEqual(user.toObject());
  }, 20000);

  it("hides credentials when the connection string is invalid", async () => {
    const { code, output } = await runScript([], "mongodb://dbuser:db@pass@bad host/app");

    expect(code).toBe(1);
    expect(output).toContain("No admin created");
    expect(output).not.toMatch(/dbuser|pass@/);
  }, 20000);

  it("rejects a mismatched password", async () => {
    const { code } = await runScript([...details.slice(0, 3), "something-else"]);

    expect(code).toBe(1);
    expect(await User.countDocuments()).toBe(0);
  }, 20000);
});
