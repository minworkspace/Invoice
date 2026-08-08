import type { Metadata } from "next";
import "./globals.css";

const staleBundleRecoveryScript = `
(function () {
  var storageKey = "invoice-app:stale-bundle-reload";
  var overlayId = "invoice-app-bundle-recovery";
  var retryWindowMs = 120000;
  var maxAttempts = 3;
  var recovering = false;

  function showRecovery(retryExhausted) {
    function render() {
      var host = document.body || document.documentElement;
      if (!host) return;

      var overlay = document.getElementById(overlayId);
      if (!overlay) {
        overlay = document.createElement("div");
        overlay.id = overlayId;
        overlay.setAttribute("role", "status");
        overlay.setAttribute("aria-live", "polite");
        overlay.style.cssText =
          "position:fixed;inset:0;z-index:2147483647;display:flex;align-items:center;" +
          "justify-content:center;padding:24px;background:#f7f8f6;color:#182126;" +
          "font-family:system-ui,-apple-system,BlinkMacSystemFont,'Segoe UI',sans-serif";
        host.appendChild(overlay);
      }

      overlay.innerHTML = retryExhausted
        ? '<div style="max-width:440px;text-align:center"><h1 style="margin:0 0 10px;font-size:22px">Refresh required</h1><p style="margin:0 0 18px;color:#5f6b72;line-height:1.5">The app was updated while this page was open. Reload once to continue with the latest version.</p><button type="button" style="border:0;border-radius:6px;background:#287b80;color:white;padding:11px 18px;font:inherit;font-weight:700;cursor:pointer" onclick="window.location.reload()">Reload app</button></div>'
        : '<div style="text-align:center"><div style="width:30px;height:30px;margin:0 auto 14px;border:3px solid #d8e0e2;border-top-color:#287b80;border-radius:50%;animation:invoice-app-spin .8s linear infinite"></div><p style="margin:0;font-weight:700">Updating app...</p><p style="margin:6px 0 0;color:#5f6b72;font-size:14px">This should only take a moment.</p><style>@keyframes invoice-app-spin{to{transform:rotate(360deg)}}</style></div>';
    }

    if (document.body) render();
    else document.addEventListener("DOMContentLoaded", render, { once: true });
  }

  function clearRecovery() {
    var overlay = document.getElementById(overlayId);
    if (overlay) overlay.remove();
  }

  function messageFrom(reason) {
    if (!reason) return "";
    if (typeof reason === "string") return reason;
    return String(reason.message || reason.name || reason);
  }

  function isBundleFailure(message) {
    return /ChunkLoadError|Loading chunk [^ ]+ failed|Failed to fetch dynamically imported module|e\\[o\\].*(?:is not a function|undefined)/i.test(message);
  }

  function recover() {
    try {
      if (recovering) return;
      recovering = true;

      var now = Date.now();
      var state;
      try {
        state = JSON.parse(sessionStorage.getItem(storageKey) || "null");
      } catch (_) {
        state = null;
      }

      if (!state || now - Number(state.startedAt || 0) > retryWindowMs) {
        state = { startedAt: now, attempts: 0 };
      }
      if (Number(state.attempts || 0) >= maxAttempts) {
        showRecovery(true);
        recovering = false;
        return;
      }

      state.attempts = Number(state.attempts || 0) + 1;
      sessionStorage.setItem(storageKey, JSON.stringify(state));
      showRecovery(false);

      var url = new URL(window.location.href);
      url.searchParams.set("_bundle", String(now));
      var delay = state.attempts === 1 ? 0 : state.attempts === 2 ? 300 : 1000;

      window.setTimeout(function () {
        window.stop();
        window.location.replace(url.toString());
      }, delay);
    } catch (_) {
      document.documentElement.style.visibility = "visible";
      window.location.reload();
    }
  }

  window.addEventListener("error", function (event) {
    var target = event.target;
    var failedAsset = target && (target.src || target.href);
    if (failedAsset && String(failedAsset).indexOf("/_next/static/") !== -1) {
      recover();
      return;
    }

    if (isBundleFailure(messageFrom(event.error) || event.message || "")) recover();
  }, true);

  window.addEventListener("unhandledrejection", function (event) {
    if (isBundleFailure(messageFrom(event.reason))) recover();
  });

  window.addEventListener("load", function () {
    try {
      if (recovering) return;
      var url = new URL(window.location.href);
      if (url.searchParams.has("_bundle")) {
        url.searchParams.delete("_bundle");
        window.history.replaceState(window.history.state, "", url.toString());
      }
      document.documentElement.style.visibility = "visible";
      clearRecovery();
      sessionStorage.removeItem(storageKey);
    } catch (_) {}
  });

  window.addEventListener("pageshow", function (event) {
    if (event.persisted) recover();
  });
})();
`;

export const metadata: Metadata = {
  title: "Invoice App",
  description: "Multi-company invoice, quotation, and receipt generator"
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en">
      <head>
        <script dangerouslySetInnerHTML={{ __html: staleBundleRecoveryScript }} />
      </head>
      <body>{children}</body>
    </html>
  );
}
