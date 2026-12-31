import {useTranslation} from "../i18n";
import {useState} from 'react';
import type {Dispatch, SetStateAction} from 'react';
import {markerSymbols} from './seriesStyle';
import type {MarkerSymbol, NamedSeries, SeriesStyle, SeriesStyles} from './seriesStyle';

type Props = {
  series: NamedSeries[];
  styles: SeriesStyles;
  onChange: Dispatch<SetStateAction<SeriesStyles>>;
  defaults: {markerSize: number; opacity: number; lineWidth?: number};
  numericColor?: boolean;
};

export function SeriesStylePanel({series, styles, onChange, defaults, numericColor}: Props) {
 const t=useTranslation();
  const [id, setId] = useState('');
  const active = series.find(item => item.id === id) ?? series[0];
  const value = active ? styles.get(active.id) ?? {} : {};

  function update(change: Partial<SeriesStyle> | null) {
    if (!active) return;
    onChange(previous => {
      const next = new Map(previous);
      if (change) next.set(active.id, {...previous.get(active.id), ...change});
      else next.delete(active.id);
      return next;
    });
  }

  return <details>
    <summary>{t("Series appearance")}</summary>
    {active ? <>
      <label>{t("Series to style")}<select aria-label={t("Series to style")} value={active.id} onChange={e => setId(e.target.value)}>
        {series.map(item => <option key={item.id} value={item.id}>{item.name}</option>)}
      </select></label>
      <label>{t("Series label")}<input type="text" value={value.label ?? ''} placeholder={active.name}
        onChange={e => update({label: e.target.value})}/></label>
      <label className="check"><input type="checkbox" checked={value.color !== undefined} disabled={numericColor}
        onChange={e => update({color: e.target.checked ? active.color ?? '#176b62' : undefined})}/>{t(" Custom series color")}</label>
      {numericColor && <p className="note">{t("The numeric color scale controls series colors.")}</p>}
      {value.color && <label>{t("Series color")}<input type="color" value={value.color} disabled={numericColor}
        onChange={e => update({color: e.target.value})}/></label>}
      <label>{t("Series marker")}<select aria-label={t("Series marker")} value={value.symbol ?? ''} onChange={e => update({symbol: (e.target.value || undefined) as MarkerSymbol | undefined})}>
        <option value="">{t("Chart default")}</option>
        {markerSymbols.map(symbol => <option key={symbol} value={symbol}>{symbol === 'rect' ? 'square' : symbol}</option>)}
      </select></label>
      <label>{t("Series marker size (")}{value.markerSize ?? defaults.markerSize}{t(" px)")}<input type="range" min="2" max="15"
        value={value.markerSize ?? defaults.markerSize} onChange={e => update({markerSize: Number(e.target.value)})}/></label>
      <label>{t("Series opacity (")}{Math.round((value.opacity ?? defaults.opacity) * 100)}%)<input type="range" min="0" max="100"
        value={(value.opacity ?? defaults.opacity) * 100} onChange={e => update({opacity: Number(e.target.value) / 100})}/></label>
      {defaults.lineWidth !== undefined && <label>{t("Series line width (")}{value.lineWidth ?? defaults.lineWidth}{t(" px) ")}<input type="range" min="1" max="6" value={value.lineWidth ?? defaults.lineWidth}
          onChange={e => update({lineWidth: Number(e.target.value)})}/></label>}
      <button type="button" className="secondary" disabled={!styles.has(active.id)} onClick={() => update(null)}>{t("Reset series appearance")}</button>
    </> : <p className="note">{t("No visible series.")}</p>}
  </details>;
}
