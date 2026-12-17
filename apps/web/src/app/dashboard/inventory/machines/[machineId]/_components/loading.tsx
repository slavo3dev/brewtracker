export default function MachineDetailsLoading() {
  return (
    <main
      aria-busy="true"
      aria-label="Loading machine details"
      className="mx-auto max-w-screen-2xl space-y-6 px-6 py-10"
    >
      <div className="h-5 w-32 animate-pulse rounded bg-latte-200" />

      <div className="rounded-2xl border border-latte-200 bg-crema-0 p-6">
        <div className="h-8 w-64 max-w-full animate-pulse rounded bg-latte-200" />

        <div className="mt-3 h-4 w-40 animate-pulse rounded bg-latte-200" />

        <div className="mt-8 grid gap-6 sm:grid-cols-2 lg:grid-cols-4">
          {Array.from({ length: 4 }, (_, index) => (
            <div key={index} className="space-y-2">
              <div className="h-4 w-24 animate-pulse rounded bg-latte-200" />
              <div className="h-5 w-32 animate-pulse rounded bg-latte-200" />
            </div>
          ))}
        </div>
      </div>

      <div className="h-12 animate-pulse rounded-xl bg-latte-200" />

      <div className="rounded-2xl border border-latte-200 bg-crema-0 p-6">
        <div className="h-6 w-48 animate-pulse rounded bg-latte-200" />

        <div className="mt-6 space-y-5">
          {Array.from({ length: 4 }, (_, index) => (
            <div
              key={index}
              className="h-16 animate-pulse rounded-xl bg-latte-100"
            />
          ))}
        </div>
      </div>
    </main>
  );
}