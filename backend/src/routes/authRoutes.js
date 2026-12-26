import { Router } from "express";
import {
  getCurrentUser,
  getLoginNonce,
  signInWithGoogle,
  signOut,
} from "../controllers/authController.js";
import { requireUser } from "../middleware/requireUser.js";

// Mounted at /api/auth in app.js.
const router = Router();

router.get("/nonce", getLoginNonce);
router.post("/google", signInWithGoogle);
router.get("/me", requireUser, getCurrentUser);
router.post("/logout", signOut);

export default router;
