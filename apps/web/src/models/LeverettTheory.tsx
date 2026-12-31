import {createElement} from 'react';
import type {ReactNode} from 'react';
import {Button,Dialog,DialogBody,DialogFooter} from '@blueprintjs/core';
import {useTranslation} from '../i18n';

// Formulas are MathML, which Chromium and Safari draw without a library.
const tag=(name:string)=>(...children:ReactNode[])=>createElement(name,null,...children);
const row=tag('mrow'),sub=tag('msub'),sup=tag('msup'),frac=tag('mfrac'),root=tag('msqrt'),i=tag('mi'),n=tag('mn'),o=tag('mo');
const Pc=sub(i('P'),i('c')),Se=sub(i('S'),i('e')),Je=sub(i('J'),i('e')),Sw=sub(i('S'),i('w')),Swr=sub(i('S'),i('wr'));
const Formula=({label,children}:{label:string;children:ReactNode})=>createElement('math',{'aria-label':label,displaystyle:'true',className:'model-formula'},children);

/** Numbers of the example are the reference sample of tests/fixtures/leverett_cases.json. */
export default function LeverettTheory({close}:{close:()=>void}){
  const t=useTranslation();
  return <Dialog isOpen onClose={close} title={t('Theory: Leverett J-function')} className="model-theory"><DialogBody>
    <h3>{t('When to use it')}</h3>
    <p>{t('Samples of one rock type reach the same saturation at different pressures. The J-function removes the effect of pore size and fluids, so that their curves fall on one line. The line and the porosity and permeability of another sample of this type give its saturation.')}</p>
    <h3>{t('Equation')}</h3>
    <Formula label="J(Sw) = Pc · √(k/φ) / (σ · cos θ)">{row(i('J'),o('('),Sw,o(')'),o('='),frac(row(Pc,root(row(i('k'),o('/'),i('φ')))),row(i('σ'),o('⁢'),i('cos'),o('⁡'),i('θ'))))}</Formula>
    <p>{t('Pc is capillary pressure in Pa, k is permeability in m², φ is porosity as a fraction, σ is interfacial tension in N/m, θ is the contact angle through the wetting phase. J has no unit.')}</p>
    <h3>{t('Four forms of the common curve')}</h3>
    <Formula label="Se = (Sw − Swr) / (1 − Swr)">{row(Se,o('='),frac(row(Sw,o('−'),Swr),row(n('1'),o('−'),Swr)))}</Formula>
    <dl>
      <dt>{t('Power law')}</dt><dd><Formula label="J = a · Se^(−b)">{row(i('J'),o('='),i('a'),o('⁢'),sup(Se,row(o('−'),i('b'))))}</Formula><p>{t('The simplest form. At a small J it gives a saturation above one. Such steps are counted as outside the model.')}</p></dd>
      <dt>{t('With entry threshold')}</dt><dd><Formula label="Se = (Je / J)^λ, J > Je">{row(Se,o('='),sup(row(o('('),frac(Je,i('J')),o(')')),i('λ')),o(','),i('J'),o('>'),Je)}</Formula><p>{t('Below the threshold Je the rock stays full of the wetting phase. This is the Brooks and Corey form. It suits rocks with a clear entry pressure.')}</p></dd>
      <dt>{t('Smooth')}</dt><dd><Formula label="Se = [1 + (αJ)^n]^(−(1 − 1/n))">{row(Se,o('='),sup(row(o('['),n('1'),o('+'),sup(row(o('('),i('α'),i('J'),o(')')),i('n')),o(']')),row(o('−'),o('('),n('1'),o('−'),n('1'),o('/'),i('n'),o(')'))))}</Formula><p>{t('The van Genuchten form. The curve leaves full saturation gradually, without a break.')}</p></dd>
      <dt>{t('Piecewise')}</dt><dd><p>{t('Medians of the samples at several knots, joined by straight lines over ln J. It assumes no shape. The lower saturation limit does not take part.')}</p></dd>
    </dl>
    <p>{t('The first three forms are fitted by the error of saturation. Every sample has the same total weight, so a detailed curve does not outweigh a short one.')}</p>
    <h3>{t('Two errors')}</h3>
    <p>{t('The error of the fit tells how close the curve is to the samples it was fitted to. The error of the prediction is found on core that the curve has not seen: one sample or one well is removed, the whole fit is repeated, and the removed curve is predicted. Both use the same steps. Samples of one well are often alike, so leaving out whole wells is the stricter check. Not one form is declared the best.')}</p>
    <h3>{t('Example')}</h3>
    <p>{t('k = 2·10⁻¹³ m², φ = 0.20, σ = 30 mN/m, θ = 0°. The characteristic length √(k/φ) is 1 µm. Pressures of 15, 30 and 60 kPa give J = 0.5, 1 and 2.')}</p>
    <h3>{t('Limits')}</h3>
    <p>{t('Do not mix drainage with imbibition, rock types or measurement methods. Near an angle of 90° the calculation loses its meaning. A good fit does not prove a good prediction: check the curve on samples that did not take part. The model is for research and has not been reviewed by an expert.')}</p>
    <h3>{t('References')}</h3>
    <ul>
      <li>Leverett (1941), <a href="https://doi.org/10.2118/941152-G" target="_blank" rel="noreferrer">Capillary Behavior in Porous Solids</a></li>
      <li>Brooks &amp; Corey (1964), <a href="https://wipp.energy.gov/library/CRA/CRA-2014/References/Others/Brooks_Corey_1964_Hydraulic_Properties_ERMS241117.pdf" target="_blank" rel="noreferrer">Hydraulic Properties of Porous Media</a></li>
      <li>van Genuchten (1980), <a href="https://doi.org/10.2136/sssaj1980.03615995004400050002x" target="_blank" rel="noreferrer">A Closed-form Equation for Predicting the Hydraulic Conductivity of Unsaturated Soils</a></li>
      <li>GeoLab, <a href="https://github.com/Rcon55/GeoLab/blob/main/docs/science/capillary-methods/ru/leverett.md" target="_blank" rel="noreferrer">{t('chapter of the handbook')}</a></li>
    </ul>
  </DialogBody><DialogFooter actions={<Button onClick={close}>{t('Close')}</Button>}/></Dialog>;
}
