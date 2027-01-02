import {Button,Dialog,DialogBody,DialogFooter} from '@blueprintjs/core';
import {useTranslation} from '../i18n';

const functions:readonly [string,string][]=[
  ['sqrt(x)','square root'],['ln(x), lg(x)','natural and decimal logarithm'],['exp(x)','e to the power x'],['abs(x)','number without its sign'],
  ['min(a, b, …), max(a, b, …)','the smallest and the largest of 2–20 values'],['limit(x, low, high)','keeps x between two numbers'],['if(condition, a, b)','a when the condition is true, otherwise b'],
];
const bedFunctions:readonly [string,string][]=[['mean(x)','mean'],['median(x)','median'],['geomean(x)','geometric mean, for values above zero'],['low(x), high(x)','the smallest and the largest value']];
/** The language of formulas in short. */
export default function CalculatorHelp({close}:{close:()=>void}){
  const t=useTranslation();
  return <Dialog isOpen onClose={close} title={t('How to write a formula')} className="model-theory"><DialogBody className="formula-language">
    <h3>{t('Lines of a formula')}</h3>
    <p>{t('Every line makes one curve: a name, an equals sign and an expression. A line can use the lines above it. Text after # is a comment.')}</p>
    <pre><code>{'# '+t('Density porosity')+'\nphi = (2.65 - RHOB) / (2.65 - 1.00)\nnet = if(phi >= 0.15 and GR < 120, 1, 0)'}</code></pre>
    <p>{t('Names hold Latin or Russian letters, digits and _. Large and small letters differ. A name that no line calculates is an input: choose its curve under the formula. The word depth is the depth in metres.')}</p>
    <p>{t('The decimal mark is a point. A comma separates values of a function.')}</p>
    <h3>{t('Operations')}</h3>
    <p>{t('From the first to the last: ^, a minus before a number, * and /, + and −, comparisons < <= > >= ==, and, or. So −2^2 is −4, and 2^3^2 is 2^9. A true comparison is 1, a false one is 0.')}</p>
    <table><tbody>{functions.map(([name,text])=><tr key={name}><th scope="row"><code>{name}</code></th><td>{t(text)}</td></tr>)}</tbody></table>
    <h3>{t('Functions of a bed')}</h3>
    <p>{t('They read all samples of a bed and give one value to every depth of it. Choose the division into beds above the formula. Samples near the boundaries are left out as in the readings of this division. Outside the beds there is no value.')}</p>
    <pre><code>{'phi_bed = mean(phi)\nclean = GR < median(GR)'}</code></pre>
    <table><tbody>{bedFunctions.map(([name,text])=><tr key={name}><th scope="row"><code>{name}</code></th><td>{t(text)}</td></tr>)}</tbody></table>
    <p>{t('Another way is to calculate by readings of beds: then a formula gets one value for a bed, also one set by hand. The two ways give different numbers, because a mean of a formula is not the formula of a mean.')}</p>
    <h3>{t('Depths without a value')}</h3>
    <p>{t('A missing reading gives no result at this depth. Division by zero, a root of a negative number and a logarithm of a number that is not positive give no result either, and never zero. Results are not cut to a range unless the formula does it with limit.')}</p>
    <h3>{t('Units')}</h3>
    <p>{t('For every input choose the unit that the formula is written for. Studio converts the curve into it. The dimension of the result is not checked: state the quantity and the unit of every result yourself.')}</p>
    <h3>{t('References')}</h3>
    <ul><li>GeoLab, <a href="https://github.com/Rcon55/GeoLab/blob/main/docs/science/curve-formulas.md" target="_blank" rel="noreferrer">{t('full description of the language')}</a></li></ul>
  </DialogBody><DialogFooter actions={<Button onClick={close}>{t('Close')}</Button>}/></Dialog>;
}
