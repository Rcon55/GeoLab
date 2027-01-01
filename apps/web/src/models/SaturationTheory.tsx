import {Button,Dialog,DialogBody,DialogFooter} from '@blueprintjs/core';
import {useTranslation} from '../i18n';
import {Formula,frac,i,n,o,row,sub,sup} from './formula';

const Sw=sub(i('S'),i('w')),Rw=sub(i('R'),i('w')),Rt=sub(i('R'),i('t')),Rsh=sub(i('R'),i('sh')),Vsh=sub(i('V'),i('sh')),phi=(index:string)=>sub(i('φ'),i(index));

/** Numbers of the example are checked by hand in tests/test_water_saturation.py. */
export default function SaturationTheory({close}:{close:()=>void}){
  const t=useTranslation();
  return <Dialog isOpen onClose={close} title={t('Theory: water saturation from resistivity')} className="model-theory"><DialogBody>
    <h3>{t('When to use it')}</h3>
    <p>{t('Grains, oil and gas do not conduct current, and salt water does. When porosity is known, resistivity shows what share of the pores holds water. The rest is oil or gas.')}</p>
    <h3>{t('Two equations')}</h3>
    <dl>
      <dt>{t('Archie')}</dt><dd><Formula label="Sw = (a · Rw / (φt^m · Rt))^(1/n)">{row(sup(Sw,i('n')),o('='),frac(row(i('a'),o('·'),Rw),row(sup(phi('t'),i('m')),o('·'),Rt)))}</Formula><p>{t('Rt is the resistivity reading and Rw the resistivity of formation water, both in Ω·m, φt is total porosity. The equation is for rock without conductive clay.')}</p></dd>
      <dt>{t('Simandoux, 1963')}</dt><dd><Formula label="1/Rt = φe^m · Sw^n / (a · Rw) + Vsh · Sw / Rsh">{row(frac(n('1'),Rt),o('='),frac(row(sup(phi('e'),i('m')),o('·'),sup(Sw,i('n'))),row(i('a'),o('·'),Rw)),o('+'),frac(row(Vsh,o('·'),Sw),Rsh))}</Formula><p>{t('The second term is the current through shale: Vsh is shale volume and Rsh its resistivity. φe is effective porosity. Without shale the equation is the same as Archie. Other equations are also known under this name, for example one with the factor 1 − Vsh.')}</p></dd>
    </dl>
    <h3>{t('Example')}</h3>
    <p>{t('Porosity of 20%, a = 1, m = n = 2, Rw = 0.1 Ω·m and a reading of 10 Ω·m give a saturation of 50% by both equations. With 20% of shale of 4 Ω·m and the same effective porosity Simandoux gives 44%.')}</p>
    <h3>{t('Pickett plot')}</h3>
    <p>{t('On logarithmic axes of resistivity and porosity, depths with the same saturation lie on a straight line by Archie. The slope depends on m, the place on a · Rw. Points of a water-bearing layer should lie on the line Sw = 1. When many of them lie to the left of it, Rw is too high.')}</p>
    <h3>{t('Values above 100%')}</h3>
    <p>{t('There cannot be more water than pores, but the model does not cut such values: they show that Rw, m or porosity do not fit the rock. The page counts them, and the depth plot has a line at 1.')}</p>
    <h3>{t('Apparent water resistivity')}</h3>
    <Formula label="Rwa = φ^m · Rt / a">{row(sub(i('R'),i('wa')),o('='),frac(row(sup(i('φ'),i('m')),o('·'),Rt),i('a')))}</Formula>
    <p>{t('Where the pores hold only water, this value equals Rw. The page calculates its median over an interval that you call water-bearing. It is a hint and is never put into the model on its own.')}</p>
    <h3>{t('Limits')}</h3>
    <p>{t('One formation water and one set of values act on the whole interval. Rw must be at the temperature of the formation. Thin layers, mud filtrate, conductive minerals and fresh water give wrong saturation. The curves are used as they are in the file. The model is for research and has not been reviewed by an expert.')}</p>
    <h3>{t('References')}</h3>
    <ul>
      <li>Archie (1942), The Electrical Resistivity Log as an Aid in Determining Some Reservoir Characteristics, Trans. AIME 146</li>
      <li>Simandoux (1963), Mesures diélectriques en milieu poreux, application à la mesure des saturations en eau, Revue de l’IFP</li>
      <li>GeoLab, <a href="https://github.com/Rcon55/GeoLab/blob/main/docs/science/water-saturation.md" target="_blank" rel="noreferrer">{t('formulas and limits of this model')}</a></li>
    </ul>
  </DialogBody><DialogFooter actions={<Button onClick={close}>{t('Close')}</Button>}/></Dialog>;
}
