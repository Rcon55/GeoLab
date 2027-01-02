import {Button,Dialog,DialogBody,DialogFooter} from '@blueprintjs/core';
import {useTranslation} from '../i18n';
import {Formula,frac,i,n,o,row,sub,sup} from './formula';

const V=(index:string)=>sub(i('V'),i(index)),p=(index:string)=>sub(i('p'),i(index)),phi=sub(i('φ'),i('e')),Sw=sub(i('S'),i('w')),Rw=sub(i('R'),i('w')),Rt=sub(i('R'),i('t')),Rsh=sub(i('R'),i('sh'));

/** Numbers of the example are checked by hand in tests/test_joint_log_model.py. */
export default function JointTheory({close}:{close:()=>void}){
  const t=useTranslation();
  return <Dialog isOpen onClose={close} title={t('Theory: joint interpretation of well logs')} className="model-theory"><DialogBody>
    <h3>{t('When to use it')}</h3>
    <p>{t('When one file has several logs, each of them says something about shale and pores. The model looks for volumes that explain all of them at once. It also shows where the logs do not agree, and a chain of separate models does not.')}</p>
    <h3>{t('What is calculated')}</h3>
    <dl>
      <dt>{t('Reading of a log')}</dt><dd><Formula label="m = Vr · pr + Vsh · psh + φe · pf">{row(i('m'),o('='),V('r'),o('·'),p('r'),o('+'),V('sh'),o('·'),p('sh'),o('+'),phi,o('·'),p('f'))}</Formula><p>{t('Vr, Vsh and φe are the shares of rock, shale and pores. p are the readings in pure rock, shale and fluid. For sonic this is the Wyllie equation. For gamma ray it is an approximation.')}</p></dd>
      <dt>{t('Conditions')}</dt><dd><Formula label="Vr + Vsh + φe = 1">{row(V('r'),o('+'),V('sh'),o('+'),phi,o('='),n('1'))}</Formula><p>{t('Each share is from zero to one. When the best shares would be negative, the model takes the best ones on the border.')}</p></dd>
      <dt>{t('What is made the smallest')}</dt><dd><Formula label="Q = Σ ((reading − calculated) / uncertainty)²">{row(i('Q'),o('='),o('∑'),sup(row(o('('),frac(row(i('m'),o('−'),sub(i('m'),i('calc'))),i('σ')),o(')')),n('2')))}</Formula><p>{t('σ is the uncertainty of the log. A difference of 0.03 g/cm³ in density and of 10 gAPI in gamma ray then weigh the same.')}</p></dd>
      <dt>{t('Water saturation')}</dt><dd><Formula label="1/Rt = φe^m · Sw^n / (a · Rw) + Vsh · Sw / Rsh">{row(frac(n('1'),Rt),o('='),frac(row(sup(phi,i('m')),o('·'),sup(Sw,i('n'))),row(i('a'),o('·'),Rw)),o('+'),frac(row(V('sh'),o('·'),Sw),Rsh))}</Formula><p>{t('This is the Simandoux equation of the saturation model. It takes the volumes of the same depth.')}</p></dd>
    </dl>
    <h3>{t('Example')}</h3>
    <p>{t('Let gamma ray in sandstone, shale and water be 20, 140 and 0 gAPI, density 2.65, 2.5 and 1 g/cm³, neutron porosity 0, 0.35 and 1. Readings of 40 gAPI, 2.29 g/cm³ and 0.27 give 60% of rock, 20% of shale and 20% of pores with a misfit of zero. With 10 Ω·m, Rw = 0.1, Rsh = 4, a = 1 and m = n = 2 saturation is 44%.')}</p>
    <h3>{t('Misfit')}</h3>
    <p>{t('The misfit is Q divided by the number of spare logs: all logs without two. About one is normal. A large misfit means that these volumes cannot explain the readings. Look at the plot of measured and calculated logs to see which one stands apart. It is not always the wrong one: the readings in pure rock can be wrong.')}</p>
    <p>{t('A small misfit does not prove the volumes. Different minerals can give the same readings, and a part of an error in the rock goes into porosity.')}</p>
    <h3>{t('Limit of saturation')}</h3>
    <p>{t('Resistivity adds one equation and one unknown, so on its own it does not change shale and porosity. When saturation must not be above 100%, rock full of water has to conduct at least as well as measured, and porosity grows. In a test on a real well the porosity moved by 3.5 percentage points when Rw changed from 0.05 to 0.1 Ω·m. That is why the limit is off at first.')}</p>
    <h3>{t('Limits')}</h3>
    <p>{t('There is one rock and one shale. Limestone, dolomite, feldspar or coal inside sandstone is taken for a mixture of sandstone, shale and pores. There is no correction for gas, washouts and mud. Tools see different volumes, so thin layers give a false misfit. The model is for research and has not been reviewed by an expert.')}</p>
    <h3>{t('References')}</h3>
    <ul>
      <li>Mayer (1982), Method of evaluating formations traversed by a borehole, US 4338664</li>
      <li>Newell et al. (2021), Mineral composition analysis by linear inversion of log data, BGS OR/21/006</li>
      <li>Simandoux (1963), Mesures diélectriques en milieu poreux, application à la mesure des saturations en eau, Revue de l’IFP</li>
      <li>GeoLab, <a href="https://github.com/Rcon55/GeoLab/blob/main/docs/science/joint-log-model.md" target="_blank" rel="noreferrer">{t('formulas and limits of this model')}</a></li>
    </ul>
  </DialogBody><DialogFooter actions={<Button onClick={close}>{t('Close')}</Button>}/></Dialog>;
}
