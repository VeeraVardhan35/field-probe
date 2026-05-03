import { useEffect, useRef } from 'react';
import L from 'leaflet';
import { API_BASE } from '../hooks/useApi.js';
import { moistureColor } from '../utils/colors.js';

function parseCellPolygon(cell) {
  const raw = cell.polygon;
  if (raw == null) return null;
  if (typeof raw === 'object') return raw;
  if (typeof raw === 'string') {
    try {
      return JSON.parse(raw);
    } catch {
      return null;
    }
  }
  return null;
}

export default function GridOverlay({ map, grid, selectedCellId, selectionEnabled, onSelectCell }) {
  const layerRef = useRef(null);
  const selectedOutlineRef = useRef(null);

  useEffect(() => {
    if (!map) return;
    if (layerRef.current) {
      layerRef.current.remove();
      layerRef.current = null;
    }
    if (selectedOutlineRef.current) {
      selectedOutlineRef.current.remove();
      selectedOutlineRef.current = null;
    }
    if (!grid?.cells?.length) return;

    const selectedCell = grid.cells.find((cell) => Number(selectedCellId) === Number(cell.id));
    const layers = grid.cells.map((cell) => {
      const geometry = parseCellPolygon(cell);
      if (!geometry) return null;
      const isSelected = Number(selectedCellId) === Number(cell.id);
      const layer = L.geoJSON(geometry, {
        pane: 'gridPane',
        interactive: true,
        style: {
          color: '#0d1b2a',
          weight: 1,
          fillColor: isSelected ? '#7c5f00' : moistureColor(cell.moisture),
          fillOpacity: isSelected ? 0.42 : 0.5,
          opacity: 0.82,
          cursor: selectionEnabled ? 'crosshair' : 'pointer',
        },
        onEachFeature: (_feature, featureLayer) => {
          const selectCell = (event) => {
            if (!selectionEnabled) return;
            L.DomEvent.stop(event);
            onSelectCell?.(cell.id);
          };

          featureLayer.on({
            click: selectCell,
            dblclick: selectCell,
          });
        },
      });
      if (!selectionEnabled) {
        layer.bindPopup(createPopupContent(cell, isSelected));
      }
      return layer;
    }).filter(Boolean);

    layerRef.current = L.layerGroup(layers).addTo(map);
    if (selectedCell) {
      const selectedGeometry = parseCellPolygon(selectedCell);
      if (selectedGeometry) {
        const halo = L.geoJSON(selectedGeometry, {
          pane: 'selectedCellPane',
          interactive: false,
          style: selectedCellOutlineStyle('#020811', 9),
        });
        const border = L.geoJSON(selectedGeometry, {
          pane: 'selectedCellPane',
          interactive: false,
          style: selectedCellOutlineStyle('#fde047', 4),
        });
        selectedOutlineRef.current = L.layerGroup([halo, border]).addTo(map);
      }
    }
    const refresh = () => {
      if (layerRef.current) {
        layerRef.current.eachLayer((layer) => layer.redraw?.());
      }
      selectedOutlineRef.current?.eachLayer?.((layer) => layer.redraw?.());
    };
    map.on('zoomend moveend', refresh);
    return () => {
      map.off('zoomend moveend', refresh);
      if (selectedOutlineRef.current) {
        selectedOutlineRef.current.remove();
        selectedOutlineRef.current = null;
      }
      if (layerRef.current) {
        layerRef.current.remove();
        layerRef.current = null;
      }
    };
  }, [grid, map, onSelectCell, selectedCellId, selectionEnabled]);

  return null;
}

function selectedCellOutlineStyle(color, weight) {
  return {
    color,
    weight,
    fill: false,
    opacity: 1,
    lineCap: 'round',
    lineJoin: 'round',
  };
}

