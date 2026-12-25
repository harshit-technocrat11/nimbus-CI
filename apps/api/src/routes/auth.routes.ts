import { randomBytes, createHash, randomUUID } from "node:crypto";
import { Router } from "express";
import jwt from "jsonwebtoken";
import { prisma } from "@nimbus-ci/db";
import { logger } from "@nimbus-ci/logger";
import { env } from "../config/env.js";
import { requireAuth, SESSION_COOKIE_NAME } from "../middlewares/auth.middleware.js";

import { redisConnection } from "@nimbus-ci/queue";

const router: Router = Router();
const secureCookies = env.NODE_ENV === "production" || env.API_URL.startsWith("https://");
const oauthCookieName = secureCookies ? "__Host-nimbus_oauth" : "nimbus_oauth";
const oauthCookieOptions = { httpOnly: true, secure: secureCookies, sameSite: "lax" as const, path: "/" };
const callbackUrl = `${env.API_URL.replace(/\/api\/?$/, "").replace(/\/$/, "")}/api/auth/github/callback`;

router.get("/auth/github", (req, res) => {
  if (!env.GITHUB_CLIENT_ID) {
    logger.error("GITHUB_CLIENT_ID is not configured in server environment");
    return res.status(500).json({
      message: "GITHUB_CLIENT_ID is not configured in server environment",
    });
  }

  const useDevReturn = Boolean(env.DEV_FRONTEND_URL && req.query.return_origin === env.DEV_FRONTEND_URL);
  const challenge = req.query.challenge;
  if (challenge !== undefined && (typeof challenge !== "string" || !/^[\w-]{43}$/.test(challenge))) {
    return res.sendStatus(400);
  }
  const state = randomUUID();
  res.cookie(oauthCookieName, `${state}:${useDevReturn ? "dev" : "default"}:${challenge ?? ""}`, {
    ...oauthCookieOptions,
    maxAge: 10 * 60 * 1000,
  });
  const githubAuthUrl = new URL("https://github.com/login/oauth/authorize");
  githubAuthUrl.search = new URLSearchParams({
    client_id: env.GITHUB_CLIENT_ID,
    redirect_uri: callbackUrl,
    scope: "read:user,user:email,repo,admin:repo_hook",
    state,
  }).toString();

  logger.info("[OAuth] Initiating GitHub OAuth flow", { callbackUrl });
  res.redirect(githubAuthUrl.toString());
});

