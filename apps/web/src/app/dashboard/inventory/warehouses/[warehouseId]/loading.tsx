export default function WarehouseDetailsLoading() {
  return (
    <main
      aria-busy="true"
      aria-label="Loading warehouse details"
      className="mx-auto max-w-screen-2xl px-6 py-10"
    >
      <div className="animate-pulse space-y-8">
        {/* Breadcrumb */}

        <div className="h-4 w-48 rounded bg-latte-200" />

        {/* Header */}

        <div className="flex items-center justify-between gap-4">
          <div className="space-y-3">
            <div className="h-8 w-64 rounded-lg bg-latte-200" />

            <div className="h-4 w-40 rounded bg-latte-200" />
          </div>

          <div className="h-10 w-32 rounded-full bg-latte-200" />
        </div>

        {/* Tabs */}

        <div className="flex gap-6 overflow-hidden border-b border-latte-200 pb-4">
          {Array.from({
            length: 6,
          }).map((_, index) => (
            <div
              key={index}
              className="h-4 w-20 shrink-0 rounded bg-latte-200"
            />
          ))}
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

        {/* Overview sections */}

        <div className="grid gap-6 lg:grid-cols-2">
          {Array.from({
            length: 4,
          }).map((_, index) => (
            <div
              key={index}
              className="space-y-6 rounded-2xl border border-latte-200 bg-crema-0 p-6"
            >
              <div className="h-5 w-40 rounded bg-latte-200" />

              <div className="grid grid-cols-2 gap-6">
                {Array.from({
                  length: 4,
                }).map((_, fieldIndex) => (
                  <div
                    key={fieldIndex}
                    className="space-y-2"
                  >
                    <div className="h-3 w-20 rounded bg-latte-200" />

                    <div className="h-4 w-full rounded bg-latte-200" />
                  </div>
                ))}
              </div>
            </div>
          ))}
        </div>
      </div>
    </main>
  );
}