import Link from "next/link";
import { loadQueueItems } from "@/core/queue-items";
import { BatchRunner } from "@/components/batch-runner";

export const dynamic = "force-dynamic";

export default async function BatchPage() {
  const items = (await loadQueueItems()).filter((i) => i.coverLetter && i.openUrl);
  // Highest match first: the best vacancies get your freshest attention.
  items.sort((a, b) => (b.score ?? -1) - (a.score ?? -1));
  return (
    <div>
      <Link href="/queue" className="inline-flex pt-2 text-sm font-medium text-muted">Очередь откликов</Link>
      <BatchRunner items={items.map((i) => ({ id: i.id, title: i.title, company: i.company, score: i.score, scoreMethod: i.scoreMethod, coverLetter: i.coverLetter, openUrl: i.openUrl, source: i.sources[0]?.label ?? "", fitSummary: i.fitSummary }))} />
    </div>
  );
}
