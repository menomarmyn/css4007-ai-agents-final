import { getSettings } from "@/core/state";
import Link from "next/link";
import { Zap } from "lucide-react";
import { PageHeader, Empty } from "@/components/ui";
import { QueueList } from "@/components/queue-list";
import { loadQueueItems } from "@/core/queue-items";

export default async function Queue({ searchParams }: { searchParams: Promise<{ app?: string }> }) {
  const { app } = await searchParams;
  const s = await getSettings();
  const items = await loadQueueItems();
  const pending = items.filter((i) => i.status !== "manual_required");
  const manual = items.filter((i) => i.status === "manual_required");
  return (
    <div>
      <PageHeader title="Отклики" note={items.length ? "письма готовы" : undefined} actions={items.some((i) => i.coverLetter) ? <Link href="/queue/batch" className="btn-primary"><Zap size={16} />Пакетный режим</Link> : undefined} subtitle={`Режим: ${{ manual: "ручной — агент только готовит материалы", confirm: "с подтверждением", auto: "сам откликается — hh и LinkedIn отправляет расширение браузера" }[s.applyMode]}`} />
      {items.length === 0 ? <Empty title="Очередь пуста">Сюда попадают вакансии с баллом от {s.autoQueueMinScore} или добавленные вручную.</Empty> : (
        <QueueList pending={pending} manual={manual} applyMode={s.applyMode} focusId={app} />
      )}
    </div>
  );
}
