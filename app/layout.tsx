import type { Metadata } from "next";
import "./globals.css";

const staleBundleRecoveryScript = `
(function () {
  var storageKey = "invoice-app:stale-bundle-reload";
  var retryWindowMs = 30000;

  function messageFrom(reason) {
    if (!reason) return "";
    if (typeof reason === "string") return reason;
    return String(reason.message || reason.name || reason);
  }

  function isBundleFailure(message) {
    return /ChunkLoadError|Loading chunk [^ ]+ failed|Failed to fetch dynamically imported module|e\[o\].*is not a function|e\[o\].*undefined/i.test(message);
  }

  function recover() {
    try {
      var now = Date.now();
      var lastAttempt = Number(sessionStorage.getItem(storageKey) || "0");
      if (now - lastAttempt < retryWindowMs) return;
      sessionStorage.setItem(storageKey, String(now));

      var url = new URL(window.location.href);
      url.searchParams.set("_bundle", String(now));
      window.location.replace(url.toString());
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
      if (!url.searchParams.has("_bundle")) return;
      url.searchParams.delete("_bundle");
      window.history.replaceState(window.history.state, "", url.toString());
    } catch (_) {}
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
