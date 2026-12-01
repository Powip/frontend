import { Skeleton } from "@/components/ui/skeleton";

/** Lo que se ve mientras baja una parte de la vista que se carga aparte (`next/dynamic`). */
export default function LazyFallback() {
  return (
    <div className="w-full space-y-3" aria-busy="true" data-testid="lazy-fallback">
      <Skeleton className="h-10 w-full" />
      <Skeleton className="h-40 w-full" />
    </div>
  );
}
