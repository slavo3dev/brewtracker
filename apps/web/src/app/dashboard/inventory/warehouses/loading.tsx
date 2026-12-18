export default function WarehousesLoading() {
  return (
    <main
      aria-busy="true"
      aria-label="Loading warehouses"
      className="mx-auto max-w-screen-2xl px-6 py-10"
    >
      <div className="animate-pulse space-y-8">
        {/* Header */}

        <div className="space-y-3">
          <div className="h-8 w-48 rounded-lg bg-latte-200" />

          <div className="h-4 w-full max-w-md rounded bg-latte-200" />
        </div>

        {/* Statistics */}

        <div className="grid gap-4 sm:grid-cols-3">
          {Array.from({
            length: 3,
          }).map((_, index) => (
            <div
              key={index}
              className="space-y-4 rounded-2xl border border-latte-200 bg-crema-0 p-5"
            >
              <div className="h-4 w-32 rounded bg-latte-200" />

              <div className="h-8 w-16 rounded bg-latte-200" />
            </div>
          ))}
        </div>

        {/* Filters */}

        <div className="flex flex-wrap gap-3">
          <div className="h-10 min-w-48 flex-1 rounded-xl bg-latte-200" />

          <div className="h-10 w-32 rounded-xl bg-latte-200" />

          <div className="h-10 w-32 rounded-xl bg-latte-200" />

          <div className="h-10 w-28 rounded-full bg-latte-200" />
        </div>

        {/* Table */}

        <div className="overflow-hidden rounded-2xl border border-latte-200">
          <div className="h-12 bg-latte-100" />

          <div className="divide-y divide-latte-200">
            {Array.from({
              length: 5,
            }).map((_, index) => (
              <div
                key={index}
                className="grid grid-cols-3 gap-6 px-4 py-5 md:grid-cols-6"
              >
                {Array.from({
                  length: 6,
                }).map((_, cellIndex) => (
                  <div
                    key={cellIndex}
                    className="h-4 rounded bg-latte-200"
                  />
                ))}
              </div>
            ))}
          </div>
        </div>
      </div>
    </main>
  );
}