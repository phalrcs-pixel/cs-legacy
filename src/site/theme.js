import { useState } from "react";

// Dark unless this visitor picked light. The choice stays on their device.
const KEY = "cs-legacy-theme";
const read = () => { try { return localStorage.getItem(KEY) === "light" ? "light" : "dark"; } catch { return "dark"; } };
const apply = (theme) => { document.documentElement.dataset.theme = theme; };
apply(read());

export function useTheme() {
  const [theme, setTheme] = useState(read);
  const next = theme === "light" ? "dark" : "light";
  return { next, switchTheme() { setTheme(next); apply(next); try { localStorage.setItem(KEY, next); } catch { /* Private browsing: it lasts for this visit. */ } } };
}
