'use client';

import MapClient from '../features/map/MapClient';

export default function Home() {
  // minimal page: only the MapClient, no header, no footer, no extra sidebar content
  return <MapClient />;
}
