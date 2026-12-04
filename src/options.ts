export interface OptionLeg {
  kind: "call" | "put";
  side: "long" | "short";
  strike: number;
  premium: number;
  quantity: number;
}
export interface PayoffPoint {
  spot: number;
  profit: number;
}
export interface PayoffAnalysis {
  points: PayoffPoint[];
  breakEvens: number[];
  netPremium: number;
  maxLoss: number | null;
  maxProfit: number | null;
  upsideSlope: number;
  assumptions: string[];
}
export function validateOptionLegs(legs: readonly OptionLeg[]): OptionLeg[] {
  if (!Array.isArray(legs) || !legs.length || legs.length > 12)
    throw new RangeError("Use 1–12 option legs.");
  return legs.map((l) => {
    if (
      !l ||
      !["call", "put"].includes(l.kind) ||
      !["long", "short"].includes(l.side) ||
      !Number.isFinite(l.strike) ||
      l.strike <= 0 ||
      !Number.isFinite(l.premium) ||
      l.premium < 0 ||
      !Number.isSafeInteger(l.quantity) ||
      l.quantity < 1 ||
      l.quantity > 1000000
    )
      throw new TypeError(
        "Invalid option leg; quantity is underlying units, not lots.",
      );
    return {
      kind: l.kind,
      side: l.side,
      strike: l.strike,
      premium: l.premium,
      quantity: l.quantity,
    };
  });
}
export function expirationProfit(
  legs: readonly OptionLeg[],
  spot: number,
): number {
  if (!Number.isFinite(spot) || spot < 0)
    throw new RangeError("Spot must be finite and nonnegative.");
  return validateOptionLegs(legs).reduce((sum, l) => {
    const intrinsic =
      l.kind === "call"
        ? Math.max(0, spot - l.strike)
        : Math.max(0, l.strike - spot);
    return (
      sum + (l.side === "long" ? 1 : -1) * l.quantity * (intrinsic - l.premium)
    );
  }, 0);
}
/** Exact piecewise-linear terminal payoff on S>=0, not a pre-expiry option valuation. */
export function analyzePayoff(
  input: readonly OptionLeg[],
  range?: { from: number; to: number; steps?: number },
): PayoffAnalysis {
  const legs = validateOptionLegs(input),
    strikes = [...new Set(legs.map((l) => l.strike))].sort((a, b) => a - b),
    evaluate = (spot: number) =>
      legs.reduce(
        (sum, l) =>
          sum +
          (l.side === "long" ? 1 : -1) *
            l.quantity *
            ((l.kind === "call"
              ? Math.max(0, spot - l.strike)
              : Math.max(0, l.strike - spot)) -
              l.premium),
        0,
      ),
    upsideSlope = legs
      .filter((l) => l.kind === "call")
      .reduce((s, l) => s + (l.side === "long" ? 1 : -1) * l.quantity, 0),
    knots = [0, ...strikes],
    breakEvens: number[] = [];
  for (let i = 0; i < knots.length; i++) {
    const x = knots[i],
      y = evaluate(x);
    if (Math.abs(y) < 1e-9) breakEvens.push(x);
    if (i < knots.length - 1) {
      const z = knots[i + 1],
        yy = evaluate(z);
      if (y * yy < 0) breakEvens.push(x - (y * (z - x)) / (yy - y));
    } else if (upsideSlope && y * upsideSlope < 0)
      breakEvens.push(x - y / upsideSlope);
  }
  const extrema = knots.map(evaluate),
    min = Math.min(...extrema),
    max = Math.max(...extrema),
    from = range?.from ?? Math.max(0, strikes[0] * 0.85),
    to = range?.to ?? strikes.at(-1)! * 1.15,
    steps = range?.steps ?? 120;
  if (
    !Number.isFinite(from) ||
    !Number.isFinite(to) ||
    from < 0 ||
    to <= from ||
    !Number.isInteger(steps) ||
    steps < 2 ||
    steps > 2000
  )
    throw new RangeError("Invalid payoff plotting range.");
  const points = Array.from({ length: steps + 1 }, (_, i) => {
    const spot = from + ((to - from) * i) / steps;
    return { spot, profit: evaluate(spot) };
  });
  if (
    points.some((p) => !Number.isFinite(p.profit)) ||
    !Number.isFinite(min) ||
    !Number.isFinite(max)
  )
    throw new RangeError("Payoff numeric overflow.");
  return {
    points,
    breakEvens: [...new Set(breakEvens.map((x) => Number(x.toFixed(8))))],
    netPremium: legs.reduce(
      (s, l) => s + (l.side === "long" ? 1 : -1) * l.premium * l.quantity,
      0,
    ),
    maxLoss: upsideSlope < 0 ? null : Math.max(0, -min),
    maxProfit: upsideSlope > 0 ? null : Math.max(0, max),
    upsideSlope,
    assumptions: [
      "All legs share one expiry. Quantity is underlying units, not exchange lots.",
      "Expiration intrinsic payoff; excludes fees, taxes, slippage, margin and early exercise.",
      "No option-chain feed, implied volatility, Greeks or pre-expiry mark-to-market.",
      "null max loss/profit means unbounded on the upside tail. Break-even intervals are reported by their boundary points.",
    ],
  };
}
