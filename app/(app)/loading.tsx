export default function AppLoading() {
  return (
    <div className="panel flex min-h-52 items-center justify-center" aria-live="polite" aria-busy="true">
      <div className="text-center">
        <span className="route-loading-spinner mx-auto block" aria-hidden="true" />
        <p className="mt-3 text-sm font-semibold text-ink">Loading...</p>
      </div>
    </div>
  );
}
