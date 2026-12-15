import type { CargoDefinition } from "../core/types";

export interface CargoVisualSpec {
  primaryHex: string;
  accentHex: string;
  tagBadge: string;
}

const ID_PALETTE: Record<string, { primaryHex: string; accentHex: string }> = {
  grain_bag: { primaryHex: "#c9a66b", accentHex: "#8c6239" },
  bamboo_scrolls: { primaryHex: "#d7c49e", accentHex: "#7b2d26" },
  shangyang_fangsheng: { primaryHex: "#2e2b29", accentHex: "#d4af37" },
  wood_crate: { primaryHex: "#8d5b34", accentHex: "#54341c" },
  bronze_ding: { primaryHex: "#2e6f63", accentHex: "#d4af37" },
  salt_jar: { primaryHex: "#e6dfd5", accentHex: "#b84a39" },
  qin_crossbow_case: { primaryHex: "#4b2c20", accentHex: "#c89b3c" },
  chariot_frame_l: { primaryHex: "#9b2c2c", accentHex: "#e2b857" },
};

export function getCargoVisualSpec(def: CargoDefinition): CargoVisualSpec {
  const base = ID_PALETTE[def.id] ?? { primaryHex: "#6b5b4d", accentHex: "#d4af37" };
  let tagBadge = "";
  if (def.tags.includes("heavy")) {
    tagBadge = "重";
  } else if (def.tags.includes("fragile")) {
    tagBadge = "脆";
  } else if (def.tags.includes("moisture_sensitive")) {
    tagBadge = "防潮";
  } else if (def.tags.includes("relic")) {
    tagBadge = "珍";
  }
  return {
    primaryHex: base.primaryHex,
    accentHex: base.accentHex,
    tagBadge,
  };
}

export function hexToRgba(hex: string, alpha = 1): [number, number, number, number] {
  const clean = hex.replace("#", "");
  const r = parseInt(clean.slice(0, 2), 16) / 255;
  const g = parseInt(clean.slice(2, 4), 16) / 255;
  const b = parseInt(clean.slice(4, 6), 16) / 255;
  return [r, g, b, alpha];
}
