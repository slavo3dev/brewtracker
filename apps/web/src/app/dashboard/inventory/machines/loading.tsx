export default function MachinesLoading() {
  return (
    <main className="mx-auto max-w-screen-2xl animate-pulse space-y-6 px-6 py-10">
      <div className="h-9 w-48 rounded-lg bg-latte-200" />

      <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">
        {Array.from({ length: 4 }, (_, index) => (
          <div
            key={index}
            className="h-28 rounded-2xl bg-latte-200"
          />
        ))}
      </div>

      <div className="h-12 rounded-xl bg-latte-200" />

      <div className="h-80 rounded-2xl bg-latte-200" />

      <p className="text-sm text-steam-400">
        Loading machines...
      </p>
    </main>
  );
}