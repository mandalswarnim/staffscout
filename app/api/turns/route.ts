// Old landing pages may still poll this endpoint. Never serve shared demo history.
export function GET() {
  return Response.json({ turns: [] }, { headers: { "Cache-Control": "no-store" } });
}
