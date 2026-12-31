import type {ReactNode} from 'react';
import {Button,Dialog,DialogBody,DialogFooter} from '@blueprintjs/core';
import {useTranslation} from '../i18n';
import {Formula,frac,i,n,o,root,row,sub,sup} from './formula';

const Vsh=sub(i('V'),i('sh')),I=sub(i('I'),i('GR')),GR=(index?:string)=>index?sub(i('GR'),i(index)):i('GR');
const power=(...exponent:ReactNode[])=>sup(n('2'),row(...exponent));

/** Numbers of the example are checked by hand in tests/test_shale_volume.py. */
export default function ShaleTheory({close}:{close:()=>void}){
  const t=useTranslation();
  return <Dialog isOpen onClose={close} title={t('Theory: shale volume from gamma ray')} className="model-theory"><DialogBody>
    <h3>{t('When to use it')}</h3>
    <p>{t('Clay minerals hold potassium and thorium, so shale emits more gamma rays than clean sandstone or limestone. The model shows where each reading stands between a clean layer and shale. Porosity and water saturation need this value to remove the effect of shale.')}</p>
    <h3>{t('Gamma ray index')}</h3>
    <Formula label="I = (GR − GRclean) / (GRshale − GRclean)">{row(I,o('='),frac(row(GR(),o('−'),GR('clean')),row(GR('shale'),o('−'),GR('clean'))))}</Formula>
    <p>{t('GR is the reading, GR clean and GR shale are the two lines, all in gAPI. The index has no unit. A reading below the clean line takes 0 and a reading above the shale line takes 1. The page counts both.')}</p>
    <h3>{t('Five relations')}</h3>
    <dl>
      <dt>{t('Linear')}</dt><dd><Formula label="Vsh = I">{row(Vsh,o('='),I)}</Formula><p>{t('The simplest one. It gives the largest volume of the five.')}</p></dd>
      <dt>{t('Larionov, Tertiary rocks')}</dt><dd><Formula label="Vsh = 0.083 · (2^(3.7·I) − 1)">{row(Vsh,o('='),n('0.083'),o('('),power(n('3.7'),I),o('−'),n('1'),o(')'))}</Formula><p>{t('For young, weakly cemented rocks.')}</p></dd>
      <dt>{t('Larionov, older rocks')}</dt><dd><Formula label="Vsh = 0.33 · (2^(2·I) − 1)">{row(Vsh,o('='),n('0.33'),o('('),power(n('2'),I),o('−'),n('1'),o(')'))}</Formula><p>{t('For rocks older than Tertiary, usually well cemented.')}</p></dd>
      <dt>{t('Clavier')}</dt><dd><Formula label="Vsh = 1.7 − √(3.38 − (I + 0.7)²)">{row(Vsh,o('='),n('1.7'),o('−'),root(row(n('3.38'),o('−'),sup(row(o('('),I,o('+'),n('0.7'),o(')')),n('2')))))}</Formula><p>{t('Lies between the two Larionov relations over most of the range.')}</p></dd>
      <dt>{t('Stieber')}</dt><dd><Formula label="Vsh = I / (3 − 2·I)">{row(Vsh,o('='),frac(I,row(n('3'),o('−'),n('2'),I)))}</Formula><p>{t('Close to the Larionov relation for Tertiary rocks.')}</p></dd>
    </dl>
    <h3>{t('Example')}</h3>
    <p>{t('Lines of 30 and 120 gAPI and a reading of 75 gAPI give I = 0.5. Shale volume is 50% by the linear relation, 22% and 33% by Larionov for Tertiary and older rocks, 31% by Clavier and 25% by Stieber.')}</p>
    <h3>{t('Limits')}</h3>
    <p>{t('Gamma ray is not a direct measure of clay. Feldspar, mica and uranium raise it without shale. The lines depend on the tool, the mud and the hole, so they are not carried from well to well. The curve is used as it is in the file, without corrections. Check the result against core. The model is for research and has not been reviewed by an expert.')}</p>
    <h3>{t('References')}</h3>
    <ul>
      <li>Larionov (1969), {t('Borehole radiometry')}</li>
      <li>Stieber (1970), Pulsed Neutron Capture Log Evaluation in the Louisiana Gulf Coast, SPE 2961</li>
      <li>Clavier, Hoyle &amp; Meunier (1971), Quantitative Interpretation of Thermal Neutron Decay Time Logs, JPT 23</li>
      <li>GeoLab, <a href="https://github.com/Rcon55/GeoLab/blob/main/docs/science/shale-volume.md" target="_blank" rel="noreferrer">{t('formulas and limits of this model')}</a></li>
    </ul>
  </DialogBody><DialogFooter actions={<Button onClick={close}>{t('Close')}</Button>}/></Dialog>;
}
