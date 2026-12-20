import { inbound } from "@/lib/linq-inbound.ts";

export const dynamic = "force-dynamic";
export const maxDuration = 30;

export async function POST(req: Request) {
  return inbound(req);
}
