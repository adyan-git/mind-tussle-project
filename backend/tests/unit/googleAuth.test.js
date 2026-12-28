import express from "express";
import passport from "passport";
import request from "supertest";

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
});
