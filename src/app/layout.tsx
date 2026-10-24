import type { Metadata, Viewport } from "next";
import { cookies } from "next/headers";
import { and, eq, isNull, or, lte, sql } from "drizzle-orm";
import "./globals.css";
import { Nav } from "@/components/nav";
import { db, schema } from "@/db";
import { SESSION_COOKIE, verifySessionToken } from "@/lib/session";
import { SwRegister } from "@/components/sw-register";

export const metadata: Metadata = {
  title: "Job Agent",
  description: "Персональный AI-агент для поиска работы",
  manifest: "/manifest.webmanifest",
  appleWebApp: { capable: true, title: "Job Agent", statusBarStyle: "default" },
  icons: { icon: "/icons/icon-192.png", apple: "/icons/apple-touch-icon.png" },
};
export const viewport: Viewport = { width: "device-width", initialScale: 1, viewportFit: "cover", themeColor: [{ media: "(prefers-color-scheme: light)", color: "#f6f7f9" }, { media: "(prefers-color-scheme: dark)", color: "#0b0f17" }] };
export const dynamic = "force-dynamic";
export const maxDuration = 120;

export default async function RootLayout({ children }: { children: React.ReactNode }) {
  const authed = await verifySessionToken((await cookies()).get(SESSION_COOKIE)?.value);
  let queueCount = 0, unread = 0;
  if (authed) {
    const [q] = await db.select({ n: sql<number>`count(*)::int` }).from(schema.applications)
      .where(and(eq(schema.applications.status, "awaiting_approval"), or(isNull(schema.applications.snoozedUntil), lte(schema.applications.snoozedUntil, new Date()))));
    const [u] = await db.select({ n: sql<number>`count(*)::int` }).from(schema.notifications).where(isNull(schema.notifications.readAt));
    queueCount = q.n; unread = u.n;
  }
  return (
    <html lang="ru">
      <body>
        <SwRegister />
        {authed ? (
          <>
            <Nav queueCount={queueCount} unread={unread} />
            <main className="mx-auto max-w-6xl px-4 pb-28 pt-[max(1.25rem,env(safe-area-inset-top))] md:ml-56 md:px-8 md:pb-10">{children}</main>
          </>
        ) : children}
      </body>
    </html>
  );
}
