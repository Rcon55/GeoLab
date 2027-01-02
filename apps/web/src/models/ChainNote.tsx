import {Button} from '@blueprintjs/core';
import {useTranslation} from '../i18n';
import {useSession} from '../workspace/dataSession';
import {chartName} from '../workspace/screens';
import type {ChartObject} from '../workspace/screens';

/** Says on the page of a model where its file and interval are set. */
export default function ChainNote({chain,screen,id}:{chain:ChartObject|undefined;screen:string;/** The model. */id:string}){
  const t=useTranslation(),session=useSession();
  return chain?<p className="model-check"><span>{t('The file, the source of values and the interval belong to the chain')}: {chartName(chain,t)}.</span>
    <Button small onClick={()=>session.openTab(screen,chain.id,id)}>{t('Change in the chain')}</Button></p>:null;
}
