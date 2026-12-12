import type { Metadata, Viewport } from "next";
import { cookies } from "next/headers";
import { and, eq, isNull, or, lte, sql } from "drizzle-orm";
import "@fontsource-variable/inter";
import "@fontsource-variable/inter-tight";
import "@fontsource-variable/caveat";
import "./globals.css";
import { Nav } from "@/components/nav";
import { db, schema } from "@/db";
import { SESSION_COOKIE, verifySessionToken } from "@/lib/session";
import { SwRegister } from "@/components/sw-register";

export const metadata: Metadata = {
  title: "Hiredly",
  description: "Персональный AI-агент для поиска работы",
  manifest: "/manifest.webmanifest",
  appleWebApp: { capable: true, title: "Hiredly", statusBarStyle: "default" },
  icons: { icon: [{ url: "/icons/icon.svg", type: "image/svg+xml" }, { url: "/icons/icon-192.png", sizes: "192x192" }], apple: "/icons/apple-touch-icon.png" },
};
export const viewport: Viewport = { width: "device-width", initialScale: 1, viewportFit: "cover", themeColor: [{ media: "(prefers-color-scheme: light)", color: "#F5F8EF" }, { media: "(prefers-color-scheme: dark)", color: "#0B140F" }] };
export const dynamic = "force-dynamic";
export const maxDuration = 300;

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
            <div className="md:pl-60"><main className="mx-auto max-w-5xl px-4 pb-32 pt-[max(1rem,env(safe-area-inset-top))] md:px-10 md:pb-12 md:pt-8">{children}</main></div>
          </>
        ) : children}
      </body>
    </html>
  );
}
