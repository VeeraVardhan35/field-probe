export default function LayoutSelector({ layouts, selectedLayoutId, onSelectLayout }) {
  return (
    <label className="field-label">
      Saved layouts
      <select
        className="field-input"
        value={selectedLayoutId || ''}
        onChange={(event) => onSelectLayout(event.target.value ? Number(event.target.value) : null)}
      >
        <option value="">Select a layout</option>
        {layouts.map((layout) => (
          <option key={layout.id} value={layout.id}>
            {layout.name}
          </option>
        ))}
      </select>
    </label>
  );
}
