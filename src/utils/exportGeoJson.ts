import * as turf from '@turf/turf';

export interface Airport {
  latitude_deg: string;
  longitude_deg: string;
  name: string;
  icao_code?: string;
  iata_code?: string;
  iso_country?: string;
}

/**
 * Creates a GeoJSON FeatureCollection with a 5km circular exclusion zone around an airport
 */
export function createAirportGeoJSON(airport: Airport): GeoJSON.FeatureCollection {
  const lat = parseFloat(airport.latitude_deg);
  const lon = parseFloat(airport.longitude_deg);
  
  // Create a point from the airport coordinates
  const center = turf.point([lon, lat]);
  
  // Create a 5km circle around the airport with 64 steps
  const circle = turf.circle(center, 5, {
    steps: 64,
    units: 'kilometers'
  });

  // Create a FeatureCollection with the circle and airport metadata
  const featureCollection: GeoJSON.FeatureCollection = {
    type: 'FeatureCollection',
    features: [
      {
        ...circle,
        properties: {
          name: airport.name,
          icao_code: airport.icao_code,
          iata_code: airport.iata_code,
          iso_country: airport.iso_country,
          exclusion_zone_radius_km: 5,
          center_latitude: lat,
          center_longitude: lon,
          description: `5km exclusion zone around ${airport.name}`
        }
      }
    ]
  };

  return featureCollection;
}

/**
 * Downloads a GeoJSON object as a file
 */
export function downloadGeoJSON(data: object, filename: string): void {
  // Convert the GeoJSON object to a JSON string
  const jsonString = JSON.stringify(data, null, 2);
  
  // Create a Blob with the JSON data
  const blob = new Blob([jsonString], { type: 'application/geo+json' });
  
  // Create a temporary URL for the blob
  const url = URL.createObjectURL(blob);
  
  // Create a temporary anchor element and trigger the download
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  
  // Clean up
  document.body.removeChild(link);
  URL.revokeObjectURL(url);
}