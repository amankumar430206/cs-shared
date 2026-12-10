import type { CabLocation, CabPickRequest, CabPickRequestLocation } from "./useCabs";

// Copied from cs-web lib/cabPlan.ts — keep in sync.
// The advertiser's cab plan: for each place, how many cabs, which ones they chose by hand and which they sent away.
// Pure logic, no React, so the rules (counts, the overall cap, swapping) live in one testable place.

export interface PlanItem {
  key: string;
  /** The partner whose vehicles these are: a place's vehicles never mix fleets. Null on legacy rows. */
  fleetId: string | null;
  city: string;
  state: string;
  count: number;
  fixedIds: string[];
  excludeIds: string[];
}

export type Plan = Record<string, PlanItem>;

type Place = Pick<CabLocation, "city" | "state"> & { fleetId?: string | null };

export const placeKey = (loc: Place) => `${loc.state}|${loc.city}|${loc.fleetId ?? ""}`.toLowerCase();

/**
 * "A", "B", … for places that appear once per fleet (two partners in Pune), so the
 * groups can be told apart without naming the partner; places with one fleet get none.
 * Letters follow fleetId order, so they stay put while the list is re-sorted.
 */
export function fleetLetters(locations: (Place & { area?: string | null })[]): Map<string, string> {
  const byPlace = new Map<string, string[]>();
  for (const loc of locations) {
    if (!loc.fleetId) continue;
    const place = `${loc.state}|${loc.city}|${loc.area ?? ""}`.toLowerCase();
    byPlace.set(place, [...(byPlace.get(place) ?? []), loc.fleetId]);
  }
  const letters = new Map<string, string>();
  for (const loc of locations) {
    const fleets = byPlace.get(`${loc.state}|${loc.city}|${loc.area ?? ""}`.toLowerCase());
    if (!loc.fleetId || !fleets || fleets.length < 2) continue;
    const index = [...fleets].sort().indexOf(loc.fleetId);
    letters.set(placeKey(loc), String.fromCharCode(65 + (index % 26)));
  }
  return letters;
}

const without = (plan: Plan, key: string): Plan => Object.fromEntries(Object.entries(plan).filter(([k]) => k !== key));

const entry = (plan: Plan, loc: Place): PlanItem =>
  plan[placeKey(loc)] ?? { key: placeKey(loc), fleetId: loc.fleetId ?? null, city: loc.city, state: loc.state, count: 0, fixedIds: [], excludeIds: [] };

export { without as withoutPlace };

export const planTotal = (plan: Plan) => Object.values(plan).reduce((sum, p) => sum + p.count, 0);

/** Sets one place's count, never above what the place has, never past the overall cap, and never below the cabs already chosen by hand. */
export function withCount(plan: Plan, loc: CabLocation, wanted: number, capacity: number): Plan {
  const key = placeKey(loc);
  const current = plan[key];
  const others = planTotal(plan) - (current?.count ?? 0);
  const floor = current?.fixedIds.length ?? 0;
  const count = Math.max(floor, Math.min(wanted, loc.cabCount, capacity - others));
  if (count <= 0) return without(plan, key);
  return { ...plan, [key]: { ...entry(plan, loc), count } };
}

/** Chooses (or un-chooses) one specific cab in a place. Choosing raises the count if needed. */
export function withFixed(plan: Plan, loc: CabLocation, cabId: string, capacity: number): Plan {
  const key = placeKey(loc);
  const current = plan[key];
  const fixed = current?.fixedIds ?? [];
  if (fixed.includes(cabId)) {
    return { ...plan, [key]: { ...current!, fixedIds: fixed.filter((id) => id !== cabId) } };
  }
  const others = planTotal(plan) - (current?.count ?? 0);
  const nextFixed = [...fixed, cabId];
  const count = Math.max(current?.count ?? 0, nextFixed.length);
  if (others + count > capacity) return plan;
  const base = entry(plan, loc);
  return { ...plan, [key]: { ...base, excludeIds: base.excludeIds.filter((id) => id !== cabId), fixedIds: nextFixed, count } };
}

/** Sends one cab away: it is never picked again here. `keepCount` false also drops one from the count (a plain remove). */
export function withoutCab(plan: Plan, placeKeyValue: string, cabId: string, keepCount: boolean): Plan {
  const current = plan[placeKeyValue];
  if (!current) return plan;
  const next: PlanItem = {
    ...current,
    fixedIds: current.fixedIds.filter((id) => id !== cabId),
    excludeIds: current.excludeIds.includes(cabId) ? current.excludeIds : [...current.excludeIds, cabId],
    count: keepCount ? current.count : current.count - 1,
  };
  if (next.count <= 0) return without(plan, placeKeyValue);
  return { ...plan, [placeKeyValue]: next };
}

/** The request cs-api resolves into actual cabs; null while the plan is empty. */
export function planToRequest(plan: Plan, extra: Pick<CabPickRequest, "vehicleType" | "maxPrice" | "live">): CabPickRequest | null {
  const items = Object.values(plan);
  if (items.length === 0) return null;
  const locations: CabPickRequestLocation[] = items.map((p) => ({
    city: p.city,
    state: p.state,
    ...(p.fleetId ? { fleetId: p.fleetId } : {}),
    count: p.count,
    ...(p.fixedIds.length ? { fixedIds: p.fixedIds } : {}),
    ...(p.excludeIds.length ? { excludeIds: p.excludeIds } : {}),
  }));
  return { locations, ...extra };
}
