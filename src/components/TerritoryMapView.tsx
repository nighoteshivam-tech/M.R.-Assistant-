import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  APIProvider,
  AdvancedMarker,
  InfoWindow,
  Map as GoogleMap,
  Pin,
  useAdvancedMarkerRef,
  useMap,
  useMapsLibrary,
} from '@vis.gl/react-google-maps';
import {
  ExternalLink,
  Loader2,
  MapPin,
  Navigation,
  Pin as PinIcon,
  Plus,
  Route as RouteIcon,
  Search,
  Trash2,
  X,
} from 'lucide-react';
import type { BaseDoctor, DoctorMapPin, DoctorSchedule } from '../types';
import { useAutocompleteSuggestions } from '../hooks/useAutocompleteSuggestions';
import { getFormattedTimeDisplay, hasSchedule } from '../utils/schedule';

interface TerritoryMapViewProps {
  allDoctors: BaseDoctor[];
  locationCounts: [string, number][];
  visitedSet: Set<number>;
  schedulesMap: Record<number, DoctorSchedule>;
  mapPins: Record<number, DoctorMapPin>;
  initialFocusDoctorSr?: number | null;
  onSaveMapPin: (pin: DoctorMapPin) => void;
  onDeleteMapPin: (doctorSr: number) => void;
  onToggleVisited: (sr: number) => void;
  onOpenScheduleModal: (sr: number) => void;
  onClearInitialFocus?: () => void;
}

const DEFAULT_CENTER = { lat: 19.8762, lng: 75.3433 }; // Chhatrapati Sambhajinagar city center
const MAPS_API_KEY = (import.meta.env.VITE_GOOGLE_MAPS_API_KEY as string | undefined)?.trim() ?? '';

interface RouteSummary {
  distanceMeters: number;
  durationMillis: number;
}

function serializeEndpoint(pt: google.maps.LatLngLiteral | null): string {
  if (!pt) return '';
  return `${pt.lat.toFixed(6)},${pt.lng.toFixed(6)}`;
}

function isQuotaError(err: unknown): boolean {
  const msg = err instanceof Error ? err.message : String(err);
  return /RESOURCE_EXHAUSTED|OVER_QUERY_LIMIT|QuotaExceeded|429/i.test(msg);
}

/**
 * Renders a single clickable AdvancedMarker with an anchored InfoWindow.
 */
