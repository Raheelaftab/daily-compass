export default function NotesLoading() {
  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between">
        <div className="h-8 w-24 animate-pulse rounded-md bg-muted" />
        <div className="h-11 w-28 animate-pulse rounded-md bg-muted" />
      </div>
      <div className="space-y-3 rounded-lg border p-3">
        <div className="h-11 animate-pulse rounded-md bg-muted" />
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
          <div className="h-11 animate-pulse rounded-md bg-muted" />
          <div className="h-11 animate-pulse rounded-md bg-muted" />
          <div className="h-11 animate-pulse rounded-md bg-muted" />
          <div className="h-11 animate-pulse rounded-md bg-muted" />
        </div>
      </div>
      <div className="space-y-3">
        <div className="h-28 animate-pulse rounded-lg border bg-muted/40" />
        <div className="h-28 animate-pulse rounded-lg border bg-muted/40" />
      </div>
    </div>
  );
}
