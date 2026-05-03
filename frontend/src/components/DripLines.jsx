import { useEffect, useRef } from 'react';
import L from 'leaflet';

export default function DripLines({ map, dripLines }) {
  const layerRef = useRef(null);

  useEffect(() => {
    if (!map) return;
    if (layerRef.current) {
      layerRef.current.remove();
      layerRef.current = null;
    }
    if (!dripLines?.features?.length) return;

    layerRef.current = L.geoJSON(dripLines, {
      pane: 'dripPane',
      interactive: false,
      style: {
        color: '#ff3333',
        weight: 4,
        dashArray: '10, 10',
        opacity: 0.95,
      },
    }).addTo(map);
    layerRef.current.bringToFront();

    const refresh = () => {
      if (layerRef.current) {
        layerRef.current.bringToFront();
      }
    };
    map.on('zoomend moveend', refresh);
    return () => {
      map.off('zoomend moveend', refresh);
    };
  }, [dripLines, map]);

  return null;
}
