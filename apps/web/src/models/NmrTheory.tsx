import {Button,Dialog,DialogBody,DialogFooter} from '@blueprintjs/core';
import {useTranslation} from '../i18n';
import {Formula,frac,i,n,o,row,sup} from './formula';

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
