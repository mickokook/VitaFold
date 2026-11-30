export const themes = {
  forest: { accent: "#207561", soft: "#e9f2ed" },
  ocean: { accent: "#3b718c", soft: "#e9f1f5" },
  clementine: { accent: "#bd603f", soft: "#f8eee8" },
  plum: { accent: "#785778", soft: "#f2edf3" },
  graphite: { accent: "#3f4b52", soft: "#eef0f1" }
} as const;

export const fontPairs = {
  modern: 'Inter, "Segoe UI", "Microsoft YaHei", sans-serif',
  classic: 'Georgia, "Songti SC", "SimSun", serif',
  readable: 'Arial, "Microsoft YaHei", sans-serif'
} as const;

export const moduleIcons = ["none", "user", "briefcase", "folder", "education", "spark", "award", "text"] as const;
export type ThemeName = keyof typeof themes;
export type FontPair = keyof typeof fontPairs;
