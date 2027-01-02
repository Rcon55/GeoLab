import {fillMessage,useLanguage} from '../i18n';
import type {LineOption} from './useModels';

/** Curves by own formulas in the list of inputs of a model. */
export function LineOptions({lines}:{lines:readonly LineOption[]}){
  const {t}=useLanguage();
  return <>{lines.map(({setting,label,circle})=><option key={setting} value={setting} disabled={circle!==undefined}>{t('Calculation')}: {label}{circle!==undefined?' · '+fillMessage(t('closes a circle: {names}'),{names:circle}):''}</option>)}</>;
}
