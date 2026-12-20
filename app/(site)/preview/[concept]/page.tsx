import { notFound } from "next/navigation";
import LandingPreview from "../../../_preview/landing-preview.tsx";
import { CONCEPTS, type ConceptId } from "../../../_preview/concepts.ts";

// Design concepts for the landing hero, for side-by-side comparison. Development only:
// production returns 404, so nothing here ships by accident.
export const dynamic = "force-dynamic";
export const metadata = { title: "StaffScout: concept preview", robots: { index: false, follow: false } };

export default async function Page({ params }: { params: Promise<{ concept: string }> }) {
  if (process.env.NODE_ENV === "production") notFound();
  const { concept } = await params;
  if (!(concept in CONCEPTS)) notFound();
  return <LandingPreview concept={concept as ConceptId} />;
}
