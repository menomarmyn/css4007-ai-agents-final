import { NextResponse } from "next/server";
import { db, schema } from "@/db";
import { logActivity } from "@/lib/log";

const MAX = 5 * 1024 * 1024;

export async function POST(req: Request) {
  const form = await req.formData();
  const file = form.get("file");
  if (!(file instanceof File)) return NextResponse.json({ error: "Файл не передан" }, { status: 400 });
  if (file.size > MAX) return NextResponse.json({ error: "Файл больше 5 МБ" }, { status: 400 });
  const buf = Buffer.from(await file.arrayBuffer());
  const name = file.name.toLowerCase();
  let text = "";
  try {
    if (name.endsWith(".pdf") || buf.subarray(0, 4).toString() === "%PDF") {
      const { extractText, getDocumentProxy } = await import("unpdf");
      const pdf = await getDocumentProxy(new Uint8Array(buf));
      text = (await extractText(pdf, { mergePages: true })).text as string;
    } else if (name.endsWith(".docx")) {
      const mammoth = await import("mammoth");
      text = (await mammoth.extractRawText({ buffer: buf })).value;
    } else return NextResponse.json({ error: "Поддерживаются PDF и DOCX" }, { status: 400 });
  } catch (e) {
    return NextResponse.json({ error: `Не удалось прочитать файл: ${(e as Error).message}` }, { status: 400 });
  }
  const [r] = await db.insert(schema.resumes).values({ kind: "original", title: file.name.slice(0, 200), filename: file.name.slice(0, 200), mime: file.type, file: buf, text: text.trim() }).returning({ id: schema.resumes.id });
  await logActivity("profile", `Загружено резюме ${file.name} (${text.length} символов текста)`);
  return NextResponse.json({ ok: true, id: r.id, chars: text.length });
}
