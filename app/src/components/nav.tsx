"use client";
import Link from "next/link";
import { usePathname } from "next/navigation";
import clsx from "clsx";
import { Home, Briefcase, Inbox, ListChecks, User, Plug, Settings, Bell } from "lucide-react";

const ITEMS = [
  { href: "/", label: "Главная", icon: Home, mobile: true },
  { href: "/vacancies", label: "Вакансии", icon: Briefcase, mobile: true },
  { href: "/queue", label: "Отклики", icon: Inbox, mobile: true },
  { href: "/tracker", label: "Трекер", icon: ListChecks, mobile: true },
  { href: "/profile", label: "Профиль", icon: User, mobile: false },
  { href: "/sources", label: "Источники", icon: Plug, mobile: false },
  { href: "/activity", label: "События", icon: Bell, mobile: false },
  { href: "/settings", label: "Ещё", desktopLabel: "Настройки", icon: Settings, mobile: true },
];

export function Nav({ queueCount, unread }: { queueCount: number; unread: number }) {
  const path = usePathname();
  const active = (h: string) => (h === "/" ? path === "/" : path.startsWith(h));
  const badge = (h: string) => (h === "/queue" ? queueCount : h === "/activity" ? unread : 0);
  return (
    <>
      <aside className="fixed inset-y-0 left-0 hidden w-60 flex-col border-r border-line bg-surface px-4 py-6 md:flex">
        <Link href="/" className="mb-8 flex items-center gap-2.5 px-2">
          <Logo />
          <span className="display text-[17px] font-bold tracking-tight">Hiredly</span>
        </Link>
        <nav className="flex flex-col gap-0.5">
          {ITEMS.map(({ href, label, desktopLabel, icon: Icon }) => (
            <Link key={href} href={href} className={clsx("flex items-center gap-3 rounded-xl px-3 py-2.5 text-[15px] transition-colors", active(href) ? "bg-accent-soft font-semibold text-accent" : "text-muted hover:bg-sunken hover:text-ink")}>
              <Icon size={18} strokeWidth={active(href) ? 2.4 : 1.8} />{desktopLabel ?? label}
              {badge(href) > 0 && <span className="ml-auto min-w-5 rounded-full bg-accent px-1.5 text-center text-[11px] font-semibold leading-5 text-accent-ink">{badge(href)}</span>}
            </Link>
          ))}
        </nav>
      </aside>

      <nav className="fixed inset-x-3 bottom-[max(.75rem,env(safe-area-inset-bottom))] z-30 md:hidden" aria-label="Основная навигация">
        <div className="grid grid-cols-5 rounded-[22px] border border-line bg-surface/90 p-1.5 shadow-[0_8px_30px_rgba(22,32,42,.12)] backdrop-blur-xl">
          {ITEMS.filter((i) => i.mobile).map(({ href, label, icon: Icon }) => {
            const on = active(href) || (href === "/settings" && ["/profile", "/sources", "/activity", "/settings"].some((p) => path.startsWith(p)));
            return (
              <Link key={href} href={href} className={clsx("relative flex flex-col items-center gap-0.5 rounded-2xl py-1.5 text-[11px] font-medium transition-colors", on ? "bg-accent-soft text-accent" : "text-muted")}>
                <Icon size={21} strokeWidth={on ? 2.4 : 1.8} />{label}
                {badge(href) > 0 && <span className="absolute right-[18%] top-0.5 min-w-4 rounded-full bg-bad px-1 text-center text-[10px] font-bold leading-4 text-white">{badge(href)}</span>}
              </Link>
            );
          })}
        </div>
      </nav>
    </>
  );
}

/** Hiredly mark: a leaf-shaped tick — "you got the job" — on forest green. */
export function HiredlyMark({ size = 30 }: { size?: number }) {
  // Hiredly mark: a dot and an arc — a person who got hired, and a smile.
  return (
    <svg width={size} height={size} viewBox="0 0 64 64" aria-hidden className="shrink-0">
      <rect width="64" height="64" rx="18" fill="#08482D" />
      <circle cx="32" cy="22" r="7" fill="#C8E86B" />
      <path d="M17 36c3 9 9 13 15 13s12-4 15-13" fill="none" stroke="#DAE7C7" strokeWidth="7" strokeLinecap="round" />
    </svg>
  );
}
export const Logo = HiredlyMark;