function createPopupContent(cell, isSelected) {
  const container = document.createElement('div');
  container.className = 'cell-popup';
  const [lat, lng] = cell.centroid || [];
  const reading = cell.reading;
  if (!reading) {
    container.innerHTML = `
      <strong>Cell ${cell.id}</strong>
      <div>${isSelected ? 'Remembered as Raspberry Pi target' : 'Use Select cell, then click this cell to remember it'}</div>
      <div>Latitude: ${coordinate(lat)}</div>
      <div>Longitude: ${coordinate(lng)}</div>
      <div>Moisture: no reading</div>
    `;
    return container;
  }

  container.innerHTML = `
    <strong>Cell ${cell.id}</strong>
    <div>Latitude: ${coordinate(lat)}</div>
    <div>Longitude: ${coordinate(lng)}</div>
    <div>Time: ${new Date(reading.timestamp).toLocaleString()}</div>
    <div>Moisture: ${fmt(sensorValue(reading, 'moisture'))}%</div>
    <div>NPK: ${fmt(sensorValue(reading, 'N'))} / ${fmt(sensorValue(reading, 'P'))} / ${fmt(sensorValue(reading, 'K'))}</div>
    <div>pH: ${fmt(sensorValue(reading, 'pH'))}</div>
    <div>UV: ${fmt(reading.uv)}</div>
    <div>Wheat: ${fmt(cropPredictionValue(reading, 'Wheat'))} | Corn: ${fmt(
      cropPredictionValue(reading, 'Corn'),
    )} | Soybean: ${fmt(cropPredictionValue(reading, 'Soybean'))}</div>
  `;

  const recommendation = document.createElement('div');
  recommendation.className = 'recommendation-result';

  const button = document.createElement('button');
  button.type = 'button';
  button.className = 'recommendation-button';
  button.textContent = '🔍 Get Smart Recommendation';
  button.disabled = !hasRecommendationInputs(reading);
  if (!button.disabled) {
    button.addEventListener('click', async () => {
      await loadRecommendation(reading, button, recommendation);
    });
  } else {
    recommendation.textContent = 'Recommendation needs N, P, K, pH, moisture, and UV values.';
    recommendation.classList.add('recommendation-error');
  }

  container.appendChild(button);
  container.appendChild(recommendation);
  return container;
}

function fmt(value) {
  return value == null ? '-' : Number(value).toFixed(2);
}

function coordinate(value) {
  return value == null ? '-' : Number(value).toFixed(7);
}

function hasRecommendationInputs(reading) {
  return ['N', 'P', 'K', 'pH', 'moisture', 'uv'].every((field) => Number.isFinite(Number(sensorValue(reading, field))));
}

async function loadRecommendation(reading, button, output) {
  const originalText = button.textContent;
  button.disabled = true;
  button.innerHTML = '<span class="popup-spinner"></span> Loading recommendation';
  output.textContent = '';
  output.classList.remove('recommendation-error');

  try {
    const params = new URLSearchParams({
      N: sensorValue(reading, 'N'),
      P: sensorValue(reading, 'P'),
      K: sensorValue(reading, 'K'),
      pH: sensorValue(reading, 'pH'),
      moisture: sensorValue(reading, 'moisture'),
      uv: sensorValue(reading, 'uv'),
    });
    const response = await fetch(`${API_BASE}/recommend?${params.toString()}`);
    const data = await response.json();
    if (!response.ok) {
      throw new Error(data.error || 'Recommendation failed');
    }
    output.textContent = `Crop: ${data.crop} | Fertiliser: ${data.fertiliser}`;
  } catch (err) {
    output.textContent = err.message;
    output.classList.add('recommendation-error');
  } finally {
    button.disabled = false;
    button.textContent = originalText;
  }
}

function sensorValue(reading, field) {
  const aliases = {
    N: ['N', 'n'],
    P: ['P', 'p'],
    K: ['K', 'k'],
    pH: ['pH', 'ph'],
    moisture: ['moisture'],
    uv: ['uv'],
  };
  const keys = aliases[field] || [field];
  for (const key of keys) {
    if (reading[key] != null) return reading[key];
  }
  return null;
}

function cropPredictionValue(reading, crop) {
  if (reading.crop_prediction?.[crop] != null) {
    return reading.crop_prediction[crop];
  }
  const flatKey = `crop_pred_${crop.toLowerCase()}`;
  return reading[flatKey] ?? null;
}
