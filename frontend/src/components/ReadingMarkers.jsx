import { useEffect, useRef } from 'react';
import L from 'leaflet';
import { moistureColor } from '../utils/colors.js';

export default function ReadingMarkers({ map, readings = [] }) {
  const layerRef = useRef(null);

  useEffect(() => {
    if (!map) return;
    if (layerRef.current) {
      layerRef.current.remove();
      layerRef.current = null;
    }

    const markers = readings
      .filter((reading) => Number.isFinite(Number(reading.latitude)) && Number.isFinite(Number(reading.longitude)))
      .map((reading) =>
        L.circleMarker([Number(reading.latitude), Number(reading.longitude)], {
          radius: 6,
          color: '#ffffff',
          weight: 1,
          fillColor: moistureColor(reading.moisture),
          fillOpacity: 0.92,
          opacity: 0.95,
        }).bindPopup(createPopupContent(reading)),
      );

    layerRef.current = L.layerGroup(markers).addTo(map);
  }, [map, readings]);

  return null;
}

function createPopupContent(reading) {
  const container = document.createElement('div');
  container.className = 'cell-popup';
  container.innerHTML = `
    <strong>Reading #${reading.id}</strong>
    <div>Time: ${new Date(reading.timestamp).toLocaleString()}</div>
    <div>Latitude: ${coordinate(reading.latitude)}</div>
    <div>Longitude: ${coordinate(reading.longitude)}</div>
    <div>Grid X/Y: ${fmt(reading.x, 0)} / ${fmt(reading.y, 0)}</div>
    <div>Moisture: ${fmt(reading.moisture)}%</div>
    <div>NPK: ${fmt(reading.N)} / ${fmt(reading.P)} / ${fmt(reading.K)}</div>
    <div>pH: ${fmt(reading.pH)}</div>
    <div>UV: ${fmt(reading.uv)}</div>
  `;
  return container;
}

function fmt(value, digits = 2) {
  return value == null || Number.isNaN(Number(value)) ? '-' : Number(value).toFixed(digits);
}

function coordinate(value) {
  return value == null || Number.isNaN(Number(value)) ? '-' : Number(value).toFixed(7);
}
