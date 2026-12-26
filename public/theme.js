// Runs before the first paint so the page never flashes the wrong look. The saved choice wins; otherwise the device's
// own light or dark setting decides. src/lib/useTheme.js changes it later and uses the same key.
(function () {
  var theme = null;
  try { theme = window.localStorage.getItem("dashboard-theme"); } catch { /* storage can be blocked */ }
  if (theme !== "light" && theme !== "dark") theme = window.matchMedia("(prefers-color-scheme: dark)").matches ? "dark" : "light";
  document.documentElement.dataset.theme = theme;
  document.querySelector('meta[name="theme-color"]').content = theme === "dark" ? "#16191c" : "#0f2a31";
})();
