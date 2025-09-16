'use client';

// Only import Leaflet inside the function, and make it async
export async function fixLeafletIcons() {
  const L = (await import("leaflet")).default;
  const base = "/leaflet"; // points to /public/leaflet folder

  L.Icon.Default.mergeOptions({
    iconRetinaUrl: `${base}/marker-icon-2x.png`,
    iconUrl: `${base}/marker-icon.png`,
    shadowUrl: `${base}/marker-shadow.png`,
  });
}

