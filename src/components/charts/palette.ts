/**
 * Chart palette (validated with the dataviz validator, light surface #ffffff: lightness, chroma,
 * CVD and normal-vision separation pass; contrast vs surface WARNs for slots 2-4, so every chart
 * ships visible value labels and a table view). Hues are assigned in fixed order, never cycled.
 * Status colours are reserved for state and always come with a text label.
 */
export const SERIES = ["#257de0", "#f47230", "#00b894", "#f2a600", "#ee7fac", "#008a17", "#6a4ce2", "#ec4647"] as const;
export const STATUS = { good: "#0aac23", warning: "#fbb315", serious: "#f18a59", critical: "#dc3c3d" } as const;
export const GRID = "#e6e1d9";
export const AXIS_TEXT = "#5e5a54";
