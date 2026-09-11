export default function BoardLoading() {
  return (
    <main className="mx-auto flex w-full max-w-[90rem] flex-1 flex-col gap-6 p-6">
      <div className="h-8 w-32 animate-pulse rounded-md bg-muted" />
      <div className="grid grid-cols-5 gap-4">
        {Array.from({ length: 5 }).map((_, index) => (
          <div
            key={index}
            className="h-72 animate-pulse rounded-xl bg-muted"
          />
        ))}
      </div>
      <p className="text-sm text-muted-foreground">Loading board…</p>
    </main>
  );
}