const DoctorPinMarker: React.FC<{
  pin: DoctorMapPin;
  doctor?: BaseDoctor;
  isVisited: boolean;
  isSelected: boolean;
  routeOrder: number | null;
  scheduleLabel: string;
  onSelect: () => void;
  onClose: () => void;
  onToggleRoute: () => void;
  onToggleVisited: () => void;
  onEditSchedule: () => void;
  onDeletePin: () => void;
}> = ({
  pin,
  doctor,
  isVisited,
  isSelected,
  routeOrder,
  scheduleLabel,
  onSelect,
  onClose,
  onToggleRoute,
  onToggleVisited,
  onEditSchedule,
  onDeletePin,
}) => {
  const [markerRef, marker] = useAdvancedMarkerRef();

  const pinBg =
    routeOrder !== null
      ? '#4338ca'
      : isVisited
        ? '#047857'
        : '#0f766e';
  const pinBorder =
    routeOrder !== null
      ? '#312e81'
      : isVisited
        ? '#064e3b'
        : '#115e59';

  return (
    <>
      <AdvancedMarker
        ref={markerRef}
        position={{ lat: pin.lat, lng: pin.lng }}
        title={doctor ? `#${doctor.sr} DR. ${doctor.name}` : pin.label}
        onClick={onSelect}
        zIndex={isSelected ? 50 : routeOrder !== null ? 30 : 10}
      >
        <Pin
          background={pinBg}
          borderColor={pinBorder}
          glyphColor="#ffffff"
          glyphText={routeOrder !== null ? String(routeOrder) : String(pin.doctorSr)}
          scale={isSelected ? 1.2 : 1}
        />
      </AdvancedMarker>
      {isSelected && marker && (
        <InfoWindow anchor={marker} maxWidth={270} onCloseClick={onClose}>
          <div className="p-1 space-y-2 text-slate-900 font-sans">
            <div>
              <div className="text-xs font-bold leading-snug">
                #{pin.doctorSr} {doctor ? `DR. ${doctor.name}` : pin.label}
              </div>
              {doctor && (
                <div className="text-[11px] font-semibold text-teal-800">{doctor.location}</div>
              )}
              <div className="text-[11px] text-slate-600 mt-0.5">{pin.label}</div>
              {pin.address && (
                <div className="text-[10px] text-slate-500 mt-0.5 leading-snug">{pin.address}</div>
              )}
              {scheduleLabel && (
                <div className="text-[10px] font-medium text-indigo-700 mt-1">{scheduleLabel}</div>
              )}
            </div>
            <div className="flex flex-wrap gap-1.5 pt-1 border-t border-slate-100">
              <button
                type="button"
                onClick={onToggleRoute}
                className={`px-2 py-1 text-[10px] font-semibold rounded border transition-colors ${
                  routeOrder !== null
                    ? 'bg-indigo-700 text-white border-indigo-700'
                    : 'bg-indigo-50 text-indigo-800 border-indigo-200 hover:bg-indigo-100'
                }`}
              >
                {routeOrder !== null ? `Stop #${routeOrder} (Remove)` : '+ Add Stop'}
              </button>
              <button
                type="button"
                onClick={onToggleVisited}
                className={`px-2 py-1 text-[10px] font-semibold rounded border transition-colors ${
                  isVisited
                    ? 'bg-emerald-700 text-white border-emerald-700'
                    : 'bg-slate-50 text-slate-700 border-slate-200 hover:bg-slate-100'
                }`}
              >
                {isVisited ? 'Visited' : 'Mark Visited'}
              </button>
              <button
                type="button"
                onClick={onEditSchedule}
                className="px-2 py-1 text-[10px] font-semibold rounded border border-slate-200 bg-white text-slate-700 hover:bg-slate-50"
              >
                Schedule
              </button>
              <a
                href={`https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(
                  `${pin.label} ${pin.address || ''}`
                )}&query_place_id=${encodeURIComponent(pin.placeId)}`}
                target="_blank"
                rel="noopener noreferrer"
                className="px-2 py-1 text-[10px] font-semibold rounded border border-slate-200 bg-slate-900 text-white hover:bg-slate-800 inline-flex items-center gap-1"
              >
                <ExternalLink size={10} />
                <span>Maps</span>
              </a>
              <button
                type="button"
                onClick={onDeletePin}
                className="px-2 py-1 text-[10px] font-semibold rounded border border-rose-200 bg-rose-50 text-rose-700 hover:bg-rose-100"
              >
                Unpin
              </button>
            </div>
          </div>
        </InfoWindow>
      )}
    </>
  );
};

/**
 * Modern Routes API polyline renderer using useMapsLibrary('routes') and Route.computeRoutes().
 */
