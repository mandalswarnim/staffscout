import { ATTRIBUTION } from "@/lib/tiles.ts";
import { cn } from "cn";

const OSM = "https://www.openstreetmap.org/copyright";
const link = "text-foreground underline underline-offset-2";

/** The credit on a map, linked to OpenStreetMap's copyright page when the tiles are theirs. */
export function MapCredit() {
  const at = "absolute right-0 bottom-0 bg-background px-1 text-xs";
  return /openstreetmap/i.test(ATTRIBUTION) ? <a className={cn(at, link)} href={OSM} target="_blank" rel="noreferrer">{ATTRIBUTION}</a> : <span className={at}>{ATTRIBUTION}</span>;
}

/** Under every page that lists venues: some of their details come from OpenStreetMap, whose licence (ODbL) asks for this. */
export default function DataCredit() {
  return (
    <p className="mt-8 text-xs leading-6 text-muted-foreground">
      Venue data includes{" "}
      <a className={link} href={OSM} target="_blank" rel="noreferrer">© OpenStreetMap contributors</a>, available under the{" "}
      <a className={link} href="https://opendatacommons.org/licenses/odbl/1-0/" target="_blank" rel="noreferrer">Open Database Licence</a>.
    </p>
  );
}
