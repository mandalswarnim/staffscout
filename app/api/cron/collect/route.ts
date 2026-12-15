import { authorised } from "@/lib/cron.ts";
import { collect, pruneAll } from "@/lib/collect.ts";
import { enrichAll } from "@/lib/enrich.ts";
import { SOURCES, type SourceName } from "@/lib/sources.ts";

// Nightly venue collection, called by Vercel Cron (see vercel.json) with
// `Authorization: Bearer $CRON_SECRET`. One source per call: /api/cron/collect?source=fsa
export const dynamic = "force-dynamic";
export const maxDuration = 60;

export async function GET(req: Request) {
  if (!authorised(req)) return new Response("Unauthorized", { status: 401 });
  const source = new URL(req.url).searchParams.get("source") ?? "";
  try {
    if (source === "prune") return Response.json(await pruneAll());
    if (source === "enrich") return Response.json(await enrichAll());
    if (!(source in SOURCES)) return Response.json({ error: `Unknown source. Use one of: ${Object.keys(SOURCES).join(", ")}, enrich, prune` }, { status: 400 });
    const summary = await collect(source as SourceName);
    console.log("collect", JSON.stringify(summary));
    return Response.json(summary);
  } catch (e) {
    console.error("collect failed", source, (e as Error).message);
    return Response.json({ error: "collect failed" }, { status: 500 });
  }
}