const MultiStopRouteLayer: React.FC<{
  stops: DoctorMapPin[];
  onSummary: (summary: RouteSummary | null, error: string | null, loading: boolean) => void;
}> = ({ stops, onSummary }) => {
  const map = useMap();
  const routesLib = useMapsLibrary('routes');
  const polylinesRef = useRef<google.maps.Polyline[]>([]);
  const lastKeyRef = useRef<string | null>(null);
  const inFlightRef = useRef<{
    key: string;
    promise: ReturnType<typeof google.maps.routes.Route.computeRoutes>;
  } | null>(null);
  const onSummaryRef = useRef(onSummary);
  const stopsRef = useRef(stops);

  useEffect(() => {
    onSummaryRef.current = onSummary;
    stopsRef.current = stops;
  });

  const originKey = stops.length >= 2 ? serializeEndpoint({ lat: stops[0].lat, lng: stops[0].lng }) : '';
  const destinationKey =
    stops.length >= 2 ? serializeEndpoint({ lat: stops[stops.length - 1].lat, lng: stops[stops.length - 1].lng }) : '';
  const intermediatesKey =
    stops.length >= 3
      ? stops
          .slice(1, -1)
          .map((s) => serializeEndpoint({ lat: s.lat, lng: s.lng }))
          .join('|')
      : '';

  useEffect(() => {
    if (!originKey || !destinationKey) {
      polylinesRef.current.forEach((p) => p.setMap(null));
      polylinesRef.current = [];
      lastKeyRef.current = null;
      inFlightRef.current = null;
      onSummaryRef.current(null, null, false);
      return;
    }

    if (!routesLib || !map) {
      return;
    }

    const requestKey = `${originKey}->${intermediatesKey}->${destinationKey}:DRIVING`;
    if (lastKeyRef.current === requestKey) {
      polylinesRef.current.forEach((p) => {
        if (p.getMap() !== map) p.setMap(map);
      });
      return;
    }

    let cancelled = false;
    let activePromise: ReturnType<typeof google.maps.routes.Route.computeRoutes>;

    if (inFlightRef.current?.key === requestKey) {
      activePromise = inFlightRef.current.promise;
    } else {
      polylinesRef.current.forEach((p) => p.setMap(null));
      polylinesRef.current = [];
      lastKeyRef.current = null;

      const currentStops = stopsRef.current;
      const intermediates = currentStops.slice(1, -1).map((s) => ({
        location: { lat: s.lat, lng: s.lng },
      }));

      const req: google.maps.routes.ComputeRoutesRequest = {
        origin: { lat: currentStops[0].lat, lng: currentStops[0].lng },
        destination: {
          lat: currentStops[currentStops.length - 1].lat,
          lng: currentStops[currentStops.length - 1].lng,
        },
        ...(intermediates.length > 0 ? { intermediates } : {}),
        travelMode: 'DRIVING' as google.maps.TravelModeString,
        fields: ['path', 'distanceMeters', 'durationMillis', 'viewport'],
      };

      activePromise = routesLib.Route.computeRoutes(req);
      inFlightRef.current = { key: requestKey, promise: activePromise };
    }

    onSummaryRef.current(null, null, true);

    activePromise
      .then(({ routes }) => {
        if (cancelled) return;
        if (inFlightRef.current?.key === requestKey) inFlightRef.current = null;
        lastKeyRef.current = requestKey;

        if (!routes || routes.length === 0) {
          onSummaryRef.current(null, 'No driving route found for the selected stops.', false);
          return;
        }

        const primaryRoute = routes[0];
        const created = primaryRoute.createPolylines();
        created.forEach((polyline: google.maps.Polyline) => {
          polyline.setOptions({
            strokeColor: '#0f766e',
            strokeWeight: 5,
            strokeOpacity: 0.9,
          });
          polyline.setMap(map);
        });
        polylinesRef.current = created;

        if (primaryRoute.viewport) {
          map.fitBounds(primaryRoute.viewport, 48);
        }

        onSummaryRef.current(
          {
            distanceMeters: primaryRoute.distanceMeters ?? 0,
            durationMillis: primaryRoute.durationMillis ?? 0,
          },
          null,
          false
        );
      })
      .catch((err: unknown) => {
        if (cancelled) return;
        if (inFlightRef.current?.key === requestKey) inFlightRef.current = null;
        lastKeyRef.current = requestKey;
        if (isQuotaError(err)) {
          window.dispatchEvent(new CustomEvent('gmp-quota-exceeded'));
        }
        console.error('Error computing routes:', err);
        onSummaryRef.current(
          null,
          'Unable to calculate route. Please check network or API quota.',
          false
        );
      });

    return () => {
      cancelled = true;
    };
  }, [routesLib, map, originKey, destinationKey, intermediatesKey]);

  useEffect(() => {
    return () => {
      polylinesRef.current.forEach((p) => p.setMap(null));
      polylinesRef.current = [];
    };
  }, []);

  return null;
};

/**
 * Pans the map when focus target changes.
 */
const MapCameraController: React.FC<{ focusTarget: google.maps.LatLngLiteral | null; pins: DoctorMapPin[] }> = ({
  focusTarget,
  pins,
}) => {
  const map = useMap();
  const hasFittedRef = useRef(false);

  const focusKey = focusTarget ? serializeEndpoint(focusTarget) : '';
  useEffect(() => {
    if (!map || !focusTarget) return;
    map.panTo(focusTarget);
    map.setZoom(15);
  }, [map, focusKey]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    if (!map || hasFittedRef.current || pins.length === 0) return;
    hasFittedRef.current = true;
    if (pins.length === 1) {
      map.panTo({ lat: pins[0].lat, lng: pins[0].lng });
      map.setZoom(14);
    }
  }, [map, pins.length]); // eslint-disable-line react-hooks/exhaustive-deps

  return null;
};

/**
 * Place search & clinic pinner using Places API (New) AutocompleteSuggestion + Place.fetchFields.
 */
