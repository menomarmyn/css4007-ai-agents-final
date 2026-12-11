"use client";
import { useTransition, type ReactNode } from "react";
import { useRouter } from "next/navigation";

/** Button that runs a server action, optionally asking for confirmation first. */
export function ActionButton({ action, children, className = "btn", confirm: ask, disabled, pendingLabel }: { action: () => Promise<unknown>; children: ReactNode; className?: string; confirm?: string; disabled?: boolean; pendingLabel?: string }) {
  const [pending, start] = useTransition();
  const router = useRouter();
  return (
    <button type="button" className={className} disabled={pending || disabled}
      onClick={() => { if (ask && !window.confirm(ask)) return; start(async () => { try { await action(); } catch (e) { alert((e as Error).message); } router.refresh(); }); }}>
      {pending ? (pendingLabel ?? "…") : children}
    </button>
  );
}
