import React from "react";
import { createRoot } from "react-dom/client";
import App from "./App.jsx";
import "./styles.css";

createRoot(document.getElementById("root")).render(
  <React.StrictMode>
    <App />
  </React.StrictMode>
);

// ---- version check that does not depend on the service worker ----
// On every launch and every return to the foreground, ask the server which build is current.
// If it differs from this bundle, wipe the caches and reload (or offer a tap if the user is typing).
const typingNow = () => {
  const el = document.activeElement;
  return el && (el.tagName === "INPUT" || el.tagName === "TEXTAREA");
};
async function ensureLatest() {
  try {
    const r = await fetch("/api/version", { cache: "no-store" });
    if (!r.ok) return;
    const { version } = await r.json();
    if (!version || version === "dev" || version === __APP_VERSION__) return;
    // avoid a reload loop if, for some reason, the new bundle still can't be fetched
    const key = "meds:forced-update";
    if (sessionStorage.getItem(key) === version) return;
    sessionStorage.setItem(key, version);
    if ("caches" in window) {
      const keys = await caches.keys();
      await Promise.all(keys.map((k) => caches.delete(k)));
    }
    await fetch("/", { cache: "reload" }).catch(() => {}); // refresh the HTTP cache entry for the page
    if (typingNow()) window.__showUpdateBar?.();
    else window.location.reload();
  } catch {
    /* offline or server down — try again next time */
  }
}
window.addEventListener("load", ensureLatest);
document.addEventListener("visibilitychange", () => document.visibilityState === "visible" && ensureLatest());

// ---- keep the installed app up to date ----
// A new build ships a new service worker. When it has installed, reload immediately if the user
// isn't typing; otherwise show a small "update ready" bar they can tap.
if ("serviceWorker" in navigator && import.meta.env.PROD) {
  const showUpdateBar = () => {
    if (document.getElementById("update-bar")) return;
    window.__showUpdateBar = showUpdateBar;
    const bar = document.createElement("button");
    bar.id = "update-bar";
    bar.textContent = "New version ready — tap to refresh";
    Object.assign(bar.style, {
      position: "fixed", left: "50%", top: "10px", transform: "translateX(-50%)", zIndex: 1000,
      background: "var(--accent)", color: "#101113", border: "none", borderRadius: "999px",
      padding: "10px 16px", fontWeight: "800", fontSize: "13px", boxShadow: "0 8px 24px rgba(0,0,0,0.5)",
    });
    bar.onclick = () => window.location.reload();
    document.body.appendChild(bar);
  };
  const typing = () => {
    const el = document.activeElement;
    return el && (el.tagName === "INPUT" || el.tagName === "TEXTAREA");
  };
  let reloading = false;
  navigator.serviceWorker.addEventListener("controllerchange", () => {
    if (reloading) return;
    reloading = true;
    if (typing()) showUpdateBar();
    else window.location.reload();
  });
  window.addEventListener("load", () => {
    navigator.serviceWorker
      .register("/sw.js", { updateViaCache: "none" })
      .then((reg) => {
        const check = () => reg.update().catch(() => {});
        document.addEventListener("visibilitychange", () => document.visibilityState === "visible" && check());
        setInterval(check, 30 * 60 * 1000);
        reg.addEventListener("updatefound", () => {
          const nw = reg.installing;
          nw?.addEventListener("statechange", () => {
            if (nw.state === "installed" && navigator.serviceWorker.controller) nw.postMessage("skipWaiting");
          });
        });
      })
      .catch(() => {});
  });
}
