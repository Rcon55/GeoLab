import {useLanguage} from '../i18n';
import {movesAnything} from '../picking/matching';
import {useSession} from '../workspace/dataSession';

/** Models read samples at one depth of the file. A match moves curves apart from each other only on the tracks. */
export function MatchWarning({logId}:{logId:string}){
  const {t}=useLanguage(),match=useSession().interpretation.matches.find(item=>item.logId===logId);
  return match?.on&&movesAnything(match)?<p className="note" role="note">{t('This file has a depth match. The model does not use it: curves and core are taken at the depths of their files.')}</p>:null;
}
