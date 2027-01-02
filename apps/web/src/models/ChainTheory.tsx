import {Button,Dialog,DialogBody,DialogFooter} from '@blueprintjs/core';
import {useTranslation} from '../i18n';

/** What goes from one model to the next. Formulas stay with the models. */
export default function ChainTheory({close}:{close:()=>void}){
  const t=useTranslation();
  return <Dialog isOpen onClose={close} title={t('How the chain works')} className="model-theory"><DialogBody>
    <h3>{t('Order of calculation')}</h3>
    <dl>
      <dt>{t('1. Shale volume')}</dt><dd><p>{t('Gamma ray between the clean line and the shale line gives the share of shale Vsh at every depth.')}</p></dd>
      <dt>{t('2. Porosity')}</dt><dd><p>{t('Density, density with neutron, or sonic gives total porosity φt. Vsh takes the pores of shale out of it and gives effective porosity φe.')}</p></dd>
      <dt>{t('3. Water saturation')}</dt><dd><p>{t('Archie reads resistivity and φt. Simandoux reads resistivity, φe and Vsh.')}</p></dd>
    </dl>
    <p>{t('The chain adds no formulas. Each model has its own page with its theory, and gives the same numbers as it would alone.')}</p>
    <h3>{t('What is common')}</h3>
    <p>{t('The file, the source of values and the interval are set once for all three models. After a change of any of them every step asks to confirm its numbers again: lines, rock properties and water resistivity depend on the rock of the interval.')}</p>
    <h3>{t('An error goes down the chain')}</h3>
    <p>{t('A shale line that is too low raises Vsh, lowers φe and changes saturation. So check the steps from the first one: the gamma ray histogram, then porosity against core, then the Pickett plot.')}</p>
    <h3>{t('Limits')}</h3>
    <p>{t('One set of numbers acts on the whole interval. Depths where the hole is washed out are not left out. The models are for research and have not been reviewed by an expert.')}</p>
  </DialogBody><DialogFooter actions={<Button onClick={close}>{t('Close')}</Button>}/></Dialog>;
}
