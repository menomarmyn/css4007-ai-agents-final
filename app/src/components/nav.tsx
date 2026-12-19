"use client";
import Link from "next/link";
import { usePathname } from "next/navigation";
import clsx from "clsx";
import { Home, Briefcase, Inbox, ListChecks, User, Plug, Settings, Bell, MessageCircle } from "lucide-react";

const ITEMS = [
  { href: "/", label: "Главная", icon: Home, mobile: true },
  { href: "/vacancies", label: "Вакансии", icon: Briefcase, mobile: true },
  { href: "/chat", label: "Чат", icon: MessageCircle, mobile: true },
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
  const mobile = ITEMS.filter((i) => i.mobile);
  const moreOn = ["/profile", "/sources", "/activity", "/settings"].some((p) => path.startsWith(p));
  const idx = mobile.findIndex((i) => active(i.href) || (i.href === "/settings" && moreOn));
  return (
    <>
      {/* desktop sidebar */}
      <aside className="fixed inset-y-0 left-0 hidden w-64 flex-col px-5 py-7 md:flex">
        <Link href="/" className="mb-9 flex items-center gap-2.5 px-2">
          <Logo size={34} />
          <span className="display text-[22px] font-extrabold tracking-[-0.045em]">Hiredly</span>
        </Link>
        <nav className="flex flex-col gap-1">
          {ITEMS.map(({ href, label, desktopLabel, icon: Icon }) => {
            const on = active(href);
            return (
              <Link key={href} href={href} className={clsx("group flex items-center gap-3 rounded-full px-4 py-2.5 text-[15px] font-medium transition-all", on ? "bg-forest text-[#F5F8EF]" : "text-muted hover:bg-surface hover:text-ink")}>
                <Icon size={18} strokeWidth={on ? 2.4 : 1.9} className={clsx("transition-transform group-hover:scale-110", on && "text-lime")} />{desktopLabel ?? label}
                {badge(href) > 0 && <span className={clsx("ml-auto min-w-5 rounded-full px-1.5 text-center text-[11px] font-bold leading-5", on ? "bg-lime text-forest" : "bg-forest text-[#F5F8EF]")}>{badge(href)}</span>}
              </Link>
            );
          })}
        </nav>
        <p className="hand mt-auto px-3 -rotate-3 text-[22px] leading-tight">работа сама<br />находит тебя</p>
      </aside>

      {/* phone: brand bar */}
      <header className="sticky top-0 z-30 -mb-1 flex items-center justify-between bg-bg/85 px-4 pb-2 pt-[max(.75rem,env(safe-area-inset-top))] backdrop-blur-xl md:hidden">
        <Link href="/" className="flex items-center gap-2"><Logo size={30} /><span className="display text-[20px] font-extrabold tracking-[-0.045em]">Hiredly</span></Link>
        <Link href="/activity" aria-label={unread ? `События, новых: ${unread}` : "События"} className="relative grid h-10 w-10 place-items-center rounded-full border border-line bg-surface active:scale-95">
          <Bell size={18} />
          {unread > 0 && <span className="absolute -right-0.5 -top-0.5 min-w-[18px] rounded-full bg-lime px-1 text-center text-[10px] font-bold leading-[18px] text-forest">{unread > 99 ? "99+" : unread}</span>}
        </Link>
      </header>

      {/* phone: tab bar */}
      <nav className="fixed inset-x-3 bottom-[max(.75rem,env(safe-area-inset-bottom))] z-30 md:hidden" aria-label="Основная навигация">
        <div className="relative grid grid-cols-6 rounded-full bg-forest p-1.5 shadow-[0_14px_34px_-10px_rgba(8,72,45,.55)]">
          {idx >= 0 && <span aria-hidden className="absolute inset-y-1.5 left-1.5 w-[calc((100%-12px)/6)] rounded-full bg-lime transition-transform duration-300 [transition-timing-function:cubic-bezier(.2,.9,.3,1.2)]" style={{ transform: `translateX(${idx * 100}%)` }} />}
          {mobile.map(({ href, label, icon: Icon }, i) => {
            const on = i === idx;
            return (
              <Link key={href} href={href} aria-current={on ? "page" : undefined} className={clsx("relative z-10 flex flex-col items-center gap-0.5 rounded-full py-1.5 text-[10.5px] font-semibold transition-colors", on ? "text-forest" : "text-[#DAE7C7]/75")}>
                <Icon size={20} strokeWidth={on ? 2.5 : 1.9} className={clsx("transition-transform", on && "scale-110")} />{label}
                {badge(href) > 0 && <span className={clsx("absolute right-[14%] top-0 min-w-4 rounded-full px-1 text-center text-[10px] font-bold leading-4", on ? "bg-forest text-lime" : "bg-lime text-forest")}>{badge(href)}</span>}
              </Link>
            );
          })}
        </div>
      </nav>
    </>
  );
}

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
