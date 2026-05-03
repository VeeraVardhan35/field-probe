import { FlaskConical, Plus, RefreshCw, Satellite, Sprout, Trash2 } from 'lucide-react';
import LayoutSelector from './LayoutSelector.jsx';

export default function Sidebar({
  layouts,
  selectedLayoutId,
  onSelectLayout,
  onCreateLayout,
  onDeleteLayout,
  latestReadings,
  recommendations,
  averages,
  layoutArea,
  loading,
  error,
  clearError,
}) {
  const moisture = averages?.moisture == null ? null : Math.round(averages.moisture);
  const cropList = Array.isArray(recommendations?.crops) ? recommendations.crops : [];
  const fertiliserList = Array.isArray(recommendations?.fertilisers) ? recommendations.fertilisers : [];
  return (
    <aside className="z-[500] flex h-full min-h-0 flex-col overflow-y-auto overscroll-contain border-r border-field-cyan/20 bg-[#07172a]/94 p-3 shadow-glow">
      <header className="panel-card mb-3 flex shrink-0 items-center gap-3 p-3">
        <div className="grid h-10 w-10 place-items-center rounded border border-field-cyan/50 bg-field-cyan/10 text-field-cyan">
          <Satellite size={22} />
        </div>
        <div>
          <h1 className="text-sm font-semibold uppercase leading-tight text-field-text">Real-Time Soil Analytics</h1>
          <p className="text-[11px] text-field-cyan">Field Probe Dashboard</p>
        </div>
      </header>

      {error ? (
        <button
          type="button"
          className="mb-4 rounded border border-red-400/40 bg-red-500/10 px-3 py-2 text-left text-xs text-red-100"
          onClick={clearError}
        >
          {error}
        </button>
      ) : null}

      <div className="panel-card shrink-0 space-y-3 p-3">
        <LayoutSelector layouts={layouts} selectedLayoutId={selectedLayoutId} onSelectLayout={onSelectLayout} />
        {loading ? (
          <div className="flex items-center gap-2 rounded border border-field-cyan/20 bg-field-cyan/5 px-3 py-2 text-xs text-field-cyan">
            <span className="mini-spinner" />
            Loading layouts
          </div>
        ) : null}
        <div className="grid grid-cols-[1fr_auto] gap-2">
          <button type="button" className="primary-button w-full" onClick={onCreateLayout}>
            <Plus size={16} />
            New layout
          </button>
          <button
            type="button"
            className="icon-button border-red-400/40 text-red-100 hover:border-red-300/70 hover:text-red-50 disabled:cursor-not-allowed disabled:opacity-40"
            title="Delete selected layout"
            onClick={onDeleteLayout}
            disabled={!selectedLayoutId}
          >
            <Trash2 size={16} />
          </button>
        </div>
      </div>

      <section className="panel-card mt-3 shrink-0 p-3">
        <div className="mb-3 flex items-center justify-between">
          <h2 className="section-title text-field-cyan">Farm Overall</h2>
          <RefreshCw size={15} className="text-field-muted" />
        </div>
        <div className="mb-4 grid grid-cols-[1fr_auto] items-center gap-3 border-b border-field-cyan/15 pb-3">
          <div>
            <p className="text-xs text-field-muted">Avg Moisture</p>
            <p className="text-4xl font-light text-field-cyan">{moisture ?? '-'}<span className="text-xl">%</span></p>
            <p className="text-xs text-field-green">Trend Up</p>
          </div>
          <Gauge value={moisture} />
        </div>
        <div className="grid grid-cols-2 gap-2">
          <Metric label="Area" value={layoutArea == null ? '-' : `${(layoutArea / 10000).toFixed(2)} ha`} />
          <Metric label="N" value={formatMetric(averages?.N)} />
          <Metric label="P" value={formatMetric(averages?.P)} />
          <Metric label="K" value={formatMetric(averages?.K)} />
          <Metric label="pH" value={formatMetric(averages?.pH)} />
          <Metric label="UV" value={formatMetric(averages?.uv)} />
          <Metric label="Readings" value={latestReadings.length} />
        </div>
      </section>

      <section className="panel-card mt-3 shrink-0 p-3">
        <div className="mb-3 flex items-center justify-between">
          <div className="flex items-center gap-2">
            <Sprout size={16} className="text-field-green" />
            <h2 className="section-title text-field-cyan">Recommendations</h2>
          </div>
          <span className="text-[10px] uppercase tracking-[0.08em] text-field-muted">
            {recommendations?.reading_count ? `${recommendations.reading_count} reads` : 'Overall'}
          </span>
        </div>
        {cropList.length || fertiliserList.length ? (
          <div className="space-y-4">
            <RankedList title="Top Crops" items={cropList} />
            <RankedList title="Top Fertilizers" items={fertiliserList} icon={<FlaskConical size={14} />} />
          </div>
        ) : (
          <p className="rounded border border-white/10 bg-field-panel2 px-3 py-4 text-sm text-field-muted">
            Add sensor readings to calculate crop and fertilizer recommendations.
          </p>
        )}
      </section>

      <section className="panel-card mt-3 shrink-0 p-3">
        <div className="mb-3 flex items-center gap-2">
          <Sprout size={16} className="text-field-green" />
          <h2 className="section-title">Latest Readings</h2>
        </div>
        <div className="space-y-2 pr-1">
          {latestReadings.length ? (
            latestReadings.map((reading) => <ReadingItem key={reading.id} reading={reading} />)
          ) : (
            <p className="rounded border border-white/10 bg-field-panel2 px-3 py-4 text-sm text-field-muted">
              No sensor readings inside this layout yet.
            </p>
          )}
        </div>
      </section>
    </aside>
  );
}