// GitHub OAuth Callback
router.get("/auth/github/callback", async (req, res) => {
  const { code, state } = req.query;
  const saved = req.cookies?.[oauthCookieName];
  const [expectedState, mode, challenge] = typeof saved === "string" ? saved.split(":") : [];
  res.clearCookie(oauthCookieName, oauthCookieOptions);
  if (!expectedState || typeof state !== "string" || state !== expectedState) {
    return res.redirect(`${env.FRONTEND_URL}?error=invalid_oauth_state`);
  }
  const frontendUrl = (mode === "dev" && env.DEV_FRONTEND_URL
    ? env.DEV_FRONTEND_URL
    : env.FRONTEND_URL).replace(/\/$/, "");

  if (typeof code !== "string" || !code) {
    logger.error("[OAuth] Callback missing code query parameter");
    return res.redirect(`${frontendUrl}?error=missing_code`);
  }

  logger.info("[OAuth] Callback received with code, exchanging for access token");

  try {
    const tokenRes = await fetch("https://github.com/login/oauth/access_token", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Accept: "application/json",
      },
      body: JSON.stringify({
        client_id: env.GITHUB_CLIENT_ID,
        client_secret: env.GITHUB_CLIENT_SECRET,
        code,
      }),
    });

    const tokenData = (await tokenRes.json()) as {
      access_token?: string;
      token_type?: string;
      scope?: string;
      error?: string;
    };

    if (!tokenData.access_token) {
      logger.error("[OAuth] Failed to obtain GitHub access token");
      return res.redirect(`${frontendUrl}?error=oauth_token_failed`);
    }

    logger.info("[OAuth] Access token obtained, fetching user profile from GitHub");

    const userRes = await fetch("https://api.github.com/user", {
      headers: {
        Authorization: `Bearer ${tokenData.access_token}`,
        "User-Agent": "Nimbus-CI",
      },
    });

    if (!userRes.ok) {
      logger.error("[OAuth] Failed to fetch GitHub user details", { status: userRes.status });
      return res.redirect(`${frontendUrl}?error=github_user_fetch_failed`);
    }

    const ghUser = (await userRes.json()) as {
      id: number;
      login: string;
      avatar_url?: string | null;
      email?: string | null;
    };

    logger.info("[OAuth] Profile retrieved, upserting user in DB", {
      githubUserId: ghUser.id,
      githubUsername: ghUser.login,
    });

    const user = await prisma.user.upsert({
      where: { githubUserId: String(ghUser.id) },
      update: {
        githubUsername: ghUser.login,
        avatarUrl: ghUser.avatar_url ?? null,
        email: ghUser.email ?? null,
      },
      create: {
        githubUserId: String(ghUser.id),
        githubUsername: ghUser.login,
        avatarUrl: ghUser.avatar_url ?? null,
        email: ghUser.email ?? null,
      },
    });

    logger.info("[OAuth] User record ready in DB", { userId: user.id });

    const jwtPayload = {
      id: user.id,
      githubUsername: user.githubUsername,
      avatarUrl: user.avatarUrl,
      email: user.email,
      githubAccessToken: tokenData.access_token,
    };

    const token = jwt.sign(jwtPayload, env.JWT_SECRET, {
      expiresIn: "7d",
    });

    const isSecure = env.NODE_ENV === "production" || env.API_URL.startsWith("https://");

    // A first-party frontend session survives browsers blocking third-party cookies.
    // Only the browser that initiated login holds the matching verifier.
    if (challenge) {
      const ticket = randomBytes(32).toString("base64url");
      await redisConnection.set(`nimbus:login:${ticket}:${challenge}`, token, "EX", 60);
      return res.redirect(`${frontendUrl}/session/finish?ticket=${ticket}`);
    }

    res.cookie(SESSION_COOKIE_NAME, token, {
      httpOnly: true,
      secure: isSecure,
      sameSite: isSecure ? "none" : "lax",
      maxAge: 7 * 24 * 60 * 60 * 1000,
      path: "/",
    });

    logger.info("[OAuth] Login successful, redirecting to repositories", {
      user: user.githubUsername,
      secure: isSecure,
    });

    return res.redirect(`${frontendUrl}/repositories`);
  } catch (error) {
    const errorMsg = error instanceof Error ? error.message : String(error);
    const stack = error instanceof Error ? error.stack : undefined;
    logger.error("[OAuth] Callback exception caught", { error: errorMsg, stack });
    return res.redirect(`${frontendUrl}?error=oauth_callback_failed`);
  }
});


router.post("/auth/exchange", async (req, res) => {
  const { ticket, verifier } = req.body ?? {};
  const valid = (v: unknown) => typeof v === "string" && /^[\w-]{43}$/.test(v);
  if (!valid(ticket) || !valid(verifier)) return res.sendStatus(400);
  const challenge = createHash("sha256").update(verifier).digest("base64url");
  const token = await redisConnection.getdel(`nimbus:login:${ticket}:${challenge}`);
  if (!token) return res.sendStatus(401);
  return res.set("Cache-Control", "no-store").json({ token });
});

router.get("/auth/me", requireAuth, (req, res) => {
  const { id, githubUsername, avatarUrl } = req.user!;
  return res.set("Cache-Control", "no-store").json({ user: { id, githubUsername, avatarUrl } });
});

//  Logout
router.post("/auth/logout", (req, res) => {
  const isSecure = env.NODE_ENV === "production" || env.API_URL.startsWith("https://");
  res.clearCookie(SESSION_COOKIE_NAME, {
    httpOnly: true,
    secure: isSecure,
    sameSite: isSecure ? "none" : "lax",
    path: "/",
  });

  return res.json({ message: "Logged out successfully" });
});

export default router;
