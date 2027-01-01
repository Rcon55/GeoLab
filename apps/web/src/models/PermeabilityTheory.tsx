import type {ReactNode} from 'react';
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

const R35=sub(i('R'),n('35')),log=(value:ReactNode)=>row(i('log'),o('\u2061'),value);
export function R35Theory({close}:{close:()=>void}){
  const t=useTranslation();
  return <Dialog isOpen onClose={close} title={t('Theory: permeability by pore throat size')} className="model-theory"><DialogBody>
    <h3>{t('When to use it')}</h3>
    <p>{t('Narrow throats between pores hold the flow back more than the pores themselves. R35 is the radius of the throats through which mercury has entered when it fills 35% of the pores. Winland found how to estimate it from porosity and permeability, without a mercury test. Samples with close R35 make one class.')}</p>
    <h3>{t('Equations')}</h3>
    <dl>
      <dt>{t('Winland equation')}</dt><dd><Formula label="log R35 = 0.732 + 0.588 log k − 0.864 log φ">{row(log(R35),o('='),n('0.732'),o('+'),n('0.588'),o('·'),log(i('k')),o('−'),n('0.864'),o('·'),log(phi))}</Formula><p>{t('R35 is in µm, k is permeability to air in mD without correction, and φ is porosity in percent. Logarithms are decimal.')}</p></dd>
      <dt>{t('Permeability back from R35')}</dt><dd><Formula label="log k = (log R35 − 0.732 + 0.864 log φ) / 0.588">{row(log(i('k')),o('='),frac(row(log(R35),o('−'),n('0.732'),o('+'),n('0.864'),o('·'),log(phi)),n('0.588')))}</Formula><p>{t('The line of a class uses the logarithmic mean of R35 of its samples. It is drawn only inside the porosity of these samples.')}</p></dd>
    </dl>
    <h3>{t('Example')}</h3>
    <p>{t('Permeability of 100 mD and porosity of 20% give R35 = 6.08 µm. This is a macroporous rock.')}</p>
    <h3>{t('Where the limits come from')}</h3>
    <p>{t('The button takes usual sizes of pore throats: less than 0.1 µm is nanopores, 0.1–0.5 micropores, 0.5–2 mesopores, 2–10 macropores, and more than 10 megapores. They are the same for any field. Move them when the histogram of R35 or description of core shows other groups.')}</p>
    <h3>{t('How to read the scatter')}</h3>
    <p>{t('Scatter of 2 times means that permeability usually is up to two times above or below the line. The straight line of log k and porosity is there to compare. Classes are made from the measured permeability, so they win even when there is no geology behind them. To predict permeability in a well without core, the class must be known from something else, for example from logs.')}</p>
    <h3>{t('Limits of the method')}</h3>
    <p>{t('The coefficients were fitted to one set of samples and may not suit your rock. In carbonates with vugs and fractures the equation works worse. Permeability corrected by Klinkenberg gives a smaller R35 than permeability to air. Porosity and permeability must be measured at one pressure. R35 here is an estimate, not a mercury measurement. The model is for research and has not been reviewed by an expert.')}</p>
    <h3>{t('References')}</h3>
    <ul>
      <li>Kolodzie (1980), Analysis of Pore Throat Size and Use of the Waxman-Smits Equation to Determine OOIP in Spindle Field, Colorado, SPE 9382</li>
      <li>GeoLab, <a href="https://github.com/Rcon55/GeoLab/blob/main/docs/science/core-permeability.md" target="_blank" rel="noreferrer">{t('formulas and limits of this model')}</a></li>
    </ul>
  </DialogBody><DialogFooter actions={<Button onClick={close}>{t('Close')}</Button>}/></Dialog>;
}

/** Permeability along a log uses the line that core gave to one class. */
export function PermeabilityLogTheory({close}:{close:()=>void}){
  const t=useTranslation();
  return <Dialog isOpen onClose={close} title={t('Theory: permeability along the log')} className="model-theory"><DialogBody>
    <h3>{t('When to use it')}</h3>
    <p>{t('Logs give porosity at every depth, and core gives permeability only where samples were taken. Inside one class of rock permeability follows porosity along one line, so porosity of the log can be turned into permeability.')}</p>
    <h3>{t('Equations')}</h3>
    <dl>
      <dt>{t('Line of an FZI class')}</dt><dd><Formula label="k = FZI² · φ³ / (1 − φ)²">{row(i('k'),o('='),sup(i('FZI'),n('2')),o('·'),frac(sup(phi,n('3')),sup(row(o('('),rest,o(')')),n('2'))))}</Formula></dd>
      <dt>{t('Line of an R35 class')}</dt><dd><Formula label="log k = (log R35 − 0.732 + 0.864 log φ) / 0.588">{row(log(i('k')),o('='),frac(row(log(R35),o('−'),n('0.732'),o('+'),n('0.864'),o('·'),log(phi)),n('0.588')))}</Formula></dd>
    </dl>
    <p>{t('FZI or R35 is the logarithmic mean of the class. Porosity comes from the log.')}</p>
    <h3>{t('Example')}</h3>
    <p>{t('A class has FZI = 2.81 µm. At porosity of 20% permeability is 100 mD, at 10% it is 9.9 mD.')}</p>
    <h3>{t('Why you choose the class')}</h3>
    <p>{t('One porosity fits every class, and permeability of the classes can differ a thousand times. The class is known only from core of this interval or from other logs. So one calculation covers one interval of one class. For other rock make a copy with another interval and class.')}</p>
    <h3>{t('Limits of the method')}</h3>
    <p>{t('The curve can be no better than porosity of the log: at 20% a mistake of 2 points changes permeability about 1.4 times. Outside the porosity of the samples the line is not supported by core. The scatter of the class on the page of the core model shows how far single samples stand from the line. Fractures are not taken into account. The model is for research and has not been reviewed by an expert.')}</p>
    <h3>{t('References')}</h3>
    <ul><li>GeoLab, <a href="https://github.com/Rcon55/GeoLab/blob/main/docs/science/core-permeability.md" target="_blank" rel="noreferrer">{t('formulas and limits of this model')}</a></li></ul>
  </DialogBody><DialogFooter actions={<Button onClick={close}>{t('Close')}</Button>}/></Dialog>;
}
