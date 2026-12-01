import crypto from "node:crypto";

const COOKIE_NAME = "csmt_admin_session";
const DEFAULT_SESSION_SECONDS = 7 * 24 * 60 * 60;

function clean(value) {
  return String(value || "").trim();
}

function safeEqual(leftValue, rightValue) {
  const left = Buffer.from(String(leftValue || ""));
  const right = Buffer.from(String(rightValue || ""));
  if (left.length === 0 || left.length !== right.length) return false;
  return crypto.timingSafeEqual(left, right);
}

function parseCookies(header) {
  const cookies = {};
  String(header || "")
    .split(";")
    .forEach((part) => {
      const index = part.indexOf("=");
      if (index < 0) return;
      const key = part.slice(0, index).trim();
      const value = part.slice(index + 1).trim();
      if (!key) return;
      try {
        cookies[key] = decodeURIComponent(value);
      } catch {
        cookies[key] = value;
      }
    });
  return cookies;
}

function signPayload(payload, secret) {
  return crypto.createHmac("sha256", secret).update(payload).digest("base64url");
}

export function createAdminAuth({
  password = "",
  sessionSecret = "",
  secureCookies = false,
  sessionSeconds = DEFAULT_SESSION_SECONDS,
} = {}) {
  const expectedPassword = clean(password);
  const secret = clean(sessionSecret) || crypto.randomBytes(32).toString("hex");
  const configured = Boolean(expectedPassword);

  function createSession() {
    const now = Math.floor(Date.now() / 1000);
    const payload = Buffer.from(
      JSON.stringify({
        iat: now,
        exp: now + sessionSeconds,
        nonce: crypto.randomBytes(12).toString("hex"),
      }),
      "utf8"
    ).toString("base64url");
    return `${payload}.${signPayload(payload, secret)}`;
  }

  function verifySessionToken(token) {
    const [payload, signature, ...rest] = String(token || "").split(".");
    if (!payload || !signature || rest.length > 0) return false;
    const expected = signPayload(payload, secret);
    if (!safeEqual(expected, signature)) return false;

    try {
      const decoded = JSON.parse(Buffer.from(payload, "base64url").toString("utf8"));
      return Number(decoded?.exp || 0) > Math.floor(Date.now() / 1000);
    } catch {
      return false;
    }
  }

  function isAuthenticated(request) {
    if (!configured) return false;
    const cookies = parseCookies(request.headers.cookie);
    return verifySessionToken(cookies[COOKIE_NAME]);
  }

  function passwordMatches(candidate) {
    if (!configured) return false;
    const expectedDigest = crypto.createHash("sha256").update(expectedPassword).digest("hex");
    const candidateDigest = crypto.createHash("sha256").update(String(candidate || "")).digest("hex");
    return safeEqual(expectedDigest, candidateDigest);
  }

  function setSessionCookie(response) {
    const attributes = [
      `${COOKIE_NAME}=${encodeURIComponent(createSession())}`,
      "Path=/",
      "HttpOnly",
      "SameSite=Strict",
      `Max-Age=${sessionSeconds}`,
    ];
    if (secureCookies) attributes.push("Secure");
    response.setHeader("Set-Cookie", attributes.join("; "));
  }

  function clearSessionCookie(response) {
    const attributes = [
      `${COOKIE_NAME}=`,
      "Path=/",
      "HttpOnly",
      "SameSite=Strict",
      "Max-Age=0",
    ];
    if (secureCookies) attributes.push("Secure");
    response.setHeader("Set-Cookie", attributes.join("; "));
  }

  return {
    configured,
    cookieName: COOKIE_NAME,
    isAuthenticated,
    passwordMatches,
    setSessionCookie,
    clearSessionCookie,
  };
}
