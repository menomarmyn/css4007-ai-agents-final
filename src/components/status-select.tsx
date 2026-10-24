"use client";
import { useTransition } from "react";
import { useRouter } from "next/navigation";
import { changeStatus } from "@/app/actions";

const LABELS: Record<string, string> = {
  awaiting_approval: "Ожидает одобрения", ready: "Готова к подаче", submitted: "Отправлена", manual_required: "Требует ручного завершения",
  response: "Получен ответ", interview: "Собеседование", test_task: "Тестовое задание", offer: "Предложение", rejected: "Отказ", closed: "Вакансия закрыта", archived: "Архив",
};

export function StatusSelect({ id, value }: { id: string; value: string }) {
  const [pend, start] = useTransition();
  const router = useRouter();
  return (
    <select className="input w-auto" value={value} disabled={pend} onChange={(e) => {
      const to = e.target.value;
      if (to === "submitted" && !confirm("Подтвердите: отклик действительно отправлен?")) { e.target.value = value; return; }
      start(async () => { await changeStatus(id, to); router.refresh(); });
    }}>
      {Object.entries(LABELS).map(([k, l]) => <option key={k} value={k}>{l}</option>)}
    </select>
  );
}
