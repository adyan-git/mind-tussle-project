import express from "express";
import { debugUserXP, resetUserXP, fixGoogleOAuthUsers } from "../controllers/debugController.js";
import { verifyToken, adminOnly } from "../middleware/auth.js";
import { clearCacheByPattern } from "../middleware/cache.js";

const router = express.Router();

router.get("/user/:userId/xp", verifyToken, adminOnly, debugUserXP);
router.post("/user/:userId/reset-xp", verifyToken, adminOnly, clearCacheByPattern("/api/users"), clearCacheByPattern("/api/dashboard"), resetUserXP);
router.post("/fix-google-users", verifyToken, adminOnly, clearCacheByPattern("/api/users"), clearCacheByPattern("/api/dashboard"), fixGoogleOAuthUsers);

export default router;
