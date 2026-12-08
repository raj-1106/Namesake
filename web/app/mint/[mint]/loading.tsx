import { Skeleton } from "@/components/ui/skeleton";

const BLOCK = "w-full rounded-xl motion-reduce:animate-none";

export default function Loading() {
  return (
    <div className="mx-auto grid max-w-3xl gap-5 md:grid-cols-2">
      <p role="status" className="md:col-span-2">
        Checking this coin...
      </p>
      <Skeleton className={`h-64 md:col-span-2 ${BLOCK}`} />
      <Skeleton className={`h-72 ${BLOCK}`} />
      <Skeleton className={`h-72 ${BLOCK}`} />
      <Skeleton className={`h-40 md:col-span-2 ${BLOCK}`} />
    </div>
  );
}
