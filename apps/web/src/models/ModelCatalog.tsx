import {Button} from '@blueprintjs/core';
import {fillMessage,useTranslation} from '../i18n';
import {modelCatalog} from './catalog';
import type {CatalogModel} from './catalog';
import './models.css';

export default function ModelCatalog({choose}:{choose:(model:CatalogModel)=>void}){
  const t=useTranslation();
  return <section className="panel model-catalog" aria-labelledby="model-catalog-heading"><h2 id="model-catalog-heading">{t('Model catalog')}</h2>
    <p className="note">{t('A group names the measurements that a model uses. A created model appears in the “Models” section of the panel.')}</p>
    {modelCatalog.map(({name,models})=><section key={name} aria-label={t(name)}><h3>{t(name)}</h3><ul>{models.map(model=>{
      const made=model.action.type==='create';
      return <li key={model.key}><strong>{t(model.name)}</strong><div>{t(model.what)}<p className="note">{t('Needs')}: {t(model.needs)}</p></div>
        <Button intent={made?'primary':undefined} aria-label={fillMessage(t(made?'Create: {name}':'Open: {name}'),{name:t(model.name)})} onClick={()=>choose(model)}>{t(made?'Create':'Open')}</Button></li>;
    })}</ul></section>)}</section>;
}
