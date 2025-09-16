"use client";

import { MapContainer, TileLayer, Marker, Circle, GeoJSON, useMap } from "react-leaflet";
import { useEffect, useState } from "react";
import type { Airport } from "../../utils/loadAirports";
import L from "leaflet";

interface LeafletMapProps {
  selectedAirport: Airport | null;
  showAirports: boolean;
  airports: Airport[];
  exclusionRadius: number;
  showPopulationDensity?: boolean;
  showAirCorridors?: boolean;
  populationData?: any;
  airCorridorsData?: any;
  onSelectAirport?: (airport: Airport | null) => void;
}

// Professional map view controller with mathematically precise circle sizing
function MapViewController({ selectedAirport, exclusionRadius }: { 
  selectedAirport: Airport | null;
  exclusionRadius: number;
}) {
  const map = useMap();

  useEffect(() => {
    if (selectedAirport) {
      const lat = parseFloat(selectedAirport.latitude_deg);
      const lon = parseFloat(selectedAirport.longitude_deg);
      
      // AMAZON-GRADE IMPLEMENTATION
      // Mathematically precise zoom calculation based on screen size
      const calculatePreciseZoom = (radiusKm: number, lat: number): number => {
        try {
          // Target: Circle should occupy exactly 85% of minimum screen dimension (increased from 65%)
          const containerSize = map.getSize();
          const minDimension = Math.min(containerSize.x, containerSize.y);
          const targetDiameterPixels = minDimension * 0.85; // Increased from 0.65 to 0.85
          
          // Convert target pixels to meters at this latitude
          const radiusMeters = radiusKm * 1000;
          const targetMetersPerPixel = (radiusMeters * 2) / targetDiameterPixels;
          
          // Calculate precise zoom using Web Mercator projection formula
          const earthCircumference = 40075016.686;
          const metersPerPixelAtZoom1 = earthCircumference * Math.cos(lat * Math.PI / 180) / 256;
          
          // Solve for zoom level
          const rawZoomLevel = Math.log2(metersPerPixelAtZoom1 / targetMetersPerPixel);
          
          // Round to 2 decimal places for stability
          return Math.round(rawZoomLevel * 100) / 100;
        } catch (error) {
          console.error("Error calculating precise zoom:", error);
          // Also update the fallback table to match the increased zoom
          return fallbackZoomTable(radiusKm);
        }
      };

      // Update fallback table to match the increased zoom
      const fallbackZoomTable = (radiusKm: number): number => {
        if (radiusKm <= 2) return 14.3;  // Increased by ~0.8 for all entries
        if (radiusKm <= 3) return 13.6;
        if (radiusKm <= 4) return 13.1;
        if (radiusKm <= 5) return 12.7;
        if (radiusKm <= 7) return 12.1;
        if (radiusKm <= 10) return 11.4;
        if (radiusKm <= 15) return 10.7;
        return 10.1; // For 20km
      };

      // Calculate the optimal zoom level
      const zoomLevel = calculatePreciseZoom(exclusionRadius, lat);
      
      // Apply zoom with professional animation
      map.flyTo([lat, lon], zoomLevel, {
        duration: 1.2,
        easeLinearity: 0.25
      });
    } else {
      // Return to overview with professional animation
      map.flyTo([54.5, -2.5], 6, {
        duration: 1.0,
        easeLinearity: 0.25
      });
    }
  }, [selectedAirport, exclusionRadius, map]);

  return null;
}

