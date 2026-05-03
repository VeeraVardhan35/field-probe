import { useCallback, useEffect, useMemo, useState } from 'react';
import * as turf from '@turf/turf';
import { Bell, Home, LineChart, Map, Menu, Network, Settings, SlidersHorizontal, X } from 'lucide-react';
import MapPanel from './components/MapPanel.jsx';
import Sidebar from './components/Sidebar.jsx';
import { API_BASE } from './hooks/useApi.js';

async function fetchJson(path) {
  const response = await fetch(`${API_BASE}${path}`);
  const data = await response.json();
  if (!response.ok) {
    throw new Error(data.error || `Request failed: ${response.status}`);
  }
  return data;
}

export default function App() {
  const [layouts, setLayouts] = useState([]);
  const [selectedLayoutId, setSelectedLayoutId] = useState(null);
  const [grid, setGrid] = useState(null);
  const [dripLines, setDripLines] = useState(null);
  const [latestReadings, setLatestReadings] = useState([]);
  const [recommendations, setRecommendations] = useState(null);
  const [isDrawing, setIsDrawing] = useState(false);
  const [error, setError] = useState('');
  const [loadingLayouts, setLoadingLayouts] = useState(true);
  const [loadingLayoutData, setLoadingLayoutData] = useState(false);
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);

  const selectedLayout = useMemo(
    () => layouts.find((layout) => layout.id === Number(selectedLayoutId)) || null,
    [layouts, selectedLayoutId],
  );

  const loadLayouts = useCallback(async () => {
    setLoadingLayouts(true);
    try {
      const response = await fetch(`${API_BASE}/api/layouts`);
      const data = await response.json();
      if (!response.ok) throw new Error(data.error || 'Unable to load layouts');
      setLayouts(data);
      if (!selectedLayoutId && data.length > 0) {
        setSelectedLayoutId(data[0].id);
      }
    } finally {
      setLoadingLayouts(false);
    }
  }, [selectedLayoutId]);

  const loadLayoutData = useCallback(async (layoutId, options = {}) => {
    if (!layoutId) return;
    const { showLoading = false } = options;
    if (showLoading) {
      setLoadingLayoutData(true);
    }
    const requests = [
      fetchJson(`/api/layouts/${layoutId}/drip_lines`).then(setDripLines),
      fetchJson(`/api/layouts/${layoutId}/grid`).then(setGrid),
      fetchJson(`/api/layouts/${layoutId}/latest_readings`).then(setLatestReadings),
      fetchJson(`/api/layouts/${layoutId}/recommendations`).then(setRecommendations),
    ];
    const results = await Promise.allSettled(requests);
    const failed = results.find((result) => result.status === 'rejected');
    if (showLoading) {
      setLoadingLayoutData(false);
    }
    if (failed) {
      throw failed.reason;
    }
  }, []);

  const createLayout = useCallback(
    async ({ name, polygon, drip_spacing, cell_size }) => {
      const response = await fetch(`${API_BASE}/api/layouts`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ name, polygon, drip_spacing, cell_size }),
      });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error || 'Unable to create layout');
      await loadLayouts();
      setSelectedLayoutId(data.id);
      setIsDrawing(false);
      return data;
    },
    [loadLayouts],
  );

  const deleteSelectedLayout = useCallback(async () => {
    if (!selectedLayoutId) return;
    const selectedName = selectedLayout?.name || 'this layout';
    if (!window.confirm(`Delete ${selectedName}? This removes the layout and its drip lines.`)) {
      return;
    }

    const response = await fetch(`${API_BASE}/api/layouts/${selectedLayoutId}`, {
      method: 'DELETE',
    });
    const data = await response.json();
    if (!response.ok) throw new Error(data.error || 'Unable to delete layout');

    const remainingLayouts = layouts.filter((layout) => layout.id !== Number(selectedLayoutId));
    setLayouts(remainingLayouts);
    setSelectedLayoutId(remainingLayouts[0]?.id || null);
    if (!remainingLayouts.length) {
      setGrid(null);
      setDripLines(null);
      setLatestReadings([]);
      setRecommendations(null);
    }
  }, [layouts, selectedLayout, selectedLayoutId]);

  useEffect(() => {
    loadLayouts().catch((err) => setError(err.message));
  }, [loadLayouts]);

  useEffect(() => {
    if (!selectedLayoutId) {
      setLoadingLayoutData(false);
      setGrid(null);
      setDripLines(null);
      setLatestReadings([]);
      setRecommendations(null);
      return undefined;
    }
    loadLayoutData(selectedLayoutId, { showLoading: true }).catch((err) => setError(err.message));
    const interval = window.setInterval(() => {
      loadLayoutData(selectedLayoutId).catch((err) => setError(err.message));
    }, 5000);
    return () => window.clearInterval(interval);
  }, [loadLayoutData, selectedLayoutId]);

  const averages = useMemo(() => {
    if (!latestReadings.length) return null;
    const fields = ['moisture', 'N', 'P', 'K', 'pH', 'uv'];
    return fields.reduce((acc, field) => {
      const values = latestReadings
        .map((reading) => Number(reading[field]))
        .filter((value) => Number.isFinite(value));
      acc[field] = values.length ? values.reduce((sum, value) => sum + value, 0) / values.length : null;
      return acc;
    }, {});
  }, [latestReadings]);

  const layoutArea = useMemo(() => {
    if (!selectedLayout?.polygon) return null;
    try {
      return turf.area(selectedLayout.polygon);
    } catch {
      return null;
    }
  }, [selectedLayout]);

  const sidebarProps = {
    layouts,
    selectedLayoutId,
    onSelectLayout: setSelectedLayoutId,
    onCreateLayout: () => setIsDrawing(true),
    onDeleteLayout: () => deleteSelectedLayout().catch((err) => setError(err.message)),
    latestReadings,
    recommendations,
    averages,
    layoutArea,
    loading: loadingLayouts,
    error,
    clearError: () => setError(''),
  };
  const mobileSidebarProps = {
    ...sidebarProps,
    onSelectLayout: (layoutId) => {
      setSelectedLayoutId(layoutId);
      setMobileMenuOpen(false);
    },
    onCreateLayout: () => {
      setIsDrawing(true);
      setMobileMenuOpen(false);
    },
    onDeleteLayout: () => {
      deleteSelectedLayout()
        .then(() => setMobileMenuOpen(false))
        .catch((err) => setError(err.message));
    },
  };

  return (
    <div className="app-shell h-screen overflow-hidden bg-field-bg p-3 text-field-text md:p-5">
      <div className="dashboard-frame relative grid h-full grid-cols-1 overflow-hidden lg:grid-cols-[58px_330px_1fr]">
        <button
          type="button"
          className="icon-button absolute left-4 top-4 z-[820] lg:hidden"
          title="Open field menu"
          onClick={() => setMobileMenuOpen(true)}
        >
          <Menu size={18} />
        </button>
        <NavRail />
        <div className="hidden min-h-0 lg:block">
          <Sidebar {...sidebarProps} />
        </div>
        <MapPanel
          selectedLayout={selectedLayout}
          grid={grid}
          dripLines={dripLines}
          isDrawing={isDrawing}
          onCancelDrawing={() => setIsDrawing(false)}
          onCreateLayout={createLayout}
          onError={setError}
          loading={loadingLayouts || loadingLayoutData}
        />
        <div
          className={`fixed inset-0 z-[900] lg:hidden ${mobileMenuOpen ? '' : 'pointer-events-none'}`}
          aria-hidden={!mobileMenuOpen}
        >
          <button
            type="button"
            className={`absolute inset-0 bg-[#020811]/65 backdrop-blur-sm transition-opacity ${
              mobileMenuOpen ? 'opacity-100' : 'opacity-0'
            }`}
            title="Close field menu"
            onClick={() => setMobileMenuOpen(false)}
          />
          <div
            className={`relative h-full w-[min(88vw,360px)] transform transition-transform duration-300 ease-out ${
              mobileMenuOpen ? 'translate-x-0' : '-translate-x-full'
            }`}
          >
            <button
              type="button"
              className="icon-button absolute right-3 top-3 z-[920]"
              title="Close field menu"
              onClick={() => setMobileMenuOpen(false)}
            >
              <X size={18} />
            </button>
            <Sidebar {...mobileSidebarProps} />
          </div>
        </div>
      </div>
    </div>
  );
}

function NavRail() {
  const icons = [Home, SlidersHorizontal, Network, LineChart, Map, Settings];
  return (
    <nav className="hidden border-r border-field-cyan/20 bg-[#061527]/88 px-2 py-5 lg:flex lg:flex-col lg:items-center">
      <div className="mb-8 grid h-9 w-9 place-items-center rounded border border-field-cyan/40 bg-field-cyan/10 text-field-cyan shadow-[0_0_20px_rgba(0,212,255,0.25)]">
        <Map size={19} />
      </div>
      <div className="flex flex-1 flex-col items-center gap-3">
        {icons.map((Icon, index) => (
          <button
            type="button"
            className={`rail-button ${index === 1 ? 'rail-button-active' : ''}`}
            title={`Navigation ${index + 1}`}
            key={Icon.displayName || Icon.name}
          >
            <Icon size={17} />
          </button>
        ))}
      </div>
      <button type="button" className="rail-button relative" title="Alerts">
        <Bell size={17} />
        <span className="absolute right-1 top-1 h-2 w-2 rounded-full bg-red-400 shadow-[0_0_10px_rgba(248,113,113,0.9)]" />
      </button>
    </nav>
  );
}
