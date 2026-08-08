import type { Metadata } from "next";
import "./globals.css";

const staleBundleRecoveryScript = `
(function () {
  var storageKey = "invoice-app:stale-bundle-reload";
  var retryWindowMs = 120000;
  var maxAttempts = 3;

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
      if (Number(state.attempts || 0) >= maxAttempts) return;

      state.attempts = Number(state.attempts || 0) + 1;
      sessionStorage.setItem(storageKey, JSON.stringify(state));

      var url = new URL(window.location.href);
      url.searchParams.set("_bundle", String(now));
      var delay = state.attempts === 1 ? 0 : state.attempts === 2 ? 300 : 1000;

      // Do not leave Next.js' generic client exception page visible while the
      // browser replaces an outdated deployment bundle.
      document.documentElement.style.visibility = "hidden";

      window.setTimeout(function () {
        window.stop();
        window.location.replace(url.toString());
      }, delay);
    } catch (_) {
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
      var url = new URL(window.location.href);
      if (url.searchParams.has("_bundle")) {
        url.searchParams.delete("_bundle");
        window.history.replaceState(window.history.state, "", url.toString());
      }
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
