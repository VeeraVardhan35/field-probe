import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import L from 'leaflet';
import 'leaflet-draw';
import { Clock, Crosshair, Grid3X3, LocateFixed, MapPin, MousePointer2, Settings, User, X } from 'lucide-react';
import DripLines from './DripLines.jsx';
import GridOverlay from './GridOverlay.jsx';
import LayoutDrawer from './LayoutDrawer.jsx';
import ReadingMarkers from './ReadingMarkers.jsx';

const DEFAULT_CENTER = [20.5937, 78.9629];
const MAX_MAP_ZOOM = 24;

/** Leaflet expects an object; API may return a JSON string. */
function normalizeLayoutPolygon(poly) {
  if (poly == null) return null;
  if (typeof poly === 'string') {
    try {
      return JSON.parse(poly);
    } catch {
      return null;
    }
  }
  return poly;
}

delete L.Icon.Default.prototype._getIconUrl;
L.Icon.Default.mergeOptions({
  iconRetinaUrl: 'https://unpkg.com/leaflet@1.9.4/dist/images/marker-icon-2x.png',
  iconUrl: 'https://unpkg.com/leaflet@1.9.4/dist/images/marker-icon.png',
  shadowUrl: 'https://unpkg.com/leaflet@1.9.4/dist/images/marker-shadow.png',
});