function RankedList({ title, items = [], icon = null }) {
  const list = Array.isArray(items) ? items : [];
  return (
    <div>
      <div className="mb-2 flex items-center gap-2 text-[11px] font-semibold uppercase tracking-[0.08em] text-field-muted">
        {icon}
        <span>{title}</span>
      </div>
      <div className="space-y-2">
        {list.slice(0, 3).map((item, index) => (
          <div key={`${title}-${item.name}`} className="rounded border border-field-cyan/15 bg-[#081c32]/80 p-2">
            <div className="mb-1 flex items-center justify-between gap-2">
              <span className="min-w-0 truncate text-sm font-semibold text-field-text">
                {index + 1}. {item.name}
              </span>
              <span className="shrink-0 text-xs font-semibold text-field-green">
                {formatPercent(item.percent)}
              </span>
            </div>
            <div className="h-1.5 overflow-hidden rounded-full bg-field-cyan/10">
              <div
                className="h-full rounded-full bg-field-green shadow-[0_0_10px_rgba(57,255,20,0.32)]"
                style={{ width: `${Math.max(0, Math.min(100, Number(item.percent) || 0))}%` }}
              />
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}

function Metric({ label, value }) {
  return (
    <div className="rounded border border-field-cyan/15 bg-[#081c32]/80 p-2">
      <p className="text-[10px] uppercase tracking-[0.08em] text-field-muted">{label}</p>
      <p className="mt-1 text-sm font-semibold text-field-text">{value}</p>
    </div>
  );
}

function Gauge({ value }) {
  const clamped = Math.max(0, Math.min(100, value ?? 0));
  return (
    <div
      className="grid h-20 w-20 place-items-center rounded-full"
      style={{
        background: `conic-gradient(#39ff14 ${clamped * 3.6}deg, rgba(0,212,255,0.14) 0deg)`,
        boxShadow: '0 0 24px rgba(57,255,20,0.16)',
      }}
    >
      <div className="grid h-14 w-14 place-items-center rounded-full bg-[#07172a] text-sm font-semibold text-field-green">
        {value ?? '-'}%
      </div>
    </div>
  );
}

function ReadingItem({ reading }) {
  return (
    <article className="rounded border border-field-cyan/15 bg-[#081c32]/80 p-3 text-sm">
      <div className="flex items-start justify-between gap-3">
        <div>
          <p className="font-medium text-field-text">Reading #{reading.id}</p>
          <p className="text-xs text-field-muted">{new Date(reading.timestamp).toLocaleString()}</p>
        </div>
        <span className="rounded bg-field-green/10 px-2 py-1 text-xs text-field-green">
          {formatMetric(reading.moisture, '%')}
        </span>
      </div>
      <p className="mt-2 text-xs text-field-muted">
        NPK {formatMetric(reading.N)} / {formatMetric(reading.P)} / {formatMetric(reading.K)} | pH{' '}
        {formatMetric(reading.pH)} | UV {formatMetric(reading.uv)}
      </p>
    </article>
  );
}

function formatMetric(value, suffix = '') {
  return value == null || Number.isNaN(Number(value)) ? '-' : `${Number(value).toFixed(1)}${suffix}`;
}

function formatPercent(value) {
  return value == null || Number.isNaN(Number(value)) ? '-' : `${Number(value).toFixed(1)}%`;
}
