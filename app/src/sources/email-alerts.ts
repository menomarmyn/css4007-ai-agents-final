import { createHash } from "node:crypto";
import type { RawVacancy, SourceAdapter } from "./types";
import { SourceError } from "./types";
import { asList, decodeEntities, htmlToText } from "./util";

type Pattern = { source: string; re: RegExp; url: (id: string, m: RegExpMatchArray) => string };

export const LINK_PATTERNS: Pattern[] = [
  { source: "hh", re: /https?:\/\/(?:[a-z]+\.)?((?:hh|headhunter)\.(?:kz|ru|uz|by|ge|az))\/vacancy\/(\d+)/i, url: (id, m) => `https://${m[1].toLowerCase()}/vacancy/${id}` },
  { source: "linkedin", re: /https?:\/\/(?:[a-z]+\.)?linkedin\.com\/(?:comm\/)?jobs\/view\/(?:[^/?\s"'<>]*?-)?(\d{6,})/i, url: (id) => `https://www.linkedin.com/jobs/view/${id}/` },
];

const GENERIC = /^(view( job)?|see (all|more|job)|apply|подробнее|смотреть.*|откликнуться|посмотреть.*|открыть|перейти.*|все вакансии|отписаться|unsubscribe|here|здесь|\d+|new)$/i;

function safeDecode(s: string): string {
  let cur = decodeEntities(s);
  for (let i = 0; i < 3; i++) {
    try { const n = decodeURIComponent(cur); if (n === cur) break; cur = n; } catch { break; }
  }
  return cur;
}

export function matchJobLink(href: string): { source: string; id: string; url: string } | null {
  const h = safeDecode(href);
  for (const p of LINK_PATTERNS) {
    const m = h.match(p.re);
    if (m) { const id = m[m.length - 1]; return { source: p.source, id, url: p.url(id, m) }; }
  }
  return null;
}

type Found = { source: string; id: string; url: string; title?: string; company?: string; location?: string };

/** Extract job links (hh.kz / LinkedIn) with best-effort title/company from an alert email. */
export function extractJobsFromEmail(mail: { subject?: string; text?: string; html?: string; date?: Date | null }): RawVacancy[] {
  const found = new Map<string, Found>();
  const key = (f: { source: string; id: string }) => `${f.source}:${f.id}`;

  if (mail.html) {
    const re = /<a\b[^>]*href\s*=\s*["']([^"']+)["'][^>]*>([\s\S]*?)<\/a>/gi;
    let m: RegExpExecArray | null;
    while ((m = re.exec(mail.html))) {
      const link = matchJobLink(m[1]);
      if (!link) continue;
      const text = htmlToText(m[2]).replace(/\s+/g, " ").trim();
      const prev = found.get(key(link)) ?? { ...link };
      if (text && !GENERIC.test(text) && text.length >= 3 && text.length <= 160 && !prev.title) prev.title = text;
      found.set(key(link), prev);
    }
  }

  const text = mail.text ?? (mail.html ? htmlToText(mail.html) : "");
  const lines = text.split(/\r?\n/).map((l) => l.trim());
  lines.forEach((line, i) => {
    const urls = line.match(/https?:\/\/\S+/g) ?? [];
    for (const u of urls) {
      const link = matchJobLink(u.replace(/[)>\].,]+$/, ""));
      if (!link) continue;
      const block: string[] = [];
      for (let j = i - 1; j >= 0 && block.length < 4; j--) {
        const l = lines[j];
        if (!l) { if (block.length) break; else continue; }
        if (/https?:\/\//.test(l)) break;
        block.unshift(l.replace(/^[•\-*]\s*/, "").replace(/:\s*$/, ""));
      }
      const inline = line.replace(/https?:\/\/\S+/g, "").replace(/[:\-–—\s]+$/, "").trim();
      if (inline && !GENERIC.test(inline) && inline.length > 3 && !/^(view job|смотреть)/i.test(inline)) block.push(inline);
      const filtered = block.filter((b) => !GENERIC.test(b));
      const prev = found.get(key(link)) ?? { ...link };
      if (!prev.title && filtered[0]) prev.title = filtered[0];
      const titleIdx = prev.title ? filtered.indexOf(prev.title) : -1;
      const rest = titleIdx >= 0 ? filtered.slice(titleIdx + 1) : filtered.slice(1);
      if (!prev.company && rest[0]) prev.company = rest[0];
      if (!prev.location && rest[1]) prev.location = rest[1];
      found.set(key(link), prev);
    }
  });

  return [...found.values()].filter((f) => f.title).map((f) => ({
    source: f.source, externalId: f.id, url: f.url, applyUrl: f.url, title: f.title!, company: f.company ?? "",
    location: f.location ?? "",
    description: `Найдено в письме-подписке${mail.subject ? ` «${mail.subject.slice(0, 120)}»` : ""}. Полное описание — по ссылке; можно вставить текст вакансии вручную для точной AI-оценки.`,
    publishedAt: mail.date ?? null,
  }));
}

export const DEFAULT_SENDERS = ["hh.kz", "hh.ru", "headhunter", "linkedin.com"];

export const emailAlertsAdapter: SourceAdapter = {
  key: "email",
  name: "Почтовые подписки (hh.kz автопоиск, LinkedIn Job Alerts)",
  description:
    "Агент читает письма-подписки с вакансиями в вашем ящике по IMAP (только чтение, письма не помечаются прочитанными). Настройте автопоиск на hh.kz и Job Alerts в LinkedIn. Для Gmail нужен «пароль приложения» (при включённой двухэтапной проверке).",
  docsUrl: "https://support.google.com/accounts/answer/185833",
  capabilities: { search: true, apply: false, messages: false },
  applyNote: "Письма дают ссылки на вакансии; отклик завершается на сайте источника.",
  minIntervalMinutes: 15,
  configFields: [
    { key: "host", label: "IMAP-сервер", placeholder: "imap.gmail.com" },
    { key: "port", label: "Порт", type: "number", placeholder: "993" },
    { key: "mailbox", label: "Папка", placeholder: "INBOX" },
    { key: "senders", label: "Отправители (фрагменты адреса)", type: "list", placeholder: DEFAULT_SENDERS.join(", ") },
    { key: "lookbackDays", label: "Глубина первого чтения, дней", type: "number", placeholder: "14" },
  ],
  secretFields: [
    { key: "user", label: "Логин (email)" },
    { key: "password", label: "Пароль приложения", type: "password" },
  ],
  checkConfig: (c, s) => (!c.host ? "Не указан IMAP-сервер" : !s.user || !s.password ? "Нет логина или пароля приложения" : null),
  async search({ config, secret, state, setState }) {
    const { ImapFlow } = await import("imapflow");
    const { simpleParser } = await import("mailparser");
    const client = new ImapFlow({
      host: String(config.host), port: Number(config.port || 993), secure: true,
      auth: { user: secret.user, pass: secret.password }, logger: false, socketTimeout: 60000,
    });
    const senders = (asList(config.senders).length ? asList(config.senders) : DEFAULT_SENDERS).map((s) => s.toLowerCase());
    const mailbox = String(config.mailbox || "INBOX");
    const out: RawVacancy[] = [];
    try {
      await client.connect();
    } catch (e) {
      const msg = (e as { authenticationFailed?: boolean }).authenticationFailed ? "Неверный логин или пароль приложения" : `IMAP: ${(e as Error).message}`;
      throw new SourceError(msg, (e as { authenticationFailed?: boolean }).authenticationFailed ? "auth" : "temporary");
    }
    try {
      const box = await client.mailboxOpen(mailbox, { readOnly: true });
      const uidValidity = String(box.uidValidity);
      let lastUid = state.uidValidity === uidValidity ? Number(state.lastUid || 0) : 0;
      const since = new Date(Date.now() - Number(config.lookbackDays || 14) * 86400000);
      const uids = (lastUid > 0
        ? await client.search({ uid: `${lastUid + 1}:*` }, { uid: true })
        : await client.search({ since }, { uid: true })) || [];
      const todo = uids.filter((u) => u > lastUid).sort((a, b) => a - b).slice(0, 200);
      for (const uid of todo) {
        const msg = await client.fetchOne(String(uid), { envelope: true, source: true }, { uid: true });
        lastUid = Math.max(lastUid, uid);
        if (!msg || !msg.source) continue;
        const from = (msg.envelope?.from ?? []).map((f) => (f.address ?? "").toLowerCase()).join(" ");
        if (!senders.some((s) => from.includes(s))) continue;
        const parsed = await simpleParser(msg.source);
        out.push(...extractJobsFromEmail({ subject: parsed.subject, text: parsed.text, html: typeof parsed.html === "string" ? parsed.html : undefined, date: parsed.date ?? null }));
      }
      await setState({ uidValidity, lastUid });
    } finally {
      await client.logout().catch(() => undefined);
    }
    return out;
  },
};

export function hashId(s: string) {
  return createHash("sha1").update(s).digest("hex").slice(0, 16);
}