export default function MapPanel({
  selectedLayoutId,
  selectedLayout,
  grid,
  dripLines,
  allReadings,
  selectedCellId,
  targetCell,
  onSelectCell,
  isDrawing,
  onCancelDrawing,
  onCreateLayout,
  onError,
  loading,
}) {
  const mapElementRef = useRef(null);
  const mapRef = useRef(null);
  const layoutLayerRef = useRef(null);
  const maskLayerRef = useRef(null);
  const focusKeyRef = useRef('');
  const allReadingsRef = useRef([]);
  const [mapReady, setMapReady] = useState(false);
  const [showLoadingOverlay, setShowLoadingOverlay] = useState(false);
  const [selectingCell, setSelectingCell] = useState(false);

  const normalizedLayoutPolygon = useMemo(
    () => normalizeLayoutPolygon(selectedLayout?.polygon),
    [selectedLayout?.polygon],
  );

  const layoutPolygonSig = useMemo(() => {
    if (!normalizedLayoutPolygon) return '';
    try {
      return JSON.stringify(normalizedLayoutPolygon);
    } catch {
      return '';
    }
  }, [normalizedLayoutPolygon]);

  useEffect(() => {
    allReadingsRef.current = allReadings || [];
  }, [allReadings]);

  useEffect(() => {
    if (mapRef.current || !mapElementRef.current) return;
    let cancelled = false;

    const mapOptions = {
      center: DEFAULT_CENTER,
      zoom: 5,
      maxZoom: MAX_MAP_ZOOM,
      zoomControl: false,
      doubleClickZoom: false,
      preferCanvas: false,
    };

    const map = L.map(mapElementRef.current, mapOptions);

    L.control.zoom({ position: 'bottomright' }).addTo(map);
    map.createPane('maskPane');
    map.getPane('maskPane').style.zIndex = 420;
    map.createPane('gridPane');
    map.getPane('gridPane').style.zIndex = 430;
    map.createPane('dripPane');
    map.getPane('dripPane').style.zIndex = 470;
    map.getPane('dripPane').style.pointerEvents = 'none';
    map.createPane('selectedCellPane');
    map.getPane('selectedCellPane').style.zIndex = 750;
    map.getPane('selectedCellPane').style.pointerEvents = 'none';

    L.tileLayer('https://{s}.basemaps.cartocdn.com/dark_all/{z}/{x}/{y}{r}.png', {
      attribution: '&copy; OpenStreetMap contributors &copy; CARTO',
      maxNativeZoom: 20,
      maxZoom: MAX_MAP_ZOOM,
    }).addTo(map);

    mapRef.current = map;
    setMapReady(true);
    window.requestAnimationFrame(() => {
      if (!cancelled && mapRef.current === map) {
        map.invalidateSize();
      }
    });

    return () => {
      cancelled = true;
      setMapReady(false);
      layoutLayerRef.current = null;
      maskLayerRef.current = null;
      map.remove();
      mapRef.current = null;
    };
  }, []);

  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;
    if (layoutLayerRef.current) {
      layoutLayerRef.current.remove();
      layoutLayerRef.current = null;
    }
    if (maskLayerRef.current) {
      maskLayerRef.current.remove();
      maskLayerRef.current = null;
    }
    if (!normalizedLayoutPolygon) return;

    let bounds = null;
    try {
      const layer = L.geoJSON(normalizedLayoutPolygon, {
        style: {
          color: '#00d4ff',
          weight: 3,
          fillColor: '#00d4ff',
          fillOpacity: 0.08,
        },
      }).addTo(map);
      layoutLayerRef.current = layer;
      bounds = layer.getBounds();
      const maskGeometry = createMaskGeometry(normalizedLayoutPolygon);
      if (maskGeometry) {
        maskLayerRef.current = L.geoJSON(maskGeometry, {
          pane: 'maskPane',
          interactive: false,
          style: {
            color: '#0d1b2a',
            weight: 0,
            fillColor: '#0d1b2a',
            fillOpacity: 0.72,
          },
        }).addTo(map);
      }
    } catch {
      return;
    }

    focusKeyRef.current = '';
    let cancelled = false;
    const fitWhenReady = () => {
      requestAnimationFrame(() => {
        requestAnimationFrame(() => {
          if (cancelled || mapRef.current !== map || !bounds?.isValid()) return;
          try {
            map.invalidateSize();
            map.fitBounds(bounds, {
              padding: [36, 36],
              maxZoom: MAX_MAP_ZOOM,
              animate: false,
            });
          } catch {
            /* ignore */
          }
        });
      });
    };
    fitWhenReady();

    return () => {
      cancelled = true;
    };
  }, [selectedLayoutId, layoutPolygonSig, normalizedLayoutPolygon]);

  useEffect(() => {
    const map = mapRef.current;
    if (!map || normalizedLayoutPolygon) return;
    const bounds = layoutLayerRef.current?.getBounds();
    focusVisibleData(map, bounds, allReadings, focusKeyRef);
  }, [allReadings, normalizedLayoutPolygon]);

  const locate = () => {
    const map = mapRef.current;
    if (!map || !navigator.geolocation) return;
    navigator.geolocation.getCurrentPosition(
      (position) => {
        if (mapRef.current === map) {
          map.setView([position.coords.latitude, position.coords.longitude], 18);
        }
      },
      () => onError('Unable to read current GPS location.'),
      { enableHighAccuracy: true, timeout: 6000 },
    );
  };

  const selectGridCell = useCallback((cellId) => {
    onSelectCell?.(cellId);
    setSelectingCell(false);
  }, [onSelectCell]);

  useEffect(() => {
    if (!loading) {
      setShowLoadingOverlay(false);
      return undefined;
    }
    const timeout = window.setTimeout(() => setShowLoadingOverlay(true), 350);
    return () => window.clearTimeout(timeout);
  }, [loading]);

  return (
    <main className="relative flex h-full min-h-0 flex-col overflow-hidden bg-[#061527] p-3">
      <div className="dashboard-title pointer-events-none absolute left-1/2 top-3 z-[700] -translate-x-1/2 px-10 py-2 text-center">
        <h1 className="text-lg font-semibold uppercase text-field-cyan md:text-2xl">Field Probe Dashboard</h1>
      </div>
      <div className="absolute right-4 top-4 z-[710] hidden items-center gap-4 rounded border border-field-cyan/15 bg-[#07172a]/85 px-3 py-2 text-xs text-field-muted md:flex">
        <User size={17} className="text-field-cyan" />
        <Settings size={17} className="text-field-cyan" />
        <div className="h-6 w-px bg-field-cyan/20" />
        <Clock size={15} className="text-field-cyan" />
        <span>{new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}</span>
      </div>
      <div className="map-frame min-h-0 flex-1 overflow-hidden rounded">
        <div ref={mapElementRef} className="h-full min-h-[50vh] w-full lg:min-h-0" />
      </div>
      {mapReady && (
        <>
          <GridOverlay
            map={mapRef.current}
            grid={grid}
            selectedCellId={selectedCellId}
            selectionEnabled={selectingCell}
            onSelectCell={selectGridCell}
          />
          <DripLines map={mapRef.current} dripLines={dripLines} />
          <ReadingMarkers map={mapRef.current} readings={allReadings} />
          <LayoutDrawer
            map={mapRef.current}
            active={isDrawing}
            onCancel={onCancelDrawing}
            onCreateLayout={onCreateLayout}
            onError={onError}
          />
        </>
      )}
      {showLoadingOverlay ? (
        <div className="pointer-events-none absolute inset-0 z-[720] grid place-items-center bg-[#020811]/25 backdrop-blur-[1px]">
          <div className="loading-panel">
            <div className="loading-spinner" />
            <div>
              <p className="text-sm font-semibold uppercase text-field-cyan">Loading Field Data</p>
              <p className="text-xs text-field-muted">Grid, drip lines, and readings are syncing</p>
            </div>
          </div>
        </div>
      ) : null}
      <div className="pointer-events-none absolute left-5 top-20 z-[700] flex flex-wrap gap-2 md:left-auto md:right-5">
        <div className="pointer-events-auto hidden items-center gap-2 rounded border border-field-cyan/20 bg-[#07172a]/90 px-3 py-2 text-xs text-field-text shadow-glow backdrop-blur md:flex">
          <MapPin size={15} className="text-field-cyan" />
          <span>{selectedLayout ? `Location: ${selectedLayout.name}` : 'Location: Unassigned'}</span>
        </div>
        <div className="pointer-events-auto hidden items-center gap-2 rounded border border-field-cyan/20 bg-[#07172a]/90 px-3 py-2 text-xs text-field-text shadow-glow backdrop-blur md:flex">
          <Grid3X3 size={15} className="text-field-cyan" />
          <span>Grid: {grid?.cells?.length ?? 0}</span>
        </div>
        <button
          type="button"
          className="pointer-events-auto icon-button"
          title="Locate"
          onClick={locate}
        >
          <LocateFixed size={18} />
        </button>
        <button
          type="button"
          className={`pointer-events-auto inline-flex h-10 items-center gap-2 rounded border px-3 text-xs font-semibold shadow-glow backdrop-blur transition ${
            selectingCell
              ? 'border-yellow-300 bg-yellow-300/20 text-yellow-100'
              : 'border-field-cyan/20 bg-[#07172a]/90 text-field-text hover:border-field-cyan/60 hover:text-field-cyan'
          } disabled:cursor-not-allowed disabled:opacity-50`}
          title="Select target cell"
          onClick={() => setSelectingCell((value) => !value)}
          disabled={!selectedLayout || isDrawing}
        >
          <MousePointer2 size={16} />
          {selectingCell ? 'Click a cell' : 'Select cell'}
        </button>
        {isDrawing ? (
          <button
            type="button"
            className="pointer-events-auto icon-button border-red-400/60 text-red-200"
            title="Cancel drawing"
            onClick={onCancelDrawing}
          >
            <X size={18} />
          </button>
        ) : (
          <div className="pointer-events-auto rounded border border-field-cyan/20 bg-[#07172a]/90 px-3 py-2 text-xs text-field-muted shadow-glow backdrop-blur">
            <div className="flex items-center gap-2">
              <Crosshair size={15} className="text-field-cyan" />
              <span>{selectedLayout ? selectedLayout.name : 'No layout selected'}</span>
            </div>
            {selectedLayout ? (
              <div className="mt-1 text-[11px] text-field-muted">
              Grid {grid?.cells?.length ?? 0} | Drip {dripLines?.features?.length ?? 0}
              {targetCell?.cell_id ? ` | Last clicked cell ${targetCell.cell_id}` : ''}
            </div>
            ) : null}
          </div>
        )}
      </div>
    </main>
  );
}

