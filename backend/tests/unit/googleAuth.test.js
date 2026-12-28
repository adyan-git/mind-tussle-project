import express from "express";
import passport from "passport";
import request from "supertest";
import User from "../../models/User.js";

const callbackURL = "https://api.example.com/api/users/google/callback";

describe("Google sign-in", () => {
  let app;

  beforeAll(async () => {
    process.env.GOOGLE_CLIENT_ID = "test-client";
    process.env.GOOGLE_CLIENT_SECRET = "test-secret";
    process.env.GOOGLE_CALLBACK_URL = callbackURL;
    process.env.FRONTEND_URL = "https://app.example.com";

    const { default: userRoutes } = await import("../../routes/userRoutes.js");
    app = express();
    app.use(passport.initialize());
    app.use("/api/users", userRoutes);
  });

  it("sends Google the configured callback URL", async () => {
    const res = await request(app).get("/api/users/google");
    const target = new URL(res.headers.location);

    expect(target.host).toBe("accounts.google.com");
    expect(target.searchParams.get("redirect_uri")).toBe(callbackURL);
  });

  it("returns to the frontend login page when the user cancels", async () => {
    const res = await request(app).get("/api/users/google/callback?error=access_denied");

    expect(res.status).toBe(302);
    expect(res.headers.location).toBe("https://app.example.com/login");
  });

  it("returns to the login page when Google rejects the code", async () => {
    const strategy = passport._strategy("google");
    jest.spyOn(strategy._oauth2, "getOAuthAccessToken").mockImplementation((code, params, done) => done({ statusCode: 400, data: "invalid_grant" }));

    const res = await request(app).get("/api/users/google/callback?code=bad");

    expect(res.status).toBe(302);
    expect(res.headers.location).toBe("https://app.example.com/login");
  });

  it("creates a normal user and hands the frontend a token", async () => {
    const strategy = passport._strategy("google");
    jest.spyOn(strategy._oauth2, "getOAuthAccessToken").mockImplementation((code, params, done) => done(null, "access", "refresh", {}));
    jest.spyOn(strategy, "userProfile").mockImplementation((token, done) => done(null, { displayName: "Asha", emails: [{ value: "asha@example.com" }] }));

    const res = await request(app).get("/api/users/google/callback?code=good");

    expect(res.headers.location).toMatch(/^https:\/\/app\.example\.com\/google-auth\?token=.+\..+\..+/);
    expect((await User.findOne({ email: "asha@example.com" })).role).toBe("user");
    await User.deleteMany({});
  });
});
