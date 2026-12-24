export const dynamic = "force-dynamic";
// Liveness only: the app is up and answering. It says nothing about the database, and never wakes it;
// see /api/health/ready for that.
export function GET() {
  return Response.json({ ok: true, service: "staffscout", time: new Date().toISOString() });
}
