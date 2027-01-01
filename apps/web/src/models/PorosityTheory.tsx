import {Button,Dialog,DialogBody,DialogFooter} from '@blueprintjs/core';
import {useTranslation} from '../i18n';
import {Formula,frac,i,n,o,row,sub} from './formula';

const phi=(index:string)=>sub(i('φ'),i(index)),rho=(index:string)=>sub(i('ρ'),i(index)),dt=(index?:string)=>index?sub(i('Δt'),i(index)):i('Δt'),Vsh=sub(i('V'),i('sh'));

/** Numbers of the example are checked by hand in tests/test_log_porosity.py. */
export default function PorosityTheory({close}:{close:()=>void}){
  const t=useTranslation();
  return <Dialog isOpen onClose={close} title={t('Theory: porosity from logs')} className="model-theory"><DialogBody>
    <h3>{t('When to use it')}</h3>
    <p>{t('No log measures porosity itself. Density, sonic and neutron logs answer to the rock and the fluid together. When the properties of both are known, the share of fluid is the porosity.')}</p>
    <h3>{t('Total porosity')}</h3>
    <dl>
      <dt>{t('By density')}</dt><dd><Formula label="φD = (ρma − ρb) / (ρma − ρf)">{row(phi('D'),o('='),frac(row(rho('ma'),o('−'),rho('b')),row(rho('ma'),o('−'),rho('f'))))}</Formula><p>{t('ρb is the density reading, ρma the density of the grains and ρf the density of the fluid. Density of a mixture is additive, so the equation is exact when the values are right.')}</p></dd>
      <dt>{t('By density and neutron')}</dt><dd><Formula label="φt = (φD + φN) / 2">{row(phi('t'),o('='),frac(row(phi('D'),o('+'),phi('N')),n('2')))}</Formula><p>{t('φN is the neutron reading. An error in the type of the rock moves the two porosities in opposite directions, so their mean depends on it less. Both must be on the scale of the same rock. The mean is for pores with liquid: in gas it is not enough.')}</p></dd>
      <dt>{t('By sonic, the Wyllie equation')}</dt><dd><Formula label="φS = (Δt − Δtma) / (Δtf − Δtma) / Cp">{row(phi('S'),o('='),frac(row(dt(),o('−'),dt('ma')),row(dt('f'),o('−'),dt('ma'))),o('·'),frac(n('1'),sub(i('C'),i('p'))))}</Formula><p>{t('Δt is the slowness reading, Δtma and Δtf belong to the grains and the fluid, Cp is the compaction factor. The equation is empirical and is made for compacted rock with even pores between grains. It does not see vugs and fractures well.')}</p></dd>
    </dl>
    <h3>{t('Effective porosity')}</h3>
    <Formula label="φe = φt − Vsh · φsh">{row(phi('e'),o('='),phi('t'),o('−'),Vsh,o('·'),phi('sh'))}</Formula>
    <p>{t('φsh is the porosity that the same equation gives in pure shale, from the values of shale on the page. It is water bound to clay. Without a shale correction effective porosity equals total porosity.')}</p>
    <h3>{t('Example')}</h3>
    <p>{t('Density of 2.32 g/cm³ with a matrix of 2.65 and a fluid of 1.00 g/cm³ gives a porosity of 20%. With 20% of shale whose density is 2.45 g/cm³, the porosity of shale is 12.1% and effective porosity is 17.6%.')}</p>
    <h3>{t('Values that are not replaced')}</h3>
    <p>{t('Porosity of zero or less and of one or more is not possible. Such a depth gets no value, and the page counts it with its reason. Many of them mean that the values do not fit the rock.')}</p>
    <h3>{t('Limits')}</h3>
    <p>{t('One set of values acts on the whole interval. Washed-out holes, gas, coal, anhydrite and heavy minerals give wrong porosity without a warning. The curves are used as they are in the file. Compare the result with core. The model is for research and has not been reviewed by an expert.')}</p>
    <h3>{t('References')}</h3>
    <ul>
      <li>Wyllie, Gregory &amp; Gardner (1956), Elastic Wave Velocities in Heterogeneous and Porous Media, Geophysics 21</li>
      <li>AAPG Wiki, <a href="https://wiki.aapg.org/Standard_interpretation" target="_blank" rel="noreferrer">Standard interpretation</a></li>
      <li>GeoLab, <a href="https://github.com/Rcon55/GeoLab/blob/main/docs/science/log-porosity.md" target="_blank" rel="noreferrer">{t('formulas and limits of this model')}</a></li>
    </ul>
  </DialogBody><DialogFooter actions={<Button onClick={close}>{t('Close')}</Button>}/></Dialog>;
}
