"use client";
import Link from "next/link";
import { usePathname } from "next/navigation";
import clsx from "clsx";
import { LayoutDashboard, Briefcase, Inbox, KanbanSquare, User, Plug, Settings, Bell } from "lucide-react";

const ITEMS = [
  { href: "/", label: "Главная", icon: LayoutDashboard, mobile: true },
  { href: "/vacancies", label: "Вакансии", icon: Briefcase, mobile: true },
  { href: "/queue", label: "Очередь", icon: Inbox, mobile: true },
  { href: "/tracker", label: "Трекер", icon: KanbanSquare, mobile: true },
  { href: "/profile", label: "Профиль", icon: User, mobile: false },
  { href: "/sources", label: "Источники", icon: Plug, mobile: false },
  { href: "/activity", label: "События", icon: Bell, mobile: false },
  { href: "/settings", label: "Настройки", icon: Settings, mobile: true },
];

export function Nav({ queueCount, unread }: { queueCount: number; unread: number }) {
  const path = usePathname();
  const active = (h: string) => (h === "/" ? path === "/" : path.startsWith(h));
  const badge = (h: string) => (h === "/queue" && queueCount ? queueCount : h === "/activity" && unread ? unread : 0);
  return (
    <>
      <aside className="fixed inset-y-0 left-0 hidden w-56 flex-col border-r border-line bg-surface p-4 md:flex">
        <div className="mb-6 flex items-center gap-2 px-2 text-sm font-semibold"><span className="grid h-7 w-7 place-items-center rounded-lg bg-accent text-white">J</span>Job Agent</div>
        <nav className="flex flex-col gap-1">
          {ITEMS.map(({ href, label, icon: Icon }) => (
            <Link key={href} href={href} className={clsx("flex items-center gap-3 rounded-xl px-3 py-2 text-sm", active(href) ? "bg-accent-soft font-medium text-accent" : "text-muted hover:text-ink")}>
              <Icon size={17} />{label}
              {badge(href) > 0 && <span className="ml-auto rounded-full bg-accent px-1.5 text-[11px] text-white">{badge(href)}</span>}
            </Link>
          ))}
        </nav>
      </aside>
      <nav className="fixed inset-x-0 bottom-0 z-20 grid grid-cols-5 border-t border-line bg-surface/95 pb-[env(safe-area-inset-bottom)] backdrop-blur md:hidden">
        {ITEMS.filter((i) => i.mobile).map(({ href, label, icon: Icon }) => (
          <Link key={href} href={href} className={clsx("relative flex flex-col items-center gap-0.5 py-2 text-[11px]", active(href) ? "text-accent" : "text-muted")}>
            <Icon size={20} />{label}
            {badge(href) > 0 && <span className="absolute right-[22%] top-1 rounded-full bg-accent px-1 text-[10px] text-white">{badge(href)}</span>}
          </Link>
        ))}
      </nav>
    </>
  );
}
