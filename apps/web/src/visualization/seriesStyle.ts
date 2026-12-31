export const markerSymbols = ['circle', 'rect', 'triangle', 'diamond', 'pin', 'arrow'] as const;
export type MarkerSymbol = typeof markerSymbols[number];

export type SeriesStyle = {
  label?: string;
  color?: string;
  symbol?: MarkerSymbol;
  markerSize?: number;
  opacity?: number;
  lineWidth?: number;
};

export type SeriesStyles = ReadonlyMap<string, SeriesStyle>;
export type NamedSeries = {id: string; name: string; colorLabel?: string; color?: string};

export function seriesDisplayNames(series: NamedSeries[], styles: SeriesStyles): string[] {
  const names = series.map(s => {
    const label = styles.get(s.id)?.label?.trim() || s.name;
    return s.colorLabel ? label + ' · ' + s.colorLabel : label;
  });
  const reserved = new Set(names);
  const used = new Set<string>();
  return names.map(name => {
    let display = name;
    for (let number = 2; used.has(display); number++) {
      const candidate = name + ' (' + number + ')';
      if (!reserved.has(candidate)) display = candidate;
    }
    used.add(display);
    return display;
  });
}