function focusSelectedBounds(map, bounds, options = {}) {
  const { boostZoom = true } = options;
  window.requestAnimationFrame(() => {
    map.invalidateSize();
    map.flyToBounds(bounds, {
      animate: true,
      duration: 0.45,
      easeLinearity: 0.2,
      paddingTopLeft: [36, 36],
      paddingBottomRight: [36, 36],
      maxZoom: MAX_MAP_ZOOM,
    });
    if (!boostZoom) return;
    window.setTimeout(() => {
      if (map.getBounds().contains(bounds)) {
        map.setZoom(Math.min(map.getZoom() + 2, MAX_MAP_ZOOM), { animate: true });
      }
    }, 500);
  });
}

function focusVisibleData(map, layoutBounds, readings = [], focusKeyRef) {
  const readingBounds = readingsBounds(readings);
  const combinedBounds = layoutBounds && layoutBounds.isValid() ? L.latLngBounds(layoutBounds) : null;

  if (combinedBounds && readingBounds) {
    combinedBounds.extend(readingBounds);
  }

  const targetBounds = combinedBounds || readingBounds || layoutBounds;
  if (!targetBounds?.isValid()) return;

  const readingKey = readings
    .slice(0, 5)
    .map((reading) => reading.id)
    .join(',');
  const focusKey = `${layoutBounds?.toBBoxString() || 'no-layout'}:${readingKey}`;
  if (focusKeyRef.current === focusKey) return;
  focusKeyRef.current = focusKey;
  focusSelectedBounds(map, targetBounds, { boostZoom: !readingBounds });
}

function readingsBounds(readings = []) {
  const points = readings
    .filter((reading) => Number.isFinite(Number(reading.latitude)) && Number.isFinite(Number(reading.longitude)))
    .map((reading) => [Number(reading.latitude), Number(reading.longitude)]);
  return points.length ? L.latLngBounds(points) : null;
}

function exteriorRingCoordinates(polygon) {
  if (!polygon) return null;
  const geom = polygon.type === 'Feature' ? polygon.geometry : polygon;
  return geom?.coordinates?.[0] ?? null;
}

function createMaskGeometry(polygon) {
  const ring = exteriorRingCoordinates(polygon);
  if (!ring) return null;
  return {
    type: 'Feature',
    properties: {},
    geometry: {
      type: 'Polygon',
      coordinates: [
        [
          [-180, -90],
          [-180, 90],
          [180, 90],
          [180, -90],
          [-180, -90],
        ],
        ring,
      ],
    },
  };
}
