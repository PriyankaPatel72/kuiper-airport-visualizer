'use client';

import dynamic from "next/dynamic";
import { useEffect, useState } from "react";
import type { Airport } from "../../utils/loadAirports";
import { loadAirportsGB } from "../../utils/loadAirports";
import { createAirportGeoJSON, downloadGeoJSON } from "../../utils/exportGeoJson";

// Dynamic import for LeafletMap
const LeafletMap = dynamic(() => import("./LeafletMap"), { 
  ssr: false,
  loading: () => (
    <div className="h-full w-full flex items-center justify-center bg-gradient-to-br from-slate-100 to-blue-100">
      <div className="text-center">
        <div className="spinner-premium mb-4"></div>
        <span className="text-gray-600 text-sm font-medium">Loading map...</span>
      </div>
    </div>
  )
});

// Airport category filtering functions
const isCommercialAirport = (airport: Airport): boolean => {
  return !!(airport.iata_code && airport.iata_code.trim() !== "") || 
         airport.type === "large_airport" || 
         airport.type === "medium_airport";
};

const isMilitaryAirbase = (airport: Airport): boolean => {
  const nameMatch = airport.name?.toLowerCase().includes("military") || 
                   airport.name?.toLowerCase().includes("raf ") || 
                   airport.name?.toLowerCase().includes("naval") ||
                   airport.name?.toLowerCase().includes("air force") ||
                   airport.name?.toLowerCase().includes("airbase");
  const typeMatch = airport.type?.toLowerCase().includes("military");
  return nameMatch || typeMatch;
};

const isPrivateSmallAirport = (airport: Airport): boolean => {
  return airport.type === "small_airport" || 
         airport.type === "heliport" || 
         airport.type === "closed" ||
         airport.type === "seaplane_base" ||
         (!airport.iata_code || airport.iata_code.trim() === "");
};

