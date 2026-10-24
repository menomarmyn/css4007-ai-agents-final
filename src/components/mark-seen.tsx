"use client";
import { useEffect } from "react";
import { markSeen } from "@/app/actions";
export function MarkSeen({ ids }: { ids: string[] }) {
  useEffect(() => { if (ids.length) { const t = setTimeout(() => void markSeen(ids), 2500); return () => clearTimeout(t); } }, [ids]);
  return null;
}
