export function moistureColor(moisture) {
  if (moisture == null || Number.isNaN(Number(moisture))) return '#888888';
  const t = Math.max(0, Math.min(1, Number(moisture) / 100));
  const stops = [
    { offset: 0.0, color: [200, 0, 0] },
    { offset: 0.18, color: [255, 100, 0] },
    { offset: 0.36, color: [220, 200, 0] },
    { offset: 0.52, color: [80, 200, 0] },
    { offset: 0.68, color: [0, 220, 180] },
    { offset: 0.84, color: [0, 100, 255] },
    { offset: 1.0, color: [0, 0, 180] },
  ];

  let start = stops[0];
  let end = stops[stops.length - 1];
  for (let i = 0; i < stops.length - 1; i += 1) {
    if (t >= stops[i].offset && t <= stops[i + 1].offset) {
      start = stops[i];
      end = stops[i + 1];
      break;
    }
  }

  const range = end.offset - start.offset || 1;
  const local = (t - start.offset) / range;
  const [r, g, b] = start.color.map((channel, index) =>
    Math.round(channel + (end.color[index] - channel) * local),
  );
  return `rgb(${r},${g},${b})`;
}
