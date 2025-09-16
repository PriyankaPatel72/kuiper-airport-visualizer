import type { ParseResult } from "papaparse";

export type Airport = {
  id: string;
  name: string;
  iata_code?: string;
  icao_code?: string;
  latitude_deg: string;
  longitude_deg: string;
  iso_country: string;
  type: string;
  municipality?: string;
  iso_region?: string;
};

// Load ALL Great Britain airports (for both search and map)
export async function loadAirportsGB(): Promise<Airport[]> {
  const res = await fetch("/data/airports.csv");
  const csv = await res.text();
  const Papa = (await import("papaparse")).default;

  const parsed: ParseResult<any> = Papa.parse(csv, {
    header: true,
    dynamicTyping: false,
    skipEmptyLines: true,
  });

  // Filter for ALL Great Britain airports with valid coordinates
  return (parsed.data as Airport[]).filter(
    (a) =>
      a.latitude_deg &&
      a.longitude_deg &&
      a.name &&
      a.iso_country === "GB" && // Only Great Britain
      !isNaN(parseFloat(a.latitude_deg)) &&
      !isNaN(parseFloat(a.longitude_deg))
  );
}

// Helper function to get airports suitable for map display (to avoid too many markers)
export function getMapDisplayAirports(airports: Airport[]): Airport[] {
  // Show major airports and those with IATA codes for cleaner map display
  return airports.filter(
    (a) =>
      a.type === "large_airport" ||
      a.type === "medium_airport" ||
      a.iata_code // Include any airport with IATA code
  );
}