const ClinicPlacePinner: React.FC<{
  targetDoctor: BaseDoctor | null;
  allDoctors: BaseDoctor[];
  onChangeTargetDoctor: (sr: number) => void;
  onPinSaved: (pin: DoctorMapPin) => void;
  onFocusLocation: (pos: google.maps.LatLngLiteral) => void;
}> = ({ targetDoctor, allDoctors, onChangeTargetDoctor, onPinSaved, onFocusLocation }) => {
  const placesLib = useMapsLibrary('places');
  const [searchInput, setSearchInput] = useState('');
  const [isFetchingPlace, setIsFetchingPlace] = useState(false);
  const [pinError, setPinError] = useState<string | null>(null);

  const requestOptions = useMemo<Partial<google.maps.places.AutocompleteRequest>>(
    () => ({
      includedRegionCodes: ['in'],
      locationBias: {
        center: DEFAULT_CENTER,
        radius: 50000,
      },
      language: 'en',
      region: 'IN',
    }),
    []
  );

  const { suggestions, isLoading, error, retry, resetSession } = useAutocompleteSuggestions(
    searchInput,
    requestOptions
  );

  useEffect(() => {
    if (targetDoctor) {
      setSearchInput(`Dr ${targetDoctor.name} ${targetDoctor.location} Chhatrapati Sambhajinagar`);
      setPinError(null);
    }
  }, [targetDoctor?.sr]); // eslint-disable-line react-hooks/exhaustive-deps

  const handleSelectPrediction = useCallback(
    async (suggestion: google.maps.places.AutocompleteSuggestion) => {
      if (!placesLib || !suggestion.placePrediction || !targetDoctor) return;
      setIsFetchingPlace(true);
      setPinError(null);
      try {
        const place = suggestion.placePrediction.toPlace();
        await place.fetchFields({
          fields: ['id', 'displayName', 'formattedAddress', 'location'],
        });
        const loc = place.location;
        if (!loc) {
          setPinError('Selected place has no map coordinates. Try another result.');
          return;
        }
        const lat = typeof loc.lat === 'function' ? loc.lat() : Number(loc.lat);
        const lng = typeof loc.lng === 'function' ? loc.lng() : Number(loc.lng);
        const pin: DoctorMapPin = {
          doctorSr: targetDoctor.sr,
          placeId: place.id || suggestion.placePrediction.placeId || `pin_${targetDoctor.sr}`,
          label: place.displayName || suggestion.placePrediction.mainText?.text || `DR. ${targetDoctor.name}`,
          address: place.formattedAddress || suggestion.placePrediction.text?.text || targetDoctor.location,
          lat,
          lng,
          coordsUpdatedAt: new Date().toISOString(),
        };
        onPinSaved(pin);
        onFocusLocation({ lat, lng });
        resetSession();
        setSearchInput('');
      } catch (err: unknown) {
        if (isQuotaError(err)) {
          window.dispatchEvent(new CustomEvent('gmp-quota-exceeded'));
        }
        console.error('Place detail fetch failed:', err);
        setPinError('Could not load place details. Please try again.');
      } finally {
        setIsFetchingPlace(false);
      }
    },
    [placesLib, targetDoctor, onPinSaved, onFocusLocation, resetSession]
  );

  return (
    <div className="p-3.5 rounded-xl border border-slate-200 bg-slate-50/70 space-y-2.5">
      <div className="flex items-center justify-between gap-2">
        <span className="text-[11px] font-bold uppercase tracking-wider text-slate-600 flex items-center gap-1.5">
          <PinIcon size={12} className="text-teal-700" />
          <span>Pin Clinic via Google Places</span>
        </span>
      </div>

      <div>
        <label htmlFor="mapDoctorSelect" className="block text-[11px] font-medium text-slate-600 mb-1">
          Select Doctor to Pin
        </label>
        <select
          id="mapDoctorSelect"
          value={targetDoctor?.sr ?? ''}
          onChange={(e) => onChangeTargetDoctor(Number(e.target.value))}
          className="w-full h-9 px-2.5 bg-white border border-slate-200 rounded-lg text-xs text-slate-900 focus:outline-none focus:ring-2 focus:ring-teal-500/30 focus:border-teal-600"
        >
          {allDoctors.map((doc) => (
            <option key={doc.sr} value={doc.sr}>
              #{doc.sr} DR. {doc.name} ({doc.location})
            </option>
          ))}
        </select>
      </div>

      <div className="relative">
        <label htmlFor="mapPlacesSearch" className="block text-[11px] font-medium text-slate-600 mb-1">
          Search Real Clinic or Pharmacy Address
        </label>
        <div className="relative">
          <Search size={13} className="absolute left-2.5 top-1/2 -translate-y-1/2 text-slate-400 pointer-events-none" />
          <input
            id="mapPlacesSearch"
            type="text"
            value={searchInput}
            onChange={(e) => setSearchInput(e.target.value)}
            placeholder="Search clinic, hospital, or landmark..."
            className="w-full h-9 pl-8 pr-8 bg-white border border-slate-200 rounded-lg text-xs text-slate-900 focus:outline-none focus:ring-2 focus:ring-teal-500/30 focus:border-teal-600"
          />
          {searchInput && (
            <button
              type="button"
              onClick={() => {
                setSearchInput('');
                resetSession();
              }}
              aria-label="Clear place search"
              className="absolute right-2 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-700"
            >
              <X size={13} />
            </button>
          )}
        </div>

        {(isLoading || isFetchingPlace) && (
          <div className="mt-1.5 text-[11px] text-slate-500 flex items-center gap-1.5">
            <Loader2 size={12} className="animate-spin text-teal-700" />
            <span>{isFetchingPlace ? 'Pinning clinic coordinates...' : 'Searching Google Places...'}</span>
          </div>
        )}

        {(error || pinError) && (
          <div role="alert" className="mt-1.5 text-[11px] text-rose-700 bg-rose-50 border border-rose-200 rounded-lg px-2.5 py-1.5 flex items-center justify-between gap-2">
            <span>{pinError || 'Places lookup failed. Check connection or quota.'}</span>
            {error && (
              <button type="button" onClick={retry} className="underline font-semibold shrink-0">
                Retry
              </button>
            )}
          </div>
        )}

        {suggestions.length > 0 && (
          <ul className="mt-1.5 bg-white border border-slate-200 rounded-lg divide-y divide-slate-100 max-h-48 overflow-y-auto shadow-sm">
            {suggestions.map((suggestion) => {
              const pred = suggestion.placePrediction;
              if (!pred) return null;
              return (
                <li key={pred.placeId || pred.text.text}>
                  <button
                    type="button"
                    onClick={() => void handleSelectPrediction(suggestion)}
                    className="w-full text-left px-3 py-2 hover:bg-teal-50/70 transition-colors"
                  >
                    <div className="text-xs font-semibold text-slate-900 truncate">
                      {pred.mainText?.text || pred.text.text}
                    </div>
                    {pred.secondaryText?.text && (
                      <div className="text-[11px] text-slate-500 truncate">{pred.secondaryText.text}</div>
                    )}
                  </button>
                </li>
              );
            })}
          </ul>
        )}
      </div>
    </div>
  );
};

