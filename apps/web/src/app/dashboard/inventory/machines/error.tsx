"use client";

export default function MachinesError({
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  return (
    <main className="mx-auto max-w-6xl px-6 py-10">
      <div
        role="alert"
        className="rounded-2xl border border-latte-200 bg-crema-0 p-8"
      >
        <h1 className="text-xl font-semibold text-espresso-950">
          Unable to load machines
        </h1>

        <p className="mt-2 text-sm text-steam-400">
          Something went wrong while loading the
          machine management module.
        </p>

        <button
          type="button"
          onClick={reset}
          className="mt-5 rounded-full bg-espresso-950 px-5 py-2.5 text-sm text-crema-50"
        >
          Try again
        </button>
      </div>
    </main>
  );
}