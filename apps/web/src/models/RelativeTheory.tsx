import {Button,Dialog,DialogBody,DialogFooter} from '@blueprintjs/core';
import {useTranslation} from '../i18n';
import {Formula,frac,i,n,o,row,sub,sup} from './formula';

const S=(index:string)=>sub(i('S'),i(index)),kr=(index:string)=>sub(i('k'),i(index)),share=sup(i('S'),o('*'));

/** Numbers of the example are checked by hand in tests/test_relative_permeability.py. */
export function RelativeTheory({close}:{close:()=>void}){
  const t=useTranslation();
  return <Dialog isOpen onClose={close} title={t('Theory: relative permeability by Corey')} className="model-theory"><DialogBody>
    <h3>{t('When to use it')}</h3>
    <p>{t('When two fluids flow together, each one hinders the other. Relative permeability shows what share of permeability is left for each fluid at a given saturation. A core test gives a few points. The Corey equation draws a smooth curve through them with one parameter for each phase.')}</p>
    <h3>{t('Equations')}</h3>
    <dl>
      <dt>{t('Normalized saturation')}</dt><dd><Formula label="S* = (S1 − S1r) / (1 − S1r − S2r)">{row(share,o('='),frac(row(S('1'),o('−'),S('1r')),row(n('1'),o('−'),S('1r'),o('−'),S('2r'))))}</Formula><p>{t('The share of the saturation that can move: 0 where the first phase stops and 1 where the second one stops. S1r and S2r are the residual saturations.')}</p></dd>
      <dt>{t('First phase')}</dt><dd><Formula label="kr1 = kr1e · S*^n1">{row(kr('r1'),o('='),kr('r1e'),o('·'),sup(share,i('n₁')))}</Formula><p>{t('Water, or oil in the pair of oil and gas.')}</p></dd>
      <dt>{t('Second phase')}</dt><dd><Formula label="kr2 = kr2e · (1 − S*)^n2">{row(kr('r2'),o('='),kr('r2e'),o('·'),sup(row(o('('),n('1'),o('−'),share,o(')')),i('n₂')))}</Formula><p>{t('Oil or gas. The ends kr1e and kr2e are the highest points of the curves.')}</p></dd>
    </dl>
    <h3>{t('Example')}</h3>
    <p>{t('Residual saturations of 20% and 20%, water saturation of 50%: S* = 0.5. With the end of 0.5 and the exponent of 2, relative permeability to water is 0.5 · 0.5² = 0.125.')}</p>
    <h3>{t('How the exponent is found')}</h3>
    <p>{t('The ends stay as you set them, and only the exponent is fitted, for each test, branch and phase on its own. At least three points between the residual saturations are needed. Points at the ends and zeros do not take part. Zeros are not replaced with small numbers.')}</p>
    <h3>{t('Why the end points matter')}</h3>
    <p>{t('An error in the residual saturation changes the exponent more than the scatter of points does. In a trial with the true exponent of 3, an error of 5 percentage points gave 2.2 or 3.6. So Studio does not choose the residual saturation for you and shows how the exponent reacts to it.')}</p>
    <h3>{t('Common curve of several samples')}</h3>
    <p>{t('The end points differ between samples of one rock, and the shape is often alike. So saturation is normalized, kr is divided by the end of its curve, and one shape is fitted to all samples of a branch. To check it, each sample is left out in turn with all its tests, and the others predict it. Its end points are taken from its own data, so the check judges the shape only.')}</p>
    <h3>{t('Limits of the method')}</h3>
    <p>{t('The equation has no inflection, so it does not fit S-shaped curves: look at the error and at the chart of calculated and measured values. Drainage and imbibition have different curves. Nothing requires the two values to add up to 1. Capillary end effects, trapping of gas and three phases are not described. The curve is drawn only between the residual saturations. The model is for research and has not been reviewed by an expert.')}</p>
    <h3>{t('References')}</h3>
    <ul>
      <li>PetroWiki, <a href="https://petrowiki.spe.org/Relative_permeability_models" target="_blank" rel="noreferrer">Relative permeability models</a></li>
      <li>Petroleum Engineering Handbook, <a href="https://petrowiki.spe.org/PEH:Relative_Permeability_and_Capillary_Pressure" target="_blank" rel="noreferrer">Relative Permeability and Capillary Pressure</a></li>
      <li>GeoLab, <a href="https://github.com/Rcon55/GeoLab/blob/main/docs/science/relative-permeability.md" target="_blank" rel="noreferrer">{t('formulas and limits of this model')}</a></li>
    </ul>
  </DialogBody><DialogFooter actions={<Button onClick={close}>{t('Close')}</Button>}/></Dialog>;
}

/** The example is checked by hand in the same file of tests. */
export function LetTheory({close}:{close:()=>void}){
  const t=useTranslation(),other=row(o('('),n('1'),o('−'),share,o(')'));
  return <Dialog isOpen onClose={close} title={t('Theory: relative permeability by LET')} className="model-theory"><DialogBody>
    <h3>{t('When to use it')}</h3>
    <p>{t('The Corey curve bends only one way. Measured curves are sometimes S-shaped: slow near the residual saturation, steep in the middle and flat near the end. LET describes such curves with three parameters for each phase. It needs more points, so try Corey first.')}</p>
    <h3>{t('Equations')}</h3>
    <dl>
      <dt>{t('Normalized saturation')}</dt><dd><Formula label="S* = (S1 − S1r) / (1 − S1r − S2r)">{row(share,o('='),frac(row(S('1'),o('−'),S('1r')),row(n('1'),o('−'),S('1r'),o('−'),S('2r'))))}</Formula><p>{t('The share of the saturation that can move: 0 where the first phase stops and 1 where the second one stops. S1r and S2r are the residual saturations.')}</p></dd>
      <dt>{t('First phase')}</dt><dd><Formula label="kr1 = kr1e · S*^L / (S*^L + E · (1 − S*)^T)">{row(kr('r1'),o('='),kr('r1e'),o('·'),frac(sup(share,i('L')),row(sup(share,i('L')),o('+'),i('E'),o('·'),sup(other,i('T')))))}</Formula><p>{t('Water, or oil in the pair of oil and gas.')}</p></dd>
      <dt>{t('Second phase')}</dt><dd><Formula label="kr2 = kr2e · (1 − S*)^L / ((1 − S*)^L + E · S*^T)">{row(kr('r2'),o('='),kr('r2e'),o('·'),frac(sup(other,i('L')),row(sup(other,i('L')),o('+'),i('E'),o('·'),sup(share,i('T')))))}</Formula><p>{t('Each phase has its own L, E and T.')}</p></dd>
    </dl>
    <h3>{t('What the parameters do')}</h3>
    <p>{t('L shapes the lower part of the curve, T the upper one, and E moves the steep part between them. The authors advise L from 1, E above 0 and T from 0.5. Studio searches for L from 1 to 20, E from 0.001 to 1000 and T from 0.5 to 20.')}</p>
    <h3>{t('Example')}</h3>
    <p>{t('S* = 0.5, L = 2, E = 1, T = 2: the fraction is 0.25 / (0.25 + 0.25) = 0.5. With the end of 0.5 relative permeability is 0.25. Corey with the exponent of 2 gives 0.125 there.')}</p>
    <h3>{t('Is LET better than Corey')}</h3>
    <p>{t('More parameters almost always fit the points closer, even when they describe only the scatter. So Studio fits Corey to the same points and asks how often chance alone would give such a gain (an F-test). LET is preferred below 5%. With five or six points even a real S-shape often stays unproven.')}</p>
    <h3>{t('Common curve of several samples')}</h3>
    <p>{t('The end points differ between samples of one rock, and the shape is often alike. So saturation is normalized, kr is divided by the end of its curve, and one shape is fitted to all samples of a branch. To check it, each sample is left out in turn with all its tests, and the others predict it. Its end points are taken from its own data, so the check judges the shape only.')}</p>
    <h3>{t('Limits of the method')}</h3>
    <p>{t('At least five points between the residual saturations are needed. L, E and T can replace one another: different sets give almost the same curve, so do not compare them between samples without looking at the curves. The end points matter as much as in Corey. Capillary end effects, trapping of gas and three phases are not described. The model is for research and has not been reviewed by an expert.')}</p>
    <h3>{t('References')}</h3>
    <ul>
      <li>Lomeland F., Ebeltoft E., Thomas W.H., SCA2005-32, <a href="https://www.jgmaas.com/SCA/2005/SCA2005-32.pdf" target="_blank" rel="noreferrer">A new versatile relative permeability correlation</a></li>
      <li>GeoLab, <a href="https://github.com/Rcon55/GeoLab/blob/main/docs/science/relative-permeability.md" target="_blank" rel="noreferrer">{t('formulas and limits of this model')}</a></li>
    </ul>
  </DialogBody><DialogFooter actions={<Button onClick={close}>{t('Close')}</Button>}/></Dialog>;
}
