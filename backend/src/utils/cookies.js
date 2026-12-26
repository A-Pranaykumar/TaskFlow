// The two cookies of the login. JavaScript in the browser can't read them (HttpOnly).
export const SESSION_COOKIE = "taskflow_session";
export const NONCE_COOKIE = "taskflow_login_nonce";

// In production the names start with "__Host-". Browsers only accept such a cookie over
// HTTPS and never share it with another subdomain. Local development uses plain HTTP.
function getFullName(app, name) {
  return app.locals.isProduction ? `__Host-${name}` : name;
}

function getCookieOptions(app) {
  return {
    httpOnly: true,
    secure: app.locals.isProduction,
    // Browsers never send the cookie with requests that another website starts.
    sameSite: "strict",
    path: "/",
  };
}

// Returns the value of a cookie, or null.
export function readCookie(req, name) {
  const fullName = getFullName(req.app, name);

  // The header looks like "name=value; other=value".
  for (const part of (req.headers.cookie || "").split(";")) {
    const [cookieName, value] = part.trim().split("=");
    if (cookieName === fullName && value) {
      return value;
    }
  }
  return null;
}

// lifetime: in milliseconds.
export function setCookie(res, name, value, lifetime) {
  res.cookie(getFullName(res.app, name), value, {
    ...getCookieOptions(res.app),
    maxAge: lifetime,
  });
}

export function clearCookie(res, name) {
  res.clearCookie(getFullName(res.app, name), getCookieOptions(res.app));
}
