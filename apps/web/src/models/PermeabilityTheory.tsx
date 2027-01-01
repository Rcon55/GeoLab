import {Button,Dialog,DialogBody,DialogFooter} from '@blueprintjs/core';
import {useTranslation} from '../i18n';
import {Formula,frac,i,n,o,root,row,sub,sup} from './formula';

const phi=i('φ'),phiZ=sub(i('φ'),i('z')),rest=row(n('1'),o('−'),phi);

/** Numbers of the example are checked by hand in tests/test_core_permeability.py. */
export default function PermeabilityTheory({close}:{close:()=>void}){
  const t=useTranslation();
  return <Dialog isOpen onClose={close} title={t('Theory: permeability by flow zones')} className="model-theory"><DialogBody>
    <h3>{t('When to use it')}</h3>
    <p>{t('Samples of one porosity can differ in permeability a thousand times, because their pores have different size and shape. The flow zone indicator (FZI) puts together samples with similar pores. Inside such a class permeability depends on porosity much more closely.')}</p>
    <h3>{t('Equations')}</h3>
    <dl>
      <dt>{t('Rock quality index')}</dt><dd><Formula label="RQI = √(k / φ)">{row(i('RQI'),o('='),root(frac(i('k'),phi)))}</Formula><p>{t('k is permeability and φ is porosity as a fraction. RQI is a length and is shown in µm. With k in mD it equals 0.0314 · √(k/φ).')}</p></dd>
      <dt>{t('Normalized porosity')}</dt><dd><Formula label="φz = φ / (1 − φ)">{row(phiZ,o('='),frac(phi,rest))}</Formula><p>{t('Volume of pores divided by volume of grains.')}</p></dd>
      <dt>{t('Flow zone indicator')}</dt><dd><Formula label="FZI = RQI / φz">{row(i('FZI'),o('='),frac(i('RQI'),phiZ))}</Formula><p>{t('Samples with one FZI lie on one straight line on the chart of RQI and φz.')}</p></dd>
      <dt>{t('Permeability back from FZI')}</dt><dd><Formula label="k = FZI² · φ³ / (1 − φ)²">{row(i('k'),o('='),sup(i('FZI'),n('2')),o('·'),frac(sup(phi,n('3')),sup(row(o('('),rest,o(')')),n('2'))))}</Formula><p>{t('The line of a class uses the logarithmic mean of FZI of its samples. It is drawn only inside the porosity of these samples.')}</p></dd>
    </dl>
    <h3>{t('Example')}</h3>
    <p>{t('Permeability of 100 mD and porosity of 20% give RQI = 0.702 µm, φz = 0.25 and FZI = 2.81 µm.')}</p>
    <h3>{t('Where the limits come from')}</h3>
    <p>{t('Limits are set by you: by gaps on the histogram of FZI, by description of core or by rock types. The button takes the limits of discrete rock types: DRT = 2 · ln FZI + 10.6 with FZI in µm, rounded to a whole number. It is a ruler with equal steps and knows nothing about geology, so join types that are one rock.')}</p>
    <h3>{t('How to read the scatter')}</h3>
    <p>{t('Scatter of 2 times means that permeability usually is up to two times above or below the line. The straight line of log k and porosity is there to compare. Classes are made from the measured permeability, so they win even when there is no geology behind them. To predict permeability in a well without core, the class must be known from something else, for example from logs.')}</p>
    <h3>{t('Limits of the method')}</h3>
    <p>{t('The equations come from flow through a bundle of tubes. Fractures and large vugs give very high FZI at low porosity: leave such samples out with a subset. Porosity and permeability must be measured at one pressure. Different kinds of permeability, for example gas and Klinkenberg, must not be mixed. The model is for research and has not been reviewed by an expert.')}</p>
    <h3>{t('References')}</h3>
    <ul>
      <li>Amaefule et al. (1993), Enhanced Reservoir Description: Using Core and Log Data to Identify Hydraulic (Flow) Units and Predict Permeability in Uncored Intervals/Wells, SPE 26436</li>
      <li>GeoLab, <a href="https://github.com/Rcon55/GeoLab/blob/main/docs/science/core-permeability.md" target="_blank" rel="noreferrer">{t('formulas and limits of this model')}</a></li>
    </ul>
  </DialogBody><DialogFooter actions={<Button onClick={close}>{t('Close')}</Button>}/></Dialog>;
}
