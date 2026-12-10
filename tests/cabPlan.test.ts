import { describe, expect, it } from "vitest";
import { fleetLetters, placeKey, planToRequest, planTotal, withCount, withFixed, withoutCab, type Plan } from "../src/hooks/cabPlan";
import type { CabLocation } from "../src/hooks/useCabs";

const pune: CabLocation = { fleetId: null, city: "Pune", state: "MH", area: null, screenCount: 5, cabCount: 5, liveCount: 3, vehicleTypeCounts: { CAB: 5 }, coverPhoto: null, minPrice: 100, maxPrice: 300, avgPrice: 200 };
const mumbai: CabLocation = { ...pune, city: "Mumbai", screenCount: 10, cabCount: 10 };

describe("cabPlan", () => {
  it("clamps a count to the place's cabs and to the overall cap", () => {
    expect(planTotal(withCount({}, pune, 99, 50))).toBe(5);
    const plan = withCount({}, mumbai, 8, 10);
    expect(planTotal(withCount(plan, pune, 5, 10))).toBe(10);
  });

  it("drops a place when its count reaches zero", () => {
    const plan = withCount({}, pune, 3, 50);
    expect(withCount(plan, pune, 0, 50)).toEqual({});
  });

  it("never lets the count fall below cabs chosen by hand", () => {
    let plan: Plan = withFixed({}, pune, "a", 50);
    plan = withFixed(plan, pune, "b", 50);
    expect(withCount(plan, pune, 1, 50)[placeKey(pune)].count).toBe(2);
  });

  it("toggling a chosen cab off keeps the count and the cab is not excluded", () => {
    const plan = withFixed(withFixed({}, pune, "a", 50), pune, "a", 50);
    expect(plan[placeKey(pune)]).toMatchObject({ count: 1, fixedIds: [] });
  });

  it("ignores a hand-picked cab that would exceed the cap", () => {
    const plan = withCount({}, mumbai, 10, 10);
    expect(withFixed(plan, pune, "a", 10)).toBe(plan);
  });

  it("swapping excludes the cab and keeps the count; removing also lowers it", () => {
    const plan = withCount({}, pune, 2, 50);
    const key = placeKey(pune);
    expect(withoutCab(plan, key, "x", true)[key]).toMatchObject({ count: 2, excludeIds: ["x"] });
    expect(withoutCab(plan, key, "x", false)[key]).toMatchObject({ count: 1, excludeIds: ["x"] });
    expect(withoutCab(withCount({}, pune, 1, 50), key, "x", false)).toEqual({});
  });

  it("builds the pick request and returns null for an empty plan", () => {
    expect(planToRequest({}, {})).toBeNull();
    const plan = withoutCab(withFixed(withCount({}, pune, 3, 50), pune, "a", 50), placeKey(pune), "b", true);
    expect(planToRequest(plan, { live: true })).toEqual({
      locations: [{ city: "Pune", state: "MH", count: 3, fixedIds: ["a"], excludeIds: ["b"] }],
      live: true,
    });
  });

  it("keeps two fleets in one place apart and letters them", () => {
    const a = { ...pune, fleetId: "a1" };
    const b = { ...pune, fleetId: "b2" };
    expect(placeKey(a)).not.toBe(placeKey(b));
    const plan = withCount(withCount({}, a, 2, 50), b, 3, 50);
    expect(planToRequest(plan, {})?.locations.map((l) => [l.fleetId, l.count])).toEqual([["a1", 2], ["b2", 3]]);
    const letters = fleetLetters([b, a, { ...mumbai, fleetId: "c3" }]);
    expect([letters.get(placeKey(a)), letters.get(placeKey(b)), letters.get(placeKey({ ...mumbai, fleetId: "c3" }))]).toEqual(["A", "B", undefined]);
  });
});
