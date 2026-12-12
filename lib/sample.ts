import type { JobAd } from "./types.ts";

// Offline fallback so the demo works without keys. Fictional venues.
const d = (daysAgo: number) => new Date(Date.now() - daysAgo * 864e5).toISOString();
export const SAMPLE_ADS: JobAd[] = [
  { id: "s1", title: "Sous Chef", company: "Riverside Grand Hotel", location: "Southwark, London", created: d(1) },
  { id: "s2", title: "Commis Chef", company: "Riverside Grand Hotel", location: "Southwark, London", created: d(2) },
  { id: "s3", title: "Room Attendant", company: "Riverside Grand Hotel", location: "Southwark, London", created: d(2) },
  { id: "s4", title: "Banqueting Waiter", company: "Mayfair Events Collective", location: "Mayfair, London", created: d(0) },
  { id: "s5", title: "Event Staff - Christmas Parties", company: "Mayfair Events Collective", location: "Mayfair, London", created: d(1) },
  { id: "s6", title: "Door Supervisor (SIA)", company: "Shoreditch Nights Group", location: "Shoreditch, London", created: d(3) },
  { id: "s7", title: "Security Officer", company: "Shoreditch Nights Group", location: "Shoreditch, London", created: d(4) },
  { id: "s8", title: "Bartender", company: "The Copper Kettle Bar", location: "Camden, London", created: d(5) },
  { id: "s9", title: "Housekeeper", company: "Kensington Park Suites", location: "Kensington, London", created: d(1) },
  { id: "s10", title: "Housekeeping Supervisor", company: "Kensington Park Suites", location: "Kensington, London", created: d(6) },
  { id: "s11", title: "Chef de Partie", company: "Olive & Ember Kitchen", location: "Soho, London", created: d(2) },
  { id: "s12", title: "Front of House Waiter", company: "Olive & Ember Kitchen", location: "Soho, London", created: d(2) },
];
