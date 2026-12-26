const READING_METHODS = ["GET", "HEAD", "OPTIONS"];

// Protects against "cross-site request forgery": another website that makes the browser
// of a signed-in user send a request to us.
//
// Our frontend adds a special header to every change. Another website can't do that,
// because the browser first asks our API for permission, and only the addresses in
// CLIENT_URL get it (see cors in app.js). The SameSite cookie is a second protection.
export function csrfProtection(req, res, next) {
  const isReading = READING_METHODS.includes(req.method);
  if (!isReading && req.get("X-TaskFlow-Request") !== "1") {
    return res.status(403).json({
      success: false,
      message: "This request did not come from the TaskFlow website",
    });
  }
  next();
}
