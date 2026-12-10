import { keepPreviousData, useQuery } from "@tanstack/react-query";
import { apiGetPaginated, apiPost } from "../api/client";
import { getAccessToken, useHasSession } from "../api/session";
import type { DiscoveryScreen, TransitVehicleType } from "../types/screens";

// Transit Media shown by place — copied from cs-web hooks/useCabs.ts, keep in sync.
// cs-api: GET /screens/transit-locations and POST /screens/transit-picks.
// (Type names still say "Cab" from before Transit Media; they cover every vehicle type.)

export interface CabLocation {
  /** The partner whose vehicles these are (no name is shared). Each fleet in a place is its own row. */
  fleetId: string | null;
  city: string;
  state: string;
  /** Set only when grouped by area within a city. */
  area: string | null;
  /** Transit screens bookable now. */
  screenCount: number;
  /** Same as screenCount (the pre-Transit-Media name). */
  cabCount: number;
  liveCount: number;
  /** How many of the place's vehicles are of each type; only types present are listed. */
  vehicleTypeCounts: Partial<Record<TransitVehicleType, number>>;
  /** A real photo of one of the place's vehicles; null when none has been uploaded. */
  coverPhoto: { downloadUrl: string; thumbUrl: string | null; previewUrl: string | null } | null;
  minPrice: number;
  maxPrice: number;
  avgPrice: number;
}

export interface CabLocationFilters {
  /** One fleet group's rows only (e.g. its areas). */
  fleetId?: string;
  /** One vehicle type or several, comma-separated; empty = every vehicle type. */
  vehicleType?: string;
  search?: string;
  state?: string;
  city?: string;
  maxPrice?: number;
  live?: boolean;
  sort?: "count" | "price" | "name";
  groupBy?: "city" | "area";
}

export function useCabLocationsQuery(filters: CabLocationFilters, page = 1, limit = 12, enabled = true) {
  const hasToken = useHasSession();
  return useQuery({
    queryKey: ["cabs", "locations", filters, page, limit],
    queryFn: () => {
      const query = new URLSearchParams({ page: String(page), limit: String(limit) });
      for (const [key, value] of Object.entries(filters)) {
        if (value === undefined || value === "" || value === false) continue;
        query.set(key, String(value));
      }
      return apiGetPaginated<CabLocation>(`/screens/transit-locations?${query.toString()}`, getAccessToken());
    },
    placeholderData: keepPreviousData,
    enabled: hasToken && enabled,
  });
}

export interface CabPickRequestLocation {
  /** Picks come only from this fleet's vehicles. */
  fleetId?: string;
  city: string;
  state?: string;
  area?: string;
  /** Cabs wanted in total for this place, including `fixedIds`. */
  count: number;
  /** Cabs the advertiser chose by hand; the rest are auto-picked. */
  fixedIds?: string[];
  /** Cabs the advertiser removed or swapped out. */
  excludeIds?: string[];
}

export interface CabPickRequest {
  locations: CabPickRequestLocation[];
  vehicleType?: string;
  maxPrice?: number;
  live?: boolean;
}

export interface PickedCab extends DiscoveryScreen {
  chosenByYou: boolean;
}

export interface CabPickLocation {
  fleetId: string | null;
  city: string;
  state: string | null;
  area: string | null;
  requested: number;
  picked: PickedCab[];
  /** How many fewer than requested were available. */
  shortfall: number;
}

export interface CabPicks {
  total: number;
  locations: CabPickLocation[];
}

/** The exact cabs for "N cabs in each place", live first then cheapest. Re-resolves whenever the request changes. */
export function useCabPicksQuery(request: CabPickRequest | null) {
  const hasToken = useHasSession();
  return useQuery({
    queryKey: ["cabs", "picks", request],
    queryFn: () => apiPost<CabPicks>("/screens/transit-picks", request, getAccessToken()),
    placeholderData: keepPreviousData,
    enabled: hasToken && !!request && request.locations.length > 0,
    staleTime: 30_000,
  });
}
