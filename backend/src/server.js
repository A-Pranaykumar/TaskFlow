import app from "./app.js";

// Use the PORT from the environment (hosting platforms set this), or 5000 locally.
const PORT = process.env.PORT || 5000;

app.listen(PORT, () => {
  console.log(`TaskFlow API running on http://localhost:${PORT}`);
});
