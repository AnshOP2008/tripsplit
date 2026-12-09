import Link from "next/link";
import { Logo } from "@/components/bits";

/** Shared layout for the 404 and error pages: logo, a clear message, and a way back. */
export function StatusPage({
  code,
  title,
  children,
  action,
}: {
  code: string;
  title: string;
  children: React.ReactNode;
  action?: React.ReactNode;
}) {
  return (
    <main
      id="main"
      className="mx-auto flex min-h-[70vh] w-full max-w-md flex-1 flex-col items-center justify-center gap-5 px-6 py-16 text-center"
    >
      <Logo />
      <p
        className="font-heading text-6xl font-extrabold tracking-tight text-primary-foreground [-webkit-text-stroke:2px_var(--foreground)]"
        aria-hidden="true"
      >
        {code}
      </p>
      <h1 className="font-heading text-2xl font-bold">{title}</h1>
      <div className="text-muted-foreground">{children}</div>
      <div className="flex flex-wrap justify-center gap-3">
        {action}
        <Link
          href="/"
          className="inline-flex h-10 items-center rounded-[10px] border-2 border-foreground bg-primary px-4 font-semibold text-primary-foreground shadow-[3px_3px_0_var(--foreground)] focus-visible:outline-2 focus-visible:outline-offset-2"
        >
          Go to home
        </Link>
      </div>
    </main>
  );
}
