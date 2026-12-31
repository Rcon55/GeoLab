import {useState} from 'react';
import {Button} from '@blueprintjs/core';
import {calculateHydrostaticPressure} from './adapters/compute/pyodide';
import {useLanguage} from './i18n';

export default function HydrostaticCalculator() {
  const {language, t} = useLanguage();
  const [height, setHeight] = useState('10');
  const [contrast, setContrast] = useState('200');
  const [pressure, setPressure] = useState<number | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  async function calculate() {
    if (busy) return;
    setPressure(null);
    if (!height.trim() || !contrast.trim()) {
      setError('Enter both values.');
      return;
    }
    setError('');
    setBusy(true);
    const result = await calculateHydrostaticPressure({
      heightM: Number(height), densityContrastKgM3: Number(contrast),
    });
    if (result.status === 'success') setPressure(result.pressurePa);
    else if (result.status === 'invalid-input') setError(result.message);
    else setError('The Python calculation could not run. Try again.');
    setBusy(false);
  }

  return <section className="panel" id="lab" aria-labelledby="hydrostatic-heading">
    <h2 id="hydrostatic-heading">{t('Hydrostatic pressure')}</h2>
    <p>{t('First browser-Python experiment. Constant fluid densities, static equilibrium, height above free-water level. This calculates pressure, not saturation.')}</p>
    <form aria-busy={busy} onSubmit={event => {event.preventDefault(); void calculate();}}>
      <label>{t('Height (m)')}<input required type="number" min="0" step="any" value={height} disabled={busy}
        onChange={event => {setHeight(event.target.value); setPressure(null); setError('');}}/></label>
      <label>{t('Water − hydrocarbon density (kg/m³)')}<input required type="number" min="0" step="any" value={contrast} disabled={busy}
        onChange={event => {setContrast(event.target.value); setPressure(null); setError('');}}/></label>
      <Button type="submit" intent="primary" loading={busy}>{t('Calculate in Python')}</Button>
    </form>
    {error && <p role="alert">{t(error)}</p>}
    <div aria-live="polite" aria-atomic="true">
      {busy && <p role="status">{t('Loading / calculating…')}</p>}
      {pressure !== null && <output>
        {(pressure / 1000).toLocaleString(language, {maximumFractionDigits: 4})} kPa{' '}
        <small>({pressure.toLocaleString(language, {maximumFractionDigits: 2})} Pa)</small>
      </output>}
    </div>
    <p className="note">{t('Pyodide loads from a CDN on first calculation. Inputs are processed locally in the browser. No backend or dataset upload.')}</p>
  </section>;
}
