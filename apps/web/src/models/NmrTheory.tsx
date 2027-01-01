import {Button,Dialog,DialogBody,DialogFooter} from '@blueprintjs/core';
import {fillMessage,useTranslation} from '../i18n';
import {Formula,frac,i,n,o,row,sub,sup} from './formula';

const phi=i('φ'),bvi=i('BVI'),ffi=i('FFI');

/** Numbers of the example are checked by hand in tests/test_nmr_permeability.py. */
export default function NmrTheory({close}:{close:()=>void}){
  const t=useTranslation();
  return <Dialog isOpen onClose={close} title={t('Theory: permeability by Timur and Coates')} className="model-theory"><DialogBody>
    <h3>{t('When to use it')}</h3>
    <p>{t('An NMR log sees only the fluid in pores. Fluid in large pores relaxes slowly and can flow, fluid in small pores relaxes fast and is held by the rock. The more free fluid stands against bound fluid, the larger the pores and the permeability.')}</p>
    <h3>{t('Equations')}</h3>
    <dl>
      <dt>{t('Timur–Coates equation')}</dt><dd><Formula label="k = (φ / C)^m · (FFI / BVI)^n">{row(i('k'),o('='),sup(row(o('('),frac(phi,i('C')),o(')')),i('m')),o('·'),sup(row(o('('),frac(ffi,bvi),o(')')),i('n')))}</Formula><p>{t('k is in mD, and porosity φ is in percent here. BVI is bound fluid and FFI is free fluid. The usual exponents are m = 4 and n = 2.')}</p></dd>
      <dt>{t('Free fluid')}</dt><dd><Formula label="FFI = φ − BVI">{row(ffi,o('='),phi,o('−'),bvi)}</Formula></dd>
    </dl>
    <h3>{t('Bound fluid from the spectrum')}</h3>
    <p>{t('Bound fluid is the sum of the spectrum to the left of the T2 cutoff. When the cutoff falls inside a bin, the bin is divided by the share of the logarithm of time. The usual cutoff is 33 ms for sandstone and 92 ms for carbonate, and for one rock it can differ several times. The best source is a test of core in a centrifuge.')}</p>
    <h3>{t('Total or effective')}</h3>
    <p>{t('Total porosity and its bound fluid both hold clay water. Effective porosity and its bound fluid both leave it out. Free fluid is the same, but permeability differs, most of all in shaly rock. Never take one from total and the other from effective. C belongs to the kind for which it was found.')}</p>
    <h3>{t('Example')}</h3>
    <p>{t('Porosity of 20% with 5% of bound fluid and C = 10 gives (20 / 10)⁴ · (15 / 5)² = 144 mD. Another common equation, SDR, with its usual coefficient and a mean T2 of 50 ms gives 16 mD for the same porosity. Such a difference is ordinary before the coefficient is fitted to core.')}</p>
    <h3>{t('Depths without a value')}</h3>
    <p>{t('Without bound fluid the equation gives infinity, and without free fluid it says nothing about flow. Such depths stay empty and are counted with their reason. Values are never clipped.')}</p>
    <FitTheory/>
    <h3>{t('Limits of the method')}</h3>
    <p>{t('Gas has few hydrogen atoms, so NMR porosity and permeability come out too low. Heavy oil relaxes fast and looks like bound fluid. Fractures and vugs are not described by the equation. C changes from field to field: with the exponent of 4, C twice as large gives permeability 16 times smaller. The model is for research and has not been reviewed by an expert.')}</p>
    <h3>{t('References')}</h3>
    <ul>
      <li>Coates, Xiao &amp; Prammer (1999), NMR Logging: Principles and Applications, Halliburton</li>
      <li>Energies (2022), 15, 518, <a href="https://www.mdpi.com/1996-1073/15/2/518" target="_blank" rel="noreferrer">doi 10.3390/en15020518</a></li>
      <li>GeoLab, <a href="https://github.com/Rcon55/GeoLab/blob/main/docs/science/nmr-permeability.md" target="_blank" rel="noreferrer">{t('formulas and limits of this model')}</a></li>
    </ul>
  </DialogBody><DialogFooter actions={<Button onClick={close}>{t('Close')}</Button>}/></Dialog>;
}