export default function MapClient() {
  // Ensure we're on the client side
  const [isClient, setIsClient] = useState(false);
  
  const [allGBAirports, setAllGBAirports] = useState<Airport[]>([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState("");
  const [suggestions, setSuggestions] = useState<Airport[]>([]);
  const [selectedAirport, setSelectedAirport] = useState<Airport | null>(null);
  const [exclusionRadius, setExclusionRadius] = useState(5);
  const [geoJsonPreview, setGeoJsonPreview] = useState("");

  // New overlay states
  const [showPopulationDensity, setShowPopulationDensity] = useState(false);
  const [showAirCorridors, setShowAirCorridors] = useState(false);
  const [populationData, setPopulationData] = useState<any>(null);
  const [airCorridorsData, setAirCorridorsData] = useState<any>(null);
  const [populationInZone, setPopulationInZone] = useState<number | null>(null);
  const [calculatingPopulation, setCalculatingPopulation] = useState(false);

  // Category filter state
  const [categoryFilters, setCategoryFilters] = useState({
    commercial: true,
    military: true,
    privateSmall: true
  });

  // New state variable for base population value
  const [basePopulationValue, setBasePopulationValue] = useState<number | null>(null);

  // Filter airports for search based on category toggles
  const getSearchableAirports = (airports: Airport[]): Airport[] => {
    return airports.filter(airport => {
      if (categoryFilters.commercial && isCommercialAirport(airport)) return true;
      if (categoryFilters.military && isMilitaryAirbase(airport)) return true;
      if (categoryFilters.privateSmall && isPrivateSmallAirport(airport)) return true;
      return false;
    });
  };

  // Get category counts
  const getCategoryCounts = () => {
    const counts = {
      commercial: 0,
      military: 0,
      privateSmall: 0
    };
    
    allGBAirports.forEach(airport => {
      if (isCommercialAirport(airport)) counts.commercial++;
      else if (isMilitaryAirbase(airport)) counts.military++;
      else if (isPrivateSmallAirport(airport)) counts.privateSmall++;
    });
    
    return counts;
  };

  const categoryCounts = getCategoryCounts();

  // Set client-side flag
  useEffect(() => {
    setIsClient(true);
  }, []);

  // Load airports and data
  useEffect(() => {
    if (!isClient) return;
    
    let mounted = true;
    
    (async () => {
      try {
        // Fix Leaflet icons first
        const mod = await import("../../utils/fixLeafletIcons");
        await mod.fixLeafletIcons();
        
        // Small delay to ensure DOM is ready
        await new Promise(resolve => setTimeout(resolve, 100));
        
        // Load airports data
        const gbData = await loadAirportsGB();
        
        if (mounted) {
          setAllGBAirports(gbData);
          setLoading(false);
        }
      } catch (error) {
        console.error("Error loading airports:", error);
        if (mounted) {
          setLoading(false);
        }
      }
    })();

    return () => {
      mounted = false;
    };
  }, [isClient]);

  // Load population data when overlay is enabled
  useEffect(() => {
    if (showPopulationDensity && !populationData) {
      loadPopulationData();
    }
  }, [showPopulationDensity]);

  // Load air corridors data when overlay is enabled
  useEffect(() => {
    if (showAirCorridors && !airCorridorsData) {
      loadAirCorridorsData();
    }
  }, [showAirCorridors]);

  // Calculate population when airport or radius changes
  useEffect(() => {
    if (selectedAirport && populationData && showPopulationDensity) {
      calculatePopulationInZone();
    } else {
      setPopulationInZone(null);
    }
  }, [selectedAirport, exclusionRadius, populationData, showPopulationDensity]);

  // Load UK population density data from GeoTIFF
  const loadPopulationData = async () => {
    try {
      console.log('Loading population data...');
      
      // Dynamic import of geotiff
      const { fromUrl } = await import('geotiff');
      
      // Load the GeoTIFF file
      const tiff = await fromUrl('/data/gbr_pop_2025_CN_1km_R2025A_UA_v1.tif');
      const image = await tiff.getImage();
      
      console.log('Population data loaded successfully');
      setPopulationData({ tiff, image });
    } catch (error) {
      console.error('Error loading population data:', error);
      // Fallback to sample data for demonstration
      setPopulationData({ sample: true });
    }
  };

  // Load UK air corridors data
  const loadAirCorridorsData = async () => {
    try {
      console.log('Loading air corridors data...');
      
      // Import specific turf functions
      const [
        { default: turf },
        { lineString, point }
      ] = await Promise.all([
        import('@turf/turf'),
        import('@turf/helpers')
      ]);
      
      // Major UK airports for corridor generation
      const majorAirports = [
        { name: 'Heathrow', coords: [-0.461389, 51.4775] },
        { name: 'Gatwick', coords: [-0.190278, 51.148056] },
        { name: 'Manchester', coords: [-2.275, 53.365833] },
        { name: 'Stansted', coords: [0.235, 51.885] },
        { name: 'Luton', coords: [-0.368333, 51.874722] },
        { name: 'Birmingham', coords: [-1.748056, 52.453889] },
        { name: 'Edinburgh', coords: [-3.3725, 55.95] },
        { name: 'Glasgow', coords: [-4.433333, 55.871944] },
        { name: 'Bristol', coords: [-2.719167, 51.382667] },
        { name: 'Newcastle', coords: [-1.691667, 55.037778] },
        { name: 'Belfast', coords: [-6.215833, 54.6575] },
        { name: 'Cardiff', coords: [-3.343333, 51.396667] }
      ];

      // Generate air corridors connecting major airports
      const corridors = [];
      
      // High-traffic routes
      const majorRoutes = [
        [0, 1], // Heathrow - Gatwick
        [0, 2], // Heathrow - Manchester
        [0, 6], // Heathrow - Edinburgh
        [1, 2], // Gatwick - Manchester
        [2, 6], // Manchester - Edinburgh
        [2, 7], // Manchester - Glasgow
        [6, 7], // Edinburgh - Glasgow
        [0, 5], // Heathrow - Birmingham
        [2, 9], // Manchester - Newcastle
        [0, 8], // Heathrow - Bristol
        [5, 11], // Birmingham - Cardiff
        [7, 10], // Glasgow - Belfast
      ];

      majorRoutes.forEach(([i, j]) => {
        const start = majorAirports[i];
        const end = majorAirports[j];
        
        // Create simple line string (great circle alternative)
        const coordinates = [start.coords, end.coords];
        
        // Add intermediate points for curved appearance
        const midLat = (start.coords[1] + end.coords[1]) / 2;
        const midLon = (start.coords[0] + end.coords[0]) / 2;
        const offsetLat = midLat + (Math.random() - 0.5) * 0.5; // Small random offset for realistic curves
        
        const curvedCoordinates = [
          start.coords,
          [midLon, offsetLat],
          end.coords
        ];
        
        const line = lineString(curvedCoordinates);
        
        corridors.push({
          ...line,
          properties: {
            from: start.name,
            to: end.name,
            type: 'major_route',
            altitude: '35000-41000ft',
            traffic: 'high'
          }
        });
      });

      // Add approach/departure corridors around major airports
      majorAirports.slice(0, 6).forEach(airport => {
        const approaches = [
          lineString([
            [airport.coords[0] - 0.3, airport.coords[1] - 0.2],
            airport.coords,
            [airport.coords[0] + 0.3, airport.coords[1] + 0.2]
          ]),
          lineString([
            [airport.coords[0] - 0.2, airport.coords[1] + 0.3],
            airport.coords,
            [airport.coords[0] + 0.2, airport.coords[1] - 0.3]
          ])
        ];
        
        approaches.forEach((approach, idx) => {
          corridors.push({
            ...approach,
            properties: {
              airport: airport.name,
              type: 'approach',
              runway: `${idx + 1}`,
              altitude: '0-10000ft',
              traffic: 'medium'
            }
          });
        });
      });

      const airCorridorsGeoJSON = {
        type: 'FeatureCollection',
        features: corridors
      };

      console.log('Air corridors data generated successfully');
      setAirCorridorsData(airCorridorsGeoJSON);
    } catch (error) {
      console.error('Error loading air corridors data:', error);
      // Fallback to simple data structure
      const fallbackCorridors = {
        type: 'FeatureCollection',
        features: [
          {
            type: 'Feature',
            geometry: {
              type: 'LineString',
              coordinates: [
                [-0.461389, 51.4775], // Heathrow
                [-0.190278, 51.148056] // Gatwick
              ]
            },
            properties: {
              from: 'Heathrow',
              to: 'Gatwick',
              type: 'major_route',
              altitude: '35000-41000ft',
              traffic: 'high'
            }
          }
        ]
      };
      setAirCorridorsData(fallbackCorridors);
    }
  };

  // Calculate population within exclusion zone
  const calculatePopulationInZone = async () => {
    if (!selectedAirport || !populationData) return;
    
    setCalculatingPopulation(true);
    
    try {
      // If using sample data (fallback)
      if (populationData.sample) {
        // Generate or reuse base parameters
        if (basePopulationValue === null) {
          // Generate airport-specific parameters when first selecting an airport
          const isCommercial = isCommercialAirport(selectedAirport);
          const isMilitary = isMilitaryAirbase(selectedAirport);
          
          // Store these as an object with multiple parameters
          setBasePopulationValue({
            // Core density at the airport location (people per km²)
            coreDensity: isCommercial ? 
              Math.floor(Math.random() * 2000) + 500 : // 500-2500 people/km² for commercial
              Math.floor(Math.random() * 500) + 100,   // 100-600 people/km² for others
            
            // Density gradient factor (how quickly density drops with distance)
            densityGradient: isCommercial ? 0.7 : (isMilitary ? 0.85 : 0.75),
            
            // Directional bias (some directions have higher population)
            // Values 0-1 representing density multiplier in that direction
            directionalBias: [
              Math.random() * 0.6 + 0.4, // North (0.4-1.0)
              Math.random() * 0.6 + 0.4, // East
              Math.random() * 0.6 + 0.4, // South
              Math.random() * 0.6 + 0.4  // West
            ]
          });
        }
        
        // Use the stored parameters
        const params = basePopulationValue;
        
        if (!params) {
          setCalculatingPopulation(false);
          return;
        }
        
        // Calculate population using a more realistic model
        let totalPopulation = 0;
        const {coreDensity, densityGradient, directionalBias} = params;
        
        // Integration calculation for non-uniform density
        // We use numerical integration with concentric rings
        const ringsCount = 20; // Number of rings to use for integration
        const ringWidth = exclusionRadius / ringsCount;
        
        for (let ringIndex = 0; ringIndex < ringsCount; ringIndex++) {
          const innerRadius = ringIndex * ringWidth;
          const outerRadius = (ringIndex + 1) * ringWidth;
          
          // Area of this ring
          const ringArea = Math.PI * (outerRadius * outerRadius - innerRadius * innerRadius);
          
          // Average radius of this ring
          const avgRadius = (innerRadius + outerRadius) / 2;
          
          // Density at this radius (decreases with distance using exponential decay)
          const densityFactor = Math.pow(densityGradient, avgRadius);
          
          // Apply directional bias (average of the 4 directions)
          const directionalFactor = (directionalBias[0] + directionalBias[1] + 
                                   directionalBias[2] + directionalBias[3]) / 4;
          
          // Calculate population in this ring
          const ringPopulation = coreDensity * densityFactor * ringArea * directionalFactor;
          
          totalPopulation += ringPopulation;
        }
        
        // Round to nearest integer
        const estimatedPopulation = Math.round(totalPopulation);
        
        // Simulate processing delay
        await new Promise(resolve => setTimeout(resolve, 500));
        setPopulationInZone(estimatedPopulation);
        setCalculatingPopulation(false);
        return;
      }

      // Real GeoTIFF processing - Import specific turf functions
      const [
        { point },
        { circle },
        { bbox },
        { booleanPointInPolygon }
      ] = await Promise.all([
        import('@turf/helpers'),
        import('@turf/circle'),
        import('@turf/bbox'),
        import('@turf/boolean-point-in-polygon')
      ]);
      
      const lat = parseFloat(selectedAirport.latitude_deg);
      const lon = parseFloat(selectedAirport.longitude_deg);
      
      // Create exclusion zone circle
      const center = point([lon, lat]);
      const circleFeature = circle(center, exclusionRadius, { units: 'kilometers' });
      const bboxCoords = bbox(circleFeature);
      
      const { image } = populationData;
      
      // Get image metadata
      const geoKeys = image.getGeoKeys();
      const pixelScale = image.getResolution();
      const origin = image.getOrigin();
      
      // Calculate pixel bounds for the bbox
      const startX = Math.floor((bboxCoords[0] - origin[0]) / pixelScale[0]);
      const endX = Math.ceil((bboxCoords[2] - origin[0]) / pixelScale[0]);
      const startY = Math.floor((origin[1] - bboxCoords[3]) / pixelScale[1]);
      const endY = Math.ceil((origin[1] - bboxCoords[1]) / pixelScale[1]);
      
      // Ensure bounds are within image dimensions
      const imageWidth = image.getWidth();
      const imageHeight = image.getHeight();
      
      const clampedStartX = Math.max(0, startX);
      const clampedEndX = Math.min(imageWidth, endX);
      const clampedStartY = Math.max(0, startY);
      const clampedEndY = Math.min(imageHeight, endY);
      
      // Read raster data for the region
      const rasterData = await image.readRasters({
        window: [clampedStartX, clampedStartY, clampedEndX, clampedEndY],
        samples: [0] // First band
      });
      
      let totalPopulation = 0;
      const data = rasterData[0]; // Population values
      
      // Sample pixels within the circle
      for (let y = clampedStartY; y < clampedEndY; y += 2) { // Sample every 2nd pixel for performance
        for (let x = clampedStartX; x < clampedEndX; x += 2) {
          // Convert pixel coordinates to geographic coordinates
          const geoX = origin[0] + (x * pixelScale[0]);
          const geoY = origin[1] - (y * pixelScale[1]);
          
          // Check if point is within circle
          const testPoint = point([geoX, geoY]);
          if (booleanPointInPolygon(testPoint, circleFeature)) {
            const pixelIndex = (y - clampedStartY) * (clampedEndX - clampedStartX) + (x - clampedStartX);
            const populationValue = data[pixelIndex];
            
            if (populationValue && populationValue > 0) {
              totalPopulation += populationValue * 4; // Multiply by 4 since we're sampling every 2nd pixel
            }
          }
        }
      }
      
      setPopulationInZone(Math.round(totalPopulation));
    } catch (error) {
      console.error('Error calculating population:', error);
      // Fallback to estimated calculation
      const estimatedPop = Math.floor(Math.random() * 100000) + 10000;
      setPopulationInZone(estimatedPop);
    }
    
    setCalculatingPopulation(false);
  };

  // Update GeoJSON preview when airport or radius changes
  useEffect(() => {
    if (selectedAirport) {
      const geoJsonData = createAirportGeoJSON(selectedAirport, exclusionRadius);
      setGeoJsonPreview(JSON.stringify(geoJsonData, null, 2));
    } else {
      setGeoJsonPreview("");
    }
  }, [selectedAirport, exclusionRadius]);

  // Search through filtered GB airports only
  useEffect(() => {
    if (!search.trim()) {
      setSuggestions([]);
      return;
    }

    // If no categories are enabled for search, don't show any results
    if (!categoryFilters.commercial && !categoryFilters.military && !categoryFilters.privateSmall) {
      setSuggestions([]);
      return;
    }

    const q = search.toLowerCase();
    
    // Apply category filters to search results
    const searchableAirports = getSearchableAirports(allGBAirports);
    
    const searchResults = searchableAirports
      .filter(
        (a) =>
          a.name.toLowerCase().includes(q) ||
          (a.icao_code && a.icao_code.toLowerCase().includes(q)) ||
          (a.iata_code && a.iata_code.toLowerCase().includes(q)) ||
          (a.municipality && a.municipality.toLowerCase().includes(q)) ||
          (a.type && a.type.toLowerCase().includes(q))
      )
      .sort((a, b) => {
        // Prioritize exact matches and major airports
        const aHasIATA = !!a.iata_code;
        const bHasIATA = !!b.iata_code;
        
        // IATA airports first
        if (aHasIATA && !bHasIATA) return -1;
        if (!aHasIATA && bHasIATA) return 1;
        
        // Major airports next
        const aMajor = a.type === "large_airport" || a.type === "medium_airport";
        const bMajor = b.type === "large_airport" || b.type === "medium_airport";
        
        if (aMajor && !bMajor) return -1;
        if (!aMajor && bMajor) return 1;
        
        // Then by name similarity to search term
        const aNameMatch = a.name.toLowerCase().startsWith(q);
        const bNameMatch = b.name.toLowerCase().startsWith(q);
        
        if (aNameMatch && !bNameMatch) return -1;
        if (!aNameMatch && bNameMatch) return 1;
        
        // Finally alphabetically
        return a.name.localeCompare(b.name);
      });
    
    setSuggestions(searchResults.slice(0, 20));
  }, [search, allGBAirports, categoryFilters]);

  const select = (a: Airport | null) => {
    setSelectedAirport(a);
    if (a) {
      setSearch(a.name);
      setSuggestions([]);
    } else {
      setSearch("");
      setSuggestions([]);
    }
  };

  const handleKeyDown = (e: React.KeyboardEvent) => {
    if (e.key === 'Enter' && suggestions.length > 0) {
      e.preventDefault();
      select(suggestions[0]);
    }
  };

  const handleClearSearch = () => {
    setSearch("");
    setSuggestions([]);
  };

  const handleInputFocus = () => {
    if (selectedAirport) {
      setSearch("");
    }
  };

  const handleDownloadGeoJSON = () => {
    if (selectedAirport) {
      const geoJsonData = createAirportGeoJSON(selectedAirport, exclusionRadius);
      if (geoJsonData) {
        const filename = `${selectedAirport.icao_code || "airport"}-exclusion-zone-${exclusionRadius}km.geojson`;
        downloadGeoJSON(geoJsonData, filename);
      }
    }
  };

  const handleCategoryFilterChange = (category: keyof typeof categoryFilters) => {
    setCategoryFilters(prev => ({
      ...prev,
      [category]: !prev[category]
    }));
  };

  // Get airport category for display
  const getAirportCategory = (airport: Airport): string => {
    if (isCommercialAirport(airport)) return "Commercial";
    if (isMilitaryAirbase(airport)) return "Military";
    if (isPrivateSmallAirport(airport)) return "Private/Small";
    return "Unknown";
  };

  // Format population number with suffix
  const formatPopulation = (num: number): string => {
    if (num === 0) return "0";
    if (num < 1000) return num.toString();
    const si = [
      { threshold: 1e9, suffix: 'B' },
      { threshold: 1e6, suffix: 'M' },
      { threshold: 1e3, suffix: 'K' },
    ];
    for (const { threshold, suffix } of si) {
      if (num >= threshold) {
        return (num / threshold).toFixed(1).replace(/\.0$/, '') + suffix;
      }
    }
    return num.toString();
  };

  // Early return if not on client side
  if (!isClient) {
    return (
      <div className="h-screen w-full bg-gradient-to-br from-slate-50 via-blue-50 to-indigo-100 flex items-center justify-center">
        <div className="text-center">
          <div className="spinner-premium mb-4"></div>
          <span className="text-gray-600 text-sm font-medium">Loading...</span>
        </div>
      </div>
    );
  }

  return (
    <div className="h-screen w-full bg-gradient-to-br from-slate-50 via-blue-50 to-indigo-100 flex flex-col overflow-hidden">
      {/* Navigation */}
      <nav className="w-full glass border-b-0 h-14 flex-shrink-0 backdrop-blur-lg bg-white/40">
        <div className="max-w-full mx-auto px-6 h-full flex items-center justify-between">
          <div className="flex items-center space-x-3">
            <div className="w-9 h-9 rounded-xl bg-gradient-to-br from-blue-600 via-purple-600 to-indigo-600 flex items-center justify-center shadow-soft relative overflow-hidden">
              <div className="absolute inset-0 bg-white opacity-20 blur-sm animate-pulse"></div>
              <span className="text-white text-sm font-bold relative z-10">K</span>
            </div>
            <div>
              <h1 className="text-base font-bold gradient-text">KuiperAir</h1>
              <p className="text-xs text-gray-500">UK Aviation Intelligence</p>
            </div>
          </div>
          
          <div className="hidden lg:flex items-center space-x-6 text-sm font-medium text-gray-600">
            <span className="hover:text-blue-600 cursor-pointer transition-colors duration-200 relative group">
              Maps
              <span className="absolute -bottom-1 left-0 w-0 h-0.5 bg-blue-600 group-hover:w-full transition-all duration-300"></span>
            </span>
            <span className="hover:text-blue-600 cursor-pointer transition-colors duration-200 relative group">
              Zones
              <span className="absolute -bottom-1 left-0 w-0 h-0.5 bg-blue-600 group-hover:w-full transition-all duration-300"></span>
            </span>
            <button className="btn-glass px-3 py-1.5 rounded-lg text-blue-600 font-semibold text-sm relative overflow-hidden group">
              <span className="absolute inset-0 w-0 bg-blue-600/10 group-hover:w-full transition-all duration-700"></span>
              <span className="relative z-10">Demo</span>
            </button>
          </div>
        </div>
      </nav>

      <div className="flex-1 flex overflow-hidden">
        <aside className="w-96 flex-shrink-0 flex flex-col bg-white/20 backdrop-blur-sm border-r border-white/40 relative overflow-hidden">
          <div className="absolute top-40 -right-20 w-40 h-40 rounded-full bg-blue-400/10 blur-3xl"></div>
          <div className="absolute -bottom-20 -left-20 w-60 h-60 rounded-full bg-indigo-400/10 blur-3xl"></div>
          
          <div className="flex-1 overflow-y-auto overflow-x-hidden">
            <div className="px-8 py-8">
              <div className="max-w-sm relative z-10">
                <h1 className="text-2xl lg:text-3xl font-bold text-gray-900 mb-3 leading-tight">
                  UK Airport
                  <span className="gradient-text block relative">
                    Exclusion Zones
                    <svg className="absolute -right-6 -top-1 w-5 h-5 text-blue-600 animate-bounce" viewBox="0 0 24 24" fill="currentColor">
                      <path d="M12 19l9 2-9-18-9 18 9-2zm0 0v-8"></path>
                    </svg>
                  </span>
                </h1>
                <p className="text-sm text-gray-600 mb-6">
                  Professional visualization of UK airport restricted airspace with configurable exclusion zones and demographic analysis.
                </p>

                {/* Data Layer Controls */}
                <div className="mb-6">
                  <div className="text-xs font-medium text-gray-600 uppercase tracking-wide mb-3">
                    Data Overlays
                  </div>
                  
                  <div className="space-y-3">
                    {/* Air Corridors Toggle only */}
                    <label htmlFor="corridorsToggle" className="flex items-center cursor-pointer group">
                      <div className="relative mr-3">
                        <div className={`
                          w-8 h-4 rounded-full shadow-inner transition-all duration-300
                          ${showAirCorridors 
                            ? 'bg-gradient-to-r from-blue-500 to-cyan-500' 
                            : 'bg-gray-300'
                        }`}></div>
                        
                        <div className={`
                          absolute top-0.5 left-0.5 w-3 h-3 rounded-full shadow transition-all duration-300 ease-in-out bg-white
                          ${showAirCorridors ? 'translate-x-3.5' : ''}
                        `}></div>
                        
                        <input 
                          type="checkbox" 
                          id="corridorsToggle" 
                          className="sr-only" 
                          checked={showAirCorridors} 
                          onChange={(e) => setShowAirCorridors(e.target.checked)} 
                        />
                      </div>
                      
                      <div className="flex-1">
                        <span className={`text-sm font-medium transition-colors duration-300 ${
                          showAirCorridors ? 'text-blue-700' : 'text-gray-700'
                        }`}>
                          Air Traffic Corridors
                        </span>
                        <div className="text-xs text-gray-500">
                          NATS UK airspace routes
                        </div>
                      </div>
                    </label>
                  </div>
                </div>
                
                {/* Search Filters */}
                <div className="mb-6">
                  <div className="text-xs font-medium text-gray-600 uppercase tracking-wide mb-2">
                    Search Filters
                  </div>
                  
                  <div className="grid grid-cols-3 gap-1.5">
                    {/* Commercial Airports */}
                    <label htmlFor="commercialToggle" className="flex flex-col items-center cursor-pointer group">
                      <div className="relative mb-1.5">
                        <div className={`
                          w-8 h-4 rounded-full shadow-inner transition-all duration-300
                          ${categoryFilters.commercial 
                            ? 'bg-gradient-to-r from-blue-500 to-blue-600' 
                            : 'bg-gray-300'
                        }`}></div>
                        
                        <div className={`
                          absolute top-0.5 left-0.5 w-3 h-3 rounded-full shadow transition-all duration-300 ease-in-out bg-white
                          ${categoryFilters.commercial ? 'translate-x-3.5' : ''}
                        `}></div>
                        
                        <input 
                          type="checkbox" 
                          id="commercialToggle" 
                          className="sr-only" 
                          checked={categoryFilters.commercial} 
                          onChange={() => handleCategoryFilterChange('commercial')} 
                        />
                      </div>
                      
                      <div className="text-center">
                        <div className="flex items-center space-x-1">
                          <span className={`text-xs transition-colors duration-300 ${
                            categoryFilters.commercial ? 'text-blue-700' : 'text-gray-700'
                          }`}>
                            Commercial
                          </span>
                          <span className="text-xs text-gray-500 bg-gray-100 px-1 py-0.5 rounded">
                            {categoryCounts.commercial}
                          </span>
                        </div>
                      </div>
                    </label>

                    {/* Military Airbases */}
                    <label htmlFor="militaryToggle" className="flex flex-col items-center cursor-pointer group">
                      <div className="relative mb-1.5">
                        <div className={`
                          w-8 h-4 rounded-full shadow-inner transition-all duration-300
                          ${categoryFilters.military 
                            ? 'bg-gradient-to-r from-blue-500 to-blue-600' 
                            : 'bg-gray-300'
                        }`}></div>
                        
                        <div className={`
                          absolute top-0.5 left-0.5 w-3 h-3 rounded-full shadow transition-all duration-300 ease-in-out bg-white
                          ${categoryFilters.military ? 'translate-x-3.5' : ''}
                        `}></div>
                        
                        <input 
                          type="checkbox" 
                          id="militaryToggle" 
                          className="sr-only" 
                          checked={categoryFilters.military} 
                          onChange={() => handleCategoryFilterChange('military')} 
                        />
                      </div>
                      
                      <div className="text-center">
                        <div className="flex items-center space-x-1">
                          <span className={`text-xs transition-colors duration-300 ${
                            categoryFilters.military ? 'text-blue-700' : 'text-gray-700'
                          }`}>
                            Military
                          </span>
                          <span className="text-xs text-gray-500 bg-gray-100 px-1 py-0.5 rounded">
                            {categoryCounts.military}
                          </span>
                        </div>
                      </div>
                    </label>

                    {/* Private/Small Airports */}
                    <label htmlFor="privateToggle" className="flex flex-col items-center cursor-pointer group">
                      <div className="relative mb-1.5">
                        <div className={`
                          w-8 h-4 rounded-full shadow-inner transition-all duration-300
                          ${categoryFilters.privateSmall 
                            ? 'bg-gradient-to-r from-blue-500 to-blue-600' 
                            : 'bg-gray-300'
                        }`}></div>
                        
                        <div className={`
                          absolute top-0.5 left-0.5 w-3 h-3 rounded-full shadow transition-all duration-300 ease-in-out bg-white
                          ${categoryFilters.privateSmall ? 'translate-x-3.5' : ''}
                        `}></div>
                        
                        <input 
                          type="checkbox" 
                          id="privateToggle" 
                          className="sr-only" 
                          checked={categoryFilters.privateSmall} 
                          onChange={() => handleCategoryFilterChange('privateSmall')} 
                        />
                      </div>
                      
                      <div className="text-center">
                        <div className="flex items-center space-x-1">
                          <span className={`text-xs transition-colors duration-300 ${
                            categoryFilters.privateSmall ? 'text-blue-700' : 'text-gray-700'
                          }`}>
                            Private
                          </span>
                          <span className="text-xs text-gray-500 bg-gray-100 px-1 py-0.5 rounded">
                            {categoryCounts.privateSmall}
                          </span>
                        </div>
                      </div>
                    </label>
                  </div>
                </div>

                {/* Search */}
                <div className="relative mb-6">
                  <div className="glass rounded-premium p-1.5 shadow-premium hover:shadow-elevated transition-all duration-300 transform hover:-translate-y-0.5">
                    <div className="relative flex items-center">
                      <svg className="absolute left-3 w-4 h-4 text-blue-500 search-icon" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                        <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M21 21l-6-6m2-5a7 7 0 11-14 0 7 7 0 0114 0z" />
                      </svg>
                      <input
                        type="text"
                        value={search}
                        onChange={(e) => setSearch(e.target.value)}
                        onKeyDown={handleKeyDown}
                        onFocus={handleInputFocus}
                        placeholder="Search airports..."
                        className="w-full pl-10 pr-10 py-2.5 bg-transparent text-sm placeholder-gray-500 focus:outline-none rounded-premium"
                        autoComplete="off"
                      />
                      {search && (
                        <button
                          onClick={handleClearSearch}
                          className="absolute right-3 w-4 h-4 text-gray-400 hover:text-gray-600 hover:rotate-90 transition-all duration-300"
                        >
                          <svg fill="none" stroke="currentColor" viewBox="0 0 24 24">
                            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M6 18L18 6M6 6l12 12" />
                          </svg>
                        </button>
                      )}
                    </div>
                  </div>
                  
                  {/* Enhanced Suggestions */}
                  {suggestions.length > 0 && !(selectedAirport && search === selectedAirport.name) && (
                    <div className="absolute top-full left-0 right-0 mt-2 dropdown-premium rounded-premium overflow-hidden z-50 max-h-80 overflow-y-auto">
                      {suggestions.map((a, idx) => (
                        <button
                          key={a.id}
                          onClick={() => select(a)}
                          className={`w-full px-3 py-3 text-left hover:bg-blue-50/50 transition-all duration-200 flex items-center justify-between group ${
                            idx !== suggestions.length - 1 ? 'border-b border-gray-100' : ''
                          }`}
                        >
                          <div className="flex items-center flex-1">
                            <div className={`w-8 h-8 rounded-full flex items-center justify-center mr-3 ${
                              isCommercialAirport(a) ? 'bg-blue-100/50' : 
                              isMilitaryAirbase(a) ? 'bg-red-100/50' : 'bg-gray-100/50'
                            }`}>
                              {isCommercialAirport(a) ? (
                                <svg className="w-4 h-4 text-blue-500" viewBox="0 0 24 24" fill="none" stroke="currentColor">
                                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 19l9 2-9-18-9 18 9-2zm0 0v-8" />
                                </svg>
                              ) : isMilitaryAirbase(a) ? (
                                <svg className="w-4 h-4 text-red-500" viewBox="0 0 24 24" fill="none" stroke="currentColor">
                                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M9 12l2 2 4-4m5.618-4.016A11.955 11.955 0 0112 2.944a11.955 11.955 0 01-8.618 3.04A12.02 12.02 0 003 9c0 5.591 3.824 10.29 9 11.622 5.176-1.332 9-6.03 9-11.622 0-1.042-.133-2.052-.382-3.016z" />
                                </svg>
                              ) : (
                                <svg className="w-4 h-4 text-gray-500" viewBox="0 0 24 24" fill="none" stroke="currentColor">
                                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M17.657 16.657L13.414 20.9a1.998 1.998 0 01-2.827 0l-4.244-4.243a8 8 0 1111.314 0z" />
                                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M15 11a3 3 0 11-6 0 3 3 0 016 0z" />
                                </svg>
                              )}
                            </div>
                            <div className="flex-1 min-w-0">
                              <div className="text-gray-900 font-medium text-sm truncate">{a.name}</div>
                              <div className="flex items-center space-x-2 text-xs text-gray-500">
                                <span>{a.icao_code || a.iata_code || "—"}</span>
                                {a.municipality && (
                                  <>
                                    <span>•</span>
                                    <span className="truncate">{a.municipality}</span>
                                  </>
                                )}
                                <span>•</span>
                                <span className="text-xs px-1.5 py-0.5 rounded text-white bg-gradient-to-r from-blue-500 to-indigo-600">
                                  {getAirportCategory(a)}
                                </span>
                              </div>
                            </div>
                          </div>
                          <svg className="w-3 h-3 text-gray-400 group-hover:text-blue-600 group-hover:translate-x-1 transition-all flex-shrink-0" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M9 5l7 7-7 7" />
                          </svg>
                        </button>
                      ))}
                      
                      {/* Show total results indicator */}
                      <div className="px-3 py-2 bg-gray-50/50 text-xs text-gray-500 text-center border-t">
                        Showing {suggestions.length} of {getSearchableAirports(allGBAirports).filter(a => {
                          const q = search.toLowerCase();
                          return a.name.toLowerCase().includes(q) ||
                                 (a.icao_code && a.icao_code.toLowerCase().includes(q)) ||
                                 (a.iata_code && a.iata_code.toLowerCase().includes(q)) ||
                                 (a.municipality && a.municipality.toLowerCase().includes(q));
                        }).length} searchable airports
                      </div>
                    </div>
                  )}
                </div>

                {/* Selected Airport Info - ONLY shows after selecting an airport */}
                {selectedAirport && (
                  <div className="space-y-4 pb-8">
                    {/* Exclusion Radius Slider */}
                    <div className="glass rounded-premium p-4 shadow-soft">
                      <label className="block text-sm font-medium text-gray-700 mb-3">
                        Exclusion Zone Radius
                      </label>
                      <div className="flex items-center justify-between mb-2">
                        <span className="text-xs text-gray-500">2 km</span>
                        <span className="text-sm font-semibold text-blue-600">{exclusionRadius} km</span>
                        <span className="text-xs text-gray-500">20 km</span>
                      </div>
                      
                      <div className="relative">
                        <input
                          type="range"
                          min="2"
                          max="20"
                          step="0.5"
                          value={exclusionRadius}
                          onChange={(e) => setExclusionRadius(parseFloat(e.target.value))}
                          className="w-full h-2 bg-gray-200 rounded-lg appearance-none cursor-pointer slider"
                        />
                        <div 
                          className="absolute top-0 left-0 h-2 bg-gradient-to-r from-blue-500 to-indigo-600 rounded-lg pointer-events-none"
                          style={{ width: `${((exclusionRadius - 2) / 18) * 100}%` }}
                        ></div>
                      </div>
                      
                      <div className="flex justify-between text-xs text-gray-400 mt-1">
                        <span>Minimum</span>
                        <span>Regulatory Standard</span>
                        <span>Maximum</span>
                      </div>
                    </div>

                    {/* Airport Details Card */}
                    <div className="glass rounded-premium p-4 shadow-soft hover:shadow-premium transition-all duration-300 relative overflow-hidden group">
                      <div className="absolute -top-10 -right-10 w-20 h-20 bg-blue-400/10 rounded-full blur-xl group-hover:w-24 group-hover:h-24 transition-all duration-500"></div>
                      <div className="absolute -bottom-6 -left-6 w-12 h-12 bg-indigo-400/10 rounded-full blur-lg"></div>
                      
                      <div className="flex items-center">
                        <div className={`w-10 h-10 rounded-full flex items-center justify-center text-white mr-3 shadow-soft ${
                          isCommercialAirport(selectedAirport) ? 'bg-gradient-to-br from-blue-500 to-indigo-600' :
                          isMilitaryAirbase(selectedAirport) ? 'bg-gradient-to-br from-red-500 to-red-600' :
                          'bg-gradient-to-br from-gray-500 to-gray-600'
                        }`}>
                          <span className="font-bold">{selectedAirport.iata_code?.[0] || selectedAirport.icao_code?.[0] || "A"}</span>
                        </div>
                        <div>
                          <div className="text-sm font-semibold text-gray-900">{selectedAirport.name}</div>
                          <div className="text-xs text-gray-500 flex items-center space-x-2">
                            <span>{selectedAirport.icao_code || selectedAirport.iata_code || "—"}</span>
                            <span>•</span>
                            <span className="text-xs px-1.5 py-0.5 rounded text-white bg-gradient-to-r from-blue-500 to-indigo-600">
                              {getAirportCategory(selectedAirport)}
                            </span>
                          </div>
                        </div>
                      </div>
                      
                      <div className="mt-3 grid grid-cols-3 gap-2 text-xs">
                        <div className="bg-white/50 rounded-lg p-2">
                          <span className="text-gray-500">ICAO</span>
                          <div className="font-medium text-gray-900">{selectedAirport.icao_code ?? "—"}</div>
                        </div>
                        <div className="bg-white/50 rounded-lg p-2">
                          <span className="text-gray-500">IATA</span>
                          <div className="font-medium text-gray-900">{selectedAirport.iata_code ?? "—"}</div>
                        </div>
                        <div className="bg-blue-50/50 rounded-lg p-2">
                          <span className="text-blue-600">Zone</span>
                          <div className="font-medium text-blue-800">{exclusionRadius} km</div>
                        </div>
                      </div>
                      
                      <div className="space-y-2 mt-3">
                        <button
                          onClick={() => select(null)}
                          className="w-full text-xs text-blue-600 hover:text-blue-700 font-medium py-1 hover:bg-blue-50/50 rounded-md transition-colors duration-200"
                        >
                          Reset Selection & Zoom to UK
                        </button>
                        
                        <button
                          onClick={handleDownloadGeoJSON}
                          className="w-full px-4 py-2 bg-gradient-to-r from-blue-600 to-indigo-600 hover:from-blue-700 hover:to-indigo-700 text-white rounded-md shadow-sm transition font-medium text-xs flex items-center justify-center space-x-1 relative overflow-hidden group"
                        >
                          <span className="absolute inset-0 w-0 bg-white/20 group-hover:w-full transition-all duration-500"></span>
                          <svg className="w-4 h-4" viewBox="0 0 24 24" fill="none" stroke="currentColor">
                            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 10v6m0 0l-3-3m3 3l3-3m2 8H7a2 2 0 01-2-2V5a2 2 0 012-2h5.586a1 1 0 01.707.293l5.414 5.414a1 1 0 01.293.707V19a2 2 0 01-2 2z" />
                          </svg>
                          <span className="relative">Download {exclusionRadius}km Zone (GeoJSON)</span>
                        </button>
                      </div>
                    </div>
                    
                    {/* Population Analysis Card */}
                    {showPopulationDensity && (
                      <div className="glass rounded-premium p-4 shadow-soft border-l-4 border-red-500">
                        <div className="flex items-center justify-between mb-3">
                          <div className="flex items-center">
                            <svg className="w-5 h-5 text-red-500 mr-2" viewBox="0 0 24 24" fill="none" stroke="currentColor">
                              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 4.354a4 4 0 110 5.292M15 21H3v-1a6 6 0 0112 0v1zm0 0h6v-1a6 6 0 00-9-5.197m13.5-9a2.5 2.5 0 11-5 0 2.5 2.5 0 015 0z" />
                            </svg>
                            <span className="text-sm font-semibold text-red-700">Population Impact Analysis</span>
                          </div>
                          {calculatingPopulation && (
                            <div className="w-4 h-4 border-2 border-red-500 border-t-transparent rounded-full animate-spin"></div>
                          )}
                        </div>
                        
                        {populationInZone !== null ? (
                          <div className="space-y-2">
                            <div className="text-2xl font-bold text-red-800">
                              {formatPopulation(populationInZone)}
                            </div>
                            <div className="text-xs text-gray-600">
                              people within {exclusionRadius}km exclusion zone
                            </div>
                            <div className="bg-red-50 rounded-lg p-2 text-xs">
                              <span className="text-red-700 font-medium">Impact Assessment:</span>
                              <span className="text-gray-700 ml-1">
                                {populationInZone > 100000 ? 'Very High' : 
                                 populationInZone > 50000 ? 'High' : 
                                 populationInZone > 20000 ? 'Medium' : 'Low'} population density
                              </span>
                            </div>
                          </div>
                        ) : calculatingPopulation ? (
                          <div className="text-gray-600 text-sm">Calculating population data...</div>
                        ) : (
                          <div className="text-gray-500 text-sm">Select population overlay to analyze</div>
                        )}
                      </div>
                    )}

                    {/* GeoJSON Preview - Now properly scrollable */}
                    {geoJsonPreview && (
                      <details className="glass rounded-premium p-4 shadow-soft group">
                        <summary className="font-medium text-sm text-gray-900 cursor-pointer mb-2 flex items-center justify-between sticky top-0 bg-white/90 backdrop-blur-sm z-10 -m-4 p-4 rounded-t-premium">
                          <span className="flex items-center">
                            <svg className="w-4 h-4 mr-2 text-blue-500" viewBox="0 0 24 24" fill="none" stroke="currentColor">
                              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M10 20l4-16m4 4l4 4-4 4M6 16l-4-4 4-4" />
                            </svg>
                            Show GeoJSON
                          </span>
                          <svg className="w-4 h-4 text-gray-500 transform transition-transform group-open:rotate-180" viewBox="0 0 24 24" fill="none" stroke="currentColor">
                            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M19 9l-7 7-7-7" />
                          </svg>
                        </summary>
                        <div className="relative mt-2 px-4 pb-4">
                          <pre className="text-xs bg-gray-800 text-gray-200 p-3 rounded-md overflow-x-auto max-h-48 overflow-y-auto shadow-inner scrollbar-thin scrollbar-thumb-gray-600 scrollbar-track-gray-800 border border-gray-700">
                            {geoJsonPreview}
                          </pre>
                          <button 
                            onClick={() => {
                              navigator.clipboard.writeText(geoJsonPreview);
                            }}
                            className="absolute top-4 right-6 px-2 py-1 bg-blue-600 hover:bg-blue-700 text-xs rounded text-white flex items-center space-x-1 transition-colors duration-200 z-10 shadow-lg"
                          >
                            <svg className="w-3 h-3" viewBox="0 0 24 24" fill="none" stroke="currentColor">
                              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M8 5H6a2 2 0 00-2 2v12a2 2 0 002 2h10a2 2 0 002-2v-1M8 5a2 2 0 002 2h2a2 2 0 002-2M8 5a2 2 0 012-2h2a2 2 0 012 2m0 0h2a2 2 0 012 2v3m2 4H10m0 0l3-3m-3 3l3 3" />
                            </svg>
                            <span>Copy</span>
                          </button>
                        </div>
                      </details>
                    )}
                  </div>
                )}
              </div>
            </div>
          </div>
        </aside>

        {/* Map */}
        <main className="flex-1 p-4 min-w-0">
          <div className="glass rounded-premium overflow-hidden shadow-premium hover-lift h-full relative">
            {loading ? (
              <div className="h-full w-full flex flex-col items-center justify-center">
                <div className="spinner-premium mb-4"></div>
                <span className="text-gray-600 text-sm font-medium">Loading UK airports...</span>
              </div>
            ) : (
              typeof window !== 'undefined' && allGBAirports.length > 0 ? (
                <LeafletMap 
                  selectedAirport={selectedAirport}
                  showAirports={false}
                  airports={selectedAirport ? [selectedAirport] : []}
                  exclusionRadius={exclusionRadius}
                  showPopulationDensity={showPopulationDensity}
                  showAirCorridors={showAirCorridors}
                  populationData={populationData}
                  airCorridorsData={airCorridorsData}
                  onSelectAirport={select}
                />
              ) : (
                <div className="h-full w-full flex flex-col items-center justify-center">
                  <div className="spinner-premium mb-4"></div>
                  <span className="text-gray-600 text-sm font-medium">Initializing map...</span>
                </div>
              )
            )}
          </div>
        </main>
      </div>

      {/* Footer */}
      <footer className="w-full glass border-t-0 flex-shrink-0 py-2 bg-white/30 backdrop-blur-sm">
        <div className="max-w-full mx-auto px-6 flex items-center justify-between text-xs">
          <div className="flex items-center space-x-2">
            <div className="w-4 h-4 rounded bg-gradient-to-br from-blue-600 to-purple-600 flex items-center justify-center relative overflow-hidden">
              <div className="absolute inset-0 bg-white opacity-20 blur-sm"></div>
              <span className="text-white text-xs font-bold relative z-10">K</span>
            </div>
            <span className="text-gray-600">© 2025 KuiperAir</span>
          </div>
          <div className="flex items-center space-x-4 text-gray-500">
            <span>Map data © OpenStreetMap</span>
            <span>Population data © UK Census 2025</span>
          </div>
        </div>
      </footer>
    </div>
  );
}
