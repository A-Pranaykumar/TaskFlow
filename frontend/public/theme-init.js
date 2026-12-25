// Applies the saved theme BEFORE the page is drawn,
// so dark-mode users never see a white flash while React loads.
//
// This is a separate file because our security headers (see vercel.json)
// block scripts that are written directly inside index.html.
(function () {
  try {
    const savedTheme = localStorage.getItem("taskflow-theme");
    const prefersDark = window.matchMedia("(prefers-color-scheme: dark)").matches;
    let theme = prefersDark ? "dark" : "light";
    if (savedTheme === "light" || savedTheme === "dark") {
      theme = savedTheme;
    }
    document.documentElement.dataset.theme = theme;
  } catch {
    document.documentElement.dataset.theme = "light";
  }
})();