const mean=sub(i('T'),n('2LM'));
/** The same way for both equations. Only the place of the coefficient differs. */
function FitTheory({sdr=false}:{sdr?:boolean}){
  const t=useTranslation(),shift=i('Δ'),name=sdr?'a':'C';
  return <><h3>{t('Coefficient by core')}</h3>
    <p>{t('Every sample is compared with the mean of the curve, by logarithm, in a window around its depth. The median of the differences gives the coefficient, so one fractured sample does not move it. The exponents stay as they are.')}</p>
    <Formula label={sdr?'a by core = a · 10^Δ, Δ = median of log10(k core / k calculated)':'C by core = C · 10^(−Δ/m), Δ = median of log10(k core / k calculated)'}>{row(sub(i(name),n('0')),o('='),i(name),o('·'),sup(n('10'),sdr?shift:row(o('−'),shift,o('/'),i('m'))))}</Formula>
    <p>{fillMessage(t('{coefficient}₀ is the new coefficient, and Δ is the median of log₁₀(core permeability / calculated permeability). It does not depend on the coefficient that you started with.'),{coefficient:name})}</p>
    <p>{t('Samples from at least five depths are needed: one plug measured at several pressures is one place. When the correlation of logarithms is below 0.5, the page asks to match depths first. Both limits are our choice and not a standard.')}</p></>;
}
export function SdrTheory({close}:{close:()=>void}){
  const t=useTranslation();
  return <Dialog isOpen onClose={close} title={t('Theory: permeability by SDR')} className="model-theory"><DialogBody>
    <h3>{t('When to use it')}</h3>
    <p>{t('In rock filled with water the time T2 follows the size of pores: large pores relax slowly. So mean T2 stands for the mean pore size, and together with porosity it gives permeability. No cutoff is needed.')}</p>
    <h3>{t('Equations')}</h3>
    <dl>
      <dt>{t('SDR equation')}</dt><dd><Formula label="k = a · φ^m · T2LM^n">{row(i('k'),o('='),i('a'),o('·'),sup(phi,i('m')),o('·'),sup(mean,i('n')))}</Formula><p>{t('k is in mD, porosity φ is a fraction and mean T2 is in ms, so a is in mD/ms². The usual exponents are m = 4 and n = 2.')}</p></dd>
      <dt>{t('Mean T2')}</dt><dd><Formula label="T2LM = exp( Σ φi ln T2i / Σ φi )">{row(mean,o('='),i('exp'),o('('),frac(row(o('∑'),sub(phi,i('i')),i('ln'),sub(i('T'),n('2,i'))),row(o('∑'),sub(phi,i('i')))),o(')'))}</Formula><p>{t('φi is porosity of a bin, and T2i is its middle on the logarithmic scale. When a file keeps only a few wide bins, this mean is rougher than a ready curve of mean T2.')}</p></dd>
    </dl>
    <h3>{t('Example')}</h3>
    <p>{t('Porosity of 20%, mean T2 of 50 ms and a = 4 give 4 · 0.2⁴ · 50² = 16 mD. The equation of Timur and Coates with its usual coefficient and 5% of bound fluid gives 144 mD for the same porosity. Such a difference is ordinary before the coefficient is fitted to core.')}</p>
    <h3>{t('First bin without a lower boundary')}</h3>
    <p>{t('The middle of such a bin is not known, so the page asks for its boundary and never makes it up. Try two values: if permeability changes much, the result depends on this guess.')}</p>
    <FitTheory sdr/>
    <h3>{t('Limits of the method')}</h3>
    <p>{t('Oil and oil filtrate relax in their own time and not by the pore size, so mean T2 no longer describes the rock and permeability usually comes out too high. In gas it comes out too low. This cannot be corrected by the coefficient. Fractures and vugs are not described. The model is for research and has not been reviewed by an expert.')}</p>
    <h3>{t('Comparison with Timur and Coates')}</h3>
    <p>{t('When both models are made for one file, each page has a button that puts one permeability against the other. Where they part, look for oil, gas or a wrong cutoff. Agreement does not prove that the values are right.')}</p>
    <h3>{t('References')}</h3>
    <ul>
      <li>Energies (2022), 15, 518, <a href="https://www.mdpi.com/1996-1073/15/2/518" target="_blank" rel="noreferrer">doi 10.3390/en15020518</a></li>
      <li>PetroWiki, <a href="https://petrowiki.spe.org/Permeability_estimation_with_NMR_logging" target="_blank" rel="noreferrer">Permeability estimation with NMR logging</a></li>
      <li>GeoLab, <a href="https://github.com/Rcon55/GeoLab/blob/main/docs/science/nmr-permeability.md" target="_blank" rel="noreferrer">{t('formulas and limits of this model')}</a></li>
    </ul>
  </DialogBody><DialogFooter actions={<Button onClick={close}>{t('Close')}</Button>}/></Dialog>;
}
