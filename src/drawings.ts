import type { Drawing } from "./types.js";
export const drawingTools = [
  "horizontal",
  "vertical",
  "trend",
  "ray",
  "extended",
  "arrow",
  "rectangle",
  "ellipse",
  "fibonacci",
  "measure",
  "text",
] as const;
export const drawingAnchorCount = (type: string) =>
  ["horizontal", "vertical", "text"].includes(type) ? 1 : 2;
export const cloneDrawings = (drawings: readonly Drawing[]): Drawing[] =>
  drawings.map((d) => ({ ...d, points: d.points.map((p) => ({ ...p })) }));
export class DrawingHistory {
  private past: Drawing[][] = [];
  private future: Drawing[][] = [];
  record(before: readonly Drawing[]) {
    this.past.push(cloneDrawings(before));
    if (this.past.length > 100) this.past.shift();
    this.future = [];
  }
  undo(current: readonly Drawing[]): Drawing[] {
    const previous = this.past.pop();
    if (!previous) return cloneDrawings(current);
    this.future.push(cloneDrawings(current));
    return previous;
  }
  redo(current: readonly Drawing[]): Drawing[] {
    const next = this.future.pop();
    if (!next) return cloneDrawings(current);
    this.past.push(cloneDrawings(current));
    return next;
  }
  clear() {
    this.past = [];
    this.future = [];
  }
  get status() {
    return { canUndo: !!this.past.length, canRedo: !!this.future.length };
  }
}
export function distanceToSegment(
  x: number,
  y: number,
  a: { x: number; y: number },
  b: { x: number; y: number },
): number {
  const dx = b.x - a.x,
    dy = b.y - a.y,
    t = Math.max(
      0,
      Math.min(1, ((x - a.x) * dx + (y - a.y) * dy) / (dx * dx + dy * dy || 1)),
    );
  return Math.hypot(x - a.x - t * dx, y - a.y - t * dy);
}