export default function LeafletMap({ 
  selectedAirport, 
  showAirports, 
  airports, 
  exclusionRadius,
  showPopulationDensity = false,
  showAirCorridors = false,
  populationData = null,
  airCorridorsData = null,
  onSelectAirport
}: LeafletMapProps) {
  const [heatmapLayer, setHeatmapLayer] = useState<any>(null);

  // Create heatmap layer when population data is available
  useEffect(() => {
    if (showPopulationDensity && populationData && !populationData.sample) {
      // For real GeoTIFF data, we'd create a canvas overlay
      // For now, we'll skip the complex implementation since you have sample data fallback
    }
  }, [showPopulationDensity, populationData]);

  // Air corridor style
  const airCorridorStyle = (feature: any) => {
    const isApproach = feature.properties.type === 'approach';
    
    return {
      color: isApproach ? '#3B82F6' : '#0EA5E9',
      weight: isApproach ? 2 : 3,
      opacity: 0.6,
      dashArray: isApproach ? '5, 5' : '10, 5',
    };
  };

  // Air corridor popup
  const onEachAirCorridor = (feature: any, layer: any) => {
    const props = feature.properties;
    
    let popupContent = '';
    if (props.type === 'major_route') {
      popupContent = `
        <div class="p-2">
          <h4 class="font-semibold text-blue-700">${props.from} ↔ ${props.to}</h4>
          <p class="text-sm text-gray-600">Major Air Route</p>
          <p class="text-xs text-gray-500">Altitude: ${props.altitude}</p>
          <p class="text-xs text-gray-500">Traffic: ${props.traffic}</p>
        </div>
      `;
    } else {
      popupContent = `
        <div class="p-2">
          <h4 class="font-semibold text-blue-700">${props.airport}</h4>
          <p class="text-sm text-gray-600">Approach/Departure Corridor</p>
          <p class="text-xs text-gray-500">Runway: ${props.runway}</p>
          <p class="text-xs text-gray-500">Altitude: ${props.altitude}</p>
        </div>
      `;
    }
    
    layer.bindPopup(popupContent);
  };

  return (
    <MapContainer
      center={[54.5, -2.5]}
      zoom={6}
      style={{ height: "100%", width: "100%" }}
      zoomControl={true}
      scrollWheelZoom={true}
      doubleClickZoom={true}
      touchZoom={true}
      keyboard={true}
      dragging={true}
      attributionControl={true}
      preferCanvas={false}
      maxBounds={[
        [49.5, -8.5],
        [61.0, 2.5]
      ]}
      maxBoundsViscosity={0.8}
      minZoom={5}
      maxZoom={15}
    >
      {/* Perfect Circle Centering Controller */}
      <MapViewController 
        selectedAirport={selectedAirport} 
        exclusionRadius={exclusionRadius}
      />

      <TileLayer
        url="https://tile.openstreetmap.org/{z}/{x}/{y}.png"
        attribution='© OpenStreetMap contributors'
        keepBuffer={10}
        updateWhenIdle={true}
        updateWhenZooming={false}
        updateInterval={200}
      />

      {/* Air Corridors Layer */}
      {showAirCorridors && airCorridorsData && (
        <GeoJSON
          key="air-corridors"
          data={airCorridorsData}
          style={airCorridorStyle}
          onEachFeature={onEachAirCorridor}
        />
      )}

      {/* Airport markers - Show all airports when no selection, or just selected airport */}
      {showAirports && airports.map((airport) => (
        <Marker
          key={airport.id}
          position={[parseFloat(airport.latitude_deg), parseFloat(airport.longitude_deg)]}
          eventHandlers={{
            click: () => {
              if (onSelectAirport) {
                onSelectAirport(airport);
              }
            }
          }}
        />
      ))}

      {/* Selected airport marker and exclusion zone - ORIGINAL STYLING */}
      {selectedAirport && (
        <>
          <Marker
            position={[parseFloat(selectedAirport.latitude_deg), parseFloat(selectedAirport.longitude_deg)]}
            icon={L.divIcon({
              className: 'custom-airport-marker',
              html: `
                <div class="w-8 h-8 bg-blue-600 rounded-full border-4 border-white shadow-lg flex items-center justify-center transform -translate-x-1/2 -translate-y-1/2">
                  <svg class="w-4 h-4 text-white" viewBox="0 0 24 24" fill="currentColor">
                    <path d="M12 19l9 2-9-18-9 18 9-2zm0 0v-8"></path>
                  </svg>
                </div>
              `,
              iconSize: [32, 32],
              iconAnchor: [16, 16]
            })}
            eventHandlers={{
              click: () => {
                if (onSelectAirport) {
                  onSelectAirport(null); // Allow deselecting by clicking the selected airport
                }
              }
            }}
          />
          <Circle
            center={[parseFloat(selectedAirport.latitude_deg), parseFloat(selectedAirport.longitude_deg)]}
            radius={exclusionRadius * 1000}
            pathOptions={{
              color: '#EF4444',
              fillColor: '#EF4444',
              fillOpacity: 0.1,
              weight: 2,
              opacity: 0.8,
              dashArray: '5, 5'
            }}
          />
        </>
      )}
    </MapContainer>
  );
}
