import { useEffect, useRef, useState } from 'react';
import L from 'leaflet';
import { Check, X } from 'lucide-react';

export default function LayoutDrawer({ map, active, onCancel, onCreateLayout, onError }) {
  const drawnLayerRef = useRef(null);
  const drawHandlerRef = useRef(null);
  const [draftPolygon, setDraftPolygon] = useState(null);
  const [form, setForm] = useState({
    name: 'New field layout',
    drip_spacing: 3,
    cell_size: 3,
  });
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (!map || !active) return undefined;

    const drawnItems = new L.FeatureGroup();
    drawnLayerRef.current = drawnItems;
    map.addLayer(drawnItems);

    const drawHandler = new L.Draw.Polygon(map, {
      allowIntersection: true,
      showArea: true,
      repeatMode: false,
      shapeOptions: {
        color: '#00d4ff',
        weight: 3,
        fillColor: '#00d4ff',
        fillOpacity: 0.12,
      },
    });
    drawHandlerRef.current = drawHandler;

    const onCreated = (event) => {
      drawnItems.clearLayers();
      drawnItems.addLayer(event.layer);
      const latLngs = event.layer.getLatLngs()[0].map((latLng) => [latLng.lat, latLng.lng]);
      setDraftPolygon(latLngs);
    };

    map.on(L.Draw.Event.CREATED, onCreated);
    window.setTimeout(() => {
      if (drawHandlerRef.current === drawHandler) {
        drawHandler.enable();
      }
    }, 0);

    return () => {
      map.off(L.Draw.Event.CREATED, onCreated);
      drawHandler.disable();
      map.removeLayer(drawnItems);
      drawHandlerRef.current = null;
      drawnLayerRef.current = null;
      setDraftPolygon(null);
    };
  }, [active, map]);

  const submit = async (event) => {
    event.preventDefault();
    if (!draftPolygon) {
      onError('Draw a polygon before saving the layout.');
      return;
    }
    setSaving(true);
    try {
      await onCreateLayout({
        name: form.name,
        polygon: draftPolygon,
        drip_spacing: Number(form.drip_spacing),
        cell_size: Number(form.cell_size),
      });
    } catch (err) {
      onError(err.message);
    } finally {
      setSaving(false);
    }
  };

  if (!active) return null;

  return (
    <div className="absolute left-4 top-4 z-[1000] w-[min(360px,calc(100%-2rem))] rounded border border-field-cyan/30 bg-field-panel/95 p-4 shadow-glow backdrop-blur">
      <div className="mb-3 flex items-start justify-between gap-3">
        <div>
          <h2 className="text-sm font-semibold text-field-text">New Layout</h2>
          <p className="mt-1 text-xs text-field-muted">Click around the field boundary, then close the polygon.</p>
        </div>
        <button type="button" className="icon-button h-8 w-8" title="Close" onClick={onCancel}>
          <X size={16} />
        </button>
      </div>
      <form className="space-y-3" onSubmit={submit}>
        <label className="field-label">
          Layout name
          <input
            className="field-input"
            value={form.name}
            onChange={(event) => setForm((current) => ({ ...current, name: event.target.value }))}
          />
        </label>
        <div className="grid grid-cols-2 gap-3">
          <label className="field-label">
            Drip spacing
            <input
              className="field-input"
              min="0.5"
              step="0.5"
              type="number"
              value={form.drip_spacing}
              onChange={(event) => setForm((current) => ({ ...current, drip_spacing: event.target.value }))}
            />
          </label>
          <label className="field-label">
            Cell size
            <input
              className="field-input"
              min="0.5"
              step="0.5"
              type="number"
              value={form.cell_size}
              onChange={(event) => setForm((current) => ({ ...current, cell_size: event.target.value }))}
            />
          </label>
        </div>
        <button type="submit" className="primary-button w-full" disabled={saving}>
          <Check size={16} />
          {saving ? 'Saving...' : 'Save layout'}
        </button>
      </form>
    </div>
  );
}
