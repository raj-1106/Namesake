import Link from "next/link";
import { cn } from "cn";
import { buttonVariants } from "@/components/ui/button";

export default function NotFound() {
  return (
    <div className="mx-auto max-w-md space-y-4 text-center">
      <h1 className="poster text-4xl sm:text-6xl">Page not found</h1>
      <p>That page doesn&apos;t exist.</p>
      <Link href="/check" className={cn(buttonVariants(), "h-12 w-full")}>
        Check a coin
      </Link>
    </div>
  );
}