export const TerritoryMapView: React.FC<TerritoryMapViewProps> = ({
  allDoctors,
  locationCounts,
  visitedSet,
  schedulesMap,
  mapPins,
  initialFocusDoctorSr,
  onSaveMapPin,
  onDeleteMapPin,
  onToggleVisited,
  onOpenScheduleModal,
  onClearInitialFocus,
}) => {
  const [selectedArea, setSelectedArea] = useState<string>('ALL');
  const [targetDoctorSr, setTargetDoctorSr] = useState<number>(() => initialFocusDoctorSr ?? allDoctors[0]?.sr ?? 1);
  const [selectedPinSr, setSelectedPinSr] = useState<number | null>(null);
  const [routeOrderSrs, setRouteOrderSrs] = useState<number[]>([]);
  const [focusTarget, setFocusTarget] = useState<google.maps.LatLngLiteral | null>(null);
  const [routeSummary, setRouteSummary] = useState<RouteSummary | null>(null);
  const [routeError, setRouteError] = useState<string | null>(null);
  const [routeLoading, setRouteLoading] = useState<boolean>(false);

  const doctorBySr = useMemo(() => {
    const rec: Record<number, BaseDoctor> = {};
    allDoctors.forEach((d) => {
      rec[d.sr] = d;
    });
    return rec;
  }, [allDoctors]);

  useEffect(() => {
    if (initialFocusDoctorSr) {
      setTargetDoctorSr(initialFocusDoctorSr);
      const existingPin = mapPins[initialFocusDoctorSr];
      if (existingPin) {
        setSelectedPinSr(initialFocusDoctorSr);
        setFocusTarget({ lat: existingPin.lat, lng: existingPin.lng });
      }
      onClearInitialFocus?.();
    }
  }, [initialFocusDoctorSr, mapPins, onClearInitialFocus]);

  const targetDoctor = doctorBySr[targetDoctorSr] ?? allDoctors[0] ?? null;

  const pinnedList = useMemo(() => {
    return Object.values(mapPins)
      .filter((pin) => {
        if (selectedArea === 'ALL') return true;
        return doctorBySr[pin.doctorSr]?.location === selectedArea;
      })
      .sort((a, b) => a.doctorSr - b.doctorSr);
  }, [mapPins, selectedArea, doctorBySr]);

  const routeStops = useMemo(() => {
    return routeOrderSrs.map((sr) => mapPins[sr]).filter((p): p is DoctorMapPin => Boolean(p));
  }, [routeOrderSrs, mapPins]);

  const handleToggleRouteStop = useCallback((sr: number) => {
    setRouteOrderSrs((prev) =>
      prev.includes(sr) ? prev.filter((item) => item !== sr) : [...prev, sr]
    );
  }, []);

  const handleRouteSummary = useCallback(
    (summary: RouteSummary | null, error: string | null, loading: boolean) => {
      setRouteSummary(summary);
      setRouteError(error);
      setRouteLoading(loading);
    },
    []
  );

  const externalDirectionsUrl = useMemo(() => {
    if (routeStops.length < 2) return null;
    const origin = `${routeStops[0].lat},${routeStops[0].lng}`;
    const dest = `${routeStops[routeStops.length - 1].lat},${routeStops[routeStops.length - 1].lng}`;
    const waypoints = routeStops
      .slice(1, -1)
      .map((s) => `${s.lat},${s.lng}`)
      .join('|');
    const base = `https://www.google.com/maps/dir/?api=1&travelmode=driving&origin=${encodeURIComponent(origin)}&destination=${encodeURIComponent(dest)}`;
    return waypoints ? `${base}&waypoints=${encodeURIComponent(waypoints)}` : base;
  }, [routeStops]);

  const totalPinnedCount = Object.keys(mapPins).length;

  if (!MAPS_API_KEY) {
    return (
      <section className="bg-white rounded-xl border border-slate-200 p-6 text-center space-y-2">
        <MapPin size={28} className="mx-auto text-slate-400" />
        <h2 className="text-base font-bold text-slate-900">Google Maps API Key Not Configured</h2>
        <p className="text-xs text-slate-600 max-w-md mx-auto">
          Enable Google Maps in AI Studio settings to activate interactive clinic pinning and multi-stop call route planning.
        </p>
      </section>
    );
  }

  return (
    <APIProvider
      apiKey={MAPS_API_KEY}
      language="en"
      region="IN"
      libraries={['marker', 'places', 'routes']}
    >
      <section className="space-y-4">
        {/* Header Bar */}
        <div className="bg-white rounded-xl border border-slate-200 p-4 sm:p-5 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
          <div>
            <h2 className="text-base sm:text-lg font-bold text-slate-900 flex items-center gap-2">
              <MapPin size={18} className="text-teal-700" />
              <span>Territory Clinic Map &amp; Call Route Planner</span>
            </h2>
            <p className="text-xs text-slate-500 mt-0.5">
              Search real clinic locations using Google Places, save pins per doctor, and compute multi-stop driving routes across Chhatrapati Sambhajinagar.
            </p>
          </div>
          <div className="flex items-center gap-2 shrink-0">
            <select
              aria-label="Filter pinned clinics by area"
              value={selectedArea}
              onChange={(e) => setSelectedArea(e.target.value)}
              className="h-9 px-2.5 bg-slate-50 border border-slate-200 rounded-lg text-xs font-medium text-slate-800 focus:outline-none focus:ring-2 focus:ring-teal-500/30"
            >
              <option value="ALL">All Areas ({totalPinnedCount} pinned)</option>
              {locationCounts.map(([loc]) => {
                const count = Object.values(mapPins).filter(
                  (p) => doctorBySr[p.doctorSr]?.location === loc
                ).length;
                return (
                  <option key={loc} value={loc}>
                    {loc} ({count})
                  </option>
                );
              })}
            </select>
          </div>
        </div>

        {/* Main 2-column Workspace */}
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 items-start">
          {/* Left Controls */}
          <div className="lg:col-span-4 space-y-4">
            <ClinicPlacePinner
              targetDoctor={targetDoctor}
              allDoctors={allDoctors}
              onChangeTargetDoctor={setTargetDoctorSr}
              onPinSaved={(pin) => {
                onSaveMapPin(pin);
                setSelectedPinSr(pin.doctorSr);
              }}
              onFocusLocation={setFocusTarget}
            />

            {/* Multi-Stop Route Summary Card */}
            <div className="bg-white rounded-xl border border-slate-200 p-3.5 space-y-2.5">
              <div className="flex items-center justify-between gap-2">
                <h3 className="text-xs font-bold uppercase tracking-wider text-slate-600 flex items-center gap-1.5">
                  <RouteIcon size={13} className="text-indigo-700" />
                  <span>Route Stops ({routeStops.length})</span>
                </h3>
                {routeStops.length > 0 && (
                  <button
                    type="button"
                    onClick={() => setRouteOrderSrs([])}
                    className="text-[11px] font-semibold text-rose-700 hover:underline"
                  >
                    Clear Route
                  </button>
                )}
              </div>

              {routeStops.length === 0 ? (
                <p className="text-[11px] text-slate-500 leading-relaxed">
                  Pin two or more doctor clinics below, then tap <strong>+ Route</strong> to calculate a multi-stop driving route.
                </p>
              ) : (
                <ol className="space-y-1.5">
                  {routeStops.map((stop, idx) => {
                    const doc = doctorBySr[stop.doctorSr];
                    return (
                      <li
                        key={stop.doctorSr}
                        className="flex items-center justify-between gap-2 text-xs bg-indigo-50/70 border border-indigo-100 rounded-lg px-2.5 py-1.5"
                      >
                        <div className="min-w-0 flex items-center gap-2">
                          <span className="w-5 h-5 rounded-full bg-indigo-700 text-white text-[10px] font-bold flex items-center justify-center shrink-0 font-mono">
                            {idx + 1}
                          </span>
                          <span className="truncate font-semibold text-slate-800">
                            {doc ? `DR. ${doc.name}` : stop.label}
                          </span>
                        </div>
                        <button
                          type="button"
                          onClick={() => handleToggleRouteStop(stop.doctorSr)}
                          aria-label={`Remove stop ${idx + 1}`}
                          className="text-slate-400 hover:text-rose-700 shrink-0"
                        >
                          <X size={13} />
                        </button>
                      </li>
                    );
                  })}
                </ol>
              )}

              {routeLoading && (
                <div className="text-[11px] text-indigo-700 flex items-center gap-1.5 pt-1">
                  <Loader2 size={12} className="animate-spin" />
                  <span>Calculating driving route...</span>
                </div>
              )}

              {routeError && (
                <div className="text-[11px] text-rose-700 bg-rose-50 border border-rose-200 rounded-lg px-2.5 py-1.5">
                  {routeError}
                </div>
              )}

              {routeSummary && (
                <div className="pt-2 border-t border-slate-100 flex items-center justify-between gap-2">
                  <div className="text-xs">
                    <span className="font-mono font-bold text-slate-900">
                      {(routeSummary.distanceMeters / 1000).toFixed(1)} km
                    </span>
                    <span className="text-slate-400 mx-1.5">·</span>
                    <span className="font-mono font-bold text-teal-800">
                      {Math.max(1, Math.round(routeSummary.durationMillis / 60000))} min
                    </span>
                  </div>
                  {externalDirectionsUrl && (
                    <a
                      href={externalDirectionsUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="h-7 px-2.5 bg-slate-900 hover:bg-slate-800 text-white text-[11px] font-semibold rounded-md inline-flex items-center gap-1"
                    >
                      <Navigation size={11} />
                      <span>Navigate</span>
                    </a>
                  )}
                </div>
              )}
            </div>

            {/* Pinned Clinics List */}
            <div className="bg-white rounded-xl border border-slate-200 p-3.5 space-y-2.5">
              <div className="text-xs font-bold uppercase tracking-wider text-slate-600">
                Saved Clinic Pins ({pinnedList.length})
              </div>
              {pinnedList.length === 0 ? (
                <p className="text-[11px] text-slate-500">
                  No clinics pinned in this view yet. Use the Google Places search box above to pin a doctor&apos;s exact clinic.
                </p>
              ) : (
                <ul className="space-y-2 max-h-64 overflow-y-auto pr-1">
                  {pinnedList.map((pin) => {
                    const doc = doctorBySr[pin.doctorSr];
                    const routeIdx = routeOrderSrs.indexOf(pin.doctorSr);
                    const inRoute = routeIdx >= 0;
                    return (
                      <li
                        key={pin.doctorSr}
                        className={`p-2.5 rounded-lg border transition-colors ${
                          selectedPinSr === pin.doctorSr
                            ? 'border-teal-400 bg-teal-50/50'
                            : 'border-slate-200 bg-white'
                        }`}
                      >
                        <div className="flex items-start justify-between gap-2">
                          <button
                            type="button"
                            onClick={() => {
                              setSelectedPinSr(pin.doctorSr);
                              setFocusTarget({ lat: pin.lat, lng: pin.lng });
                            }}
                            className="text-left min-w-0 flex-1"
                          >
                            <div className="text-xs font-bold text-slate-900 truncate">
                              #{pin.doctorSr} {doc ? `DR. ${doc.name}` : pin.label}
                            </div>
                            <div className="text-[11px] text-slate-600 truncate">{pin.label}</div>
                          </button>
                          <div className="flex items-center gap-1 shrink-0">
                            <button
                              type="button"
                              onClick={() => handleToggleRouteStop(pin.doctorSr)}
                              className={`h-6 px-2 text-[10px] font-semibold rounded border inline-flex items-center gap-1 ${
                                inRoute
                                  ? 'bg-indigo-700 text-white border-indigo-700'
                                  : 'bg-slate-50 text-slate-700 border-slate-200 hover:bg-indigo-50'
                              }`}
                            >
                              {inRoute ? `#${routeIdx + 1}` : (
                                <>
                                  <Plus size={10} />
                                  <span>Route</span>
                                </>
                              )}
                            </button>
                            <button
                              type="button"
                              onClick={() => {
                                onDeleteMapPin(pin.doctorSr);
                                setRouteOrderSrs((prev) => prev.filter((id) => id !== pin.doctorSr));
                                if (selectedPinSr === pin.doctorSr) setSelectedPinSr(null);
                              }}
                              aria-label={`Remove pin for #${pin.doctorSr}`}
                              className="h-6 w-6 rounded border border-slate-200 text-slate-400 hover:text-rose-700 hover:bg-rose-50 inline-flex items-center justify-center"
                            >
                              <Trash2 size={11} />
                            </button>
                          </div>
                        </div>
                      </li>
                    );
                  })}
                </ul>
              )}
            </div>
          </div>

          {/* Interactive Google Map Canvas */}
          <div className="lg:col-span-8 bg-white rounded-xl border border-slate-200 overflow-hidden shadow-xs">
            <div className="w-full h-[460px] lg:h-[580px] relative" data-testid="territory-google-map">
              <GoogleMap
                mapId="DEMO_MAP_ID"
                defaultCenter={DEFAULT_CENTER}
                defaultZoom={12}
                gestureHandling="greedy"
                internalUsageAttributionIds={['gmp_mcp_codeassist_v1_aistudio']}
                className="w-full h-full"
              >
                <MapCameraController focusTarget={focusTarget} pins={pinnedList} />
                <MultiStopRouteLayer stops={routeStops} onSummary={handleRouteSummary} />
                {pinnedList.map((pin) => {
                  const doc = doctorBySr[pin.doctorSr];
                  const sched = schedulesMap[pin.doctorSr];
                  const scheduleLabel =
                    sched && hasSchedule(sched)
                      ? `${sched.daily ? 'Daily' : sched.days.join(', ')}${
                          getFormattedTimeDisplay(sched) ? ` · ${getFormattedTimeDisplay(sched)}` : ''
                        }`
                      : '';
                  const idx = routeOrderSrs.indexOf(pin.doctorSr);
                  return (
                    <DoctorPinMarker
                      key={pin.doctorSr}
                      pin={pin}
                      doctor={doc}
                      isVisited={visitedSet.has(pin.doctorSr)}
                      isSelected={selectedPinSr === pin.doctorSr}
                      routeOrder={idx >= 0 ? idx + 1 : null}
                      scheduleLabel={scheduleLabel}
                      onSelect={() => {
                        setSelectedPinSr(pin.doctorSr);
                        setFocusTarget({ lat: pin.lat, lng: pin.lng });
                      }}
                      onClose={() => setSelectedPinSr(null)}
                      onToggleRoute={() => handleToggleRouteStop(pin.doctorSr)}
                      onToggleVisited={() => onToggleVisited(pin.doctorSr)}
                      onEditSchedule={() => onOpenScheduleModal(pin.doctorSr)}
                      onDeletePin={() => {
                        onDeleteMapPin(pin.doctorSr);
                        setRouteOrderSrs((prev) => prev.filter((id) => id !== pin.doctorSr));
                        setSelectedPinSr(null);
                      }}
                    />
                  );
                })}
              </GoogleMap>
            </div>
            <div className="px-4 py-2 bg-slate-50 border-t border-slate-100 flex flex-wrap items-center justify-between gap-2 text-[11px] text-slate-500">
              <div className="flex items-center gap-3">
                <span className="inline-flex items-center gap-1">
                  <span className="w-2.5 h-2.5 rounded-full bg-teal-700" />
                  <span>Pinned Clinic</span>
                </span>
                <span className="inline-flex items-center gap-1">
                  <span className="w-2.5 h-2.5 rounded-full bg-emerald-700" />
                  <span>Visited</span>
                </span>
                <span className="inline-flex items-center gap-1">
                  <span className="w-2.5 h-2.5 rounded-full bg-indigo-700" />
                  <span>Route Stop</span>
                </span>
              </div>
              <span>Powered by Google Maps Platform</span>
            </div>
          </div>
        </div>
      </section>
    </APIProvider>
  );
};
