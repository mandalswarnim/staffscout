// Three directions for the landing hero, for comparison only (dev-only routes under /preview).
// Each runs through the same pointer-reactive shader (silk-field.tsx) with its own palette and
// surface. Palettes run from the page background (0) to the deepest accent (4).

export type ConceptId = "silk" | "aurora" | "porcelain";

export type Concept = {
  id: ConceptId;
  letter: string;
  name: string;
  mode: 0 | 1 | 2; // 0 silk folds · 1 aurora ribbons · 2 porcelain refraction
  bg: string;
  palette: [string, string, string, string, string];
  // How much colour sits behind the headline (0 = plain page) and how far the pointer drags it.
  calm: number;
  drag: number;
};

export const CONCEPTS: Record<ConceptId, Concept> = {
  silk: {
    id: "silk",
    letter: "A",
    name: "Organic Silk",
    mode: 0,
    bg: "#F7F3EC",
    // ivory, peach, muted coral, sage, deep sage
    palette: ["#FBF7F1", "#F5D2B8", "#E9977F", "#B4C7A6", "#6E8E68"],
    calm: 0.22,
    drag: 1,
  },
  aurora: {
    id: "aurora",
    letter: "B",
    name: "Forest Aurora",
    mode: 1,
    bg: "#FFFFFF",
    // white, mint, sage, emerald, forest
    palette: ["#FFFFFF", "#D3EEDF", "#A6CDB0", "#3E9A74", "#3B6B3D"],
    calm: 0.16,
    drag: 0.85,
  },
  porcelain: {
    id: "porcelain",
    letter: "C",
    name: "Liquid Porcelain",
    mode: 2,
    bg: "#FBFAF6",
    // porcelain, champagne, soft mint, forest, gold sheen
    palette: ["#FBFAF6", "#EBDDC3", "#CFE8DA", "#3B6B3D", "#F3E6C8"],
    calm: 0.2,
    drag: 0.9,
  },
};

export const CONCEPT_IDS = Object.keys(CONCEPTS) as ConceptId[];
