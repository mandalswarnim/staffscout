export const dynamic = "force-dynamic";
export function GET() {
  return Response.json({ ok: true, service: "staffscout", time: new Date().toISOString() });
}
