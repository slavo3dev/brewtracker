"use client";

type Props = {
  error: Error & {
    digest?: string;
  };
  reset: () => void;
};

export default function WarehousesError({
  reset,
}: Props) {
  return (
    <main className="mx-auto max-w-screen-2xl px-6 py-10">
      <div
        role="alert"
        className="rounded-2xl border border-red-200 bg-crema-0 px-6 py-12 text-center"
      >
        <h2 className="text-xl font-semibold text-espresso-950">
          Unable to load warehouses
        </h2>

        <p className="mx-auto mt-3 max-w-md text-sm text-steam-400">
          Something went wrong while loading
          warehouse information. Please try
          again.
        </p>

        <button
          type="button"
          onClick={reset}
          className="mt-6 rounded-full bg-espresso-950 px-6 py-2.5 text-sm font-medium text-crema-50"
        >
          Try again
        </button>
      </div>
    </main>
  );
}