import {useLanguage} from '../i18n';
import {movesAnything} from '../picking/matching';
import {useSession} from '../workspace/dataSession';

/** By depth models read samples at one depth of the file, while a match moves curves apart only on the tracks. Readings of beds are taken after it. */
export function MatchWarning({logId,beds=false}:{logId:string;beds?:boolean}){
  const {t}=useLanguage(),match=useSession().interpretation.matches.find(item=>item.logId===logId);
  return match?.on&&movesAnything(match)?<p className="note" role="note">{t(beds?'This file has a depth match. Readings of beds are taken at matched depths, and core is shifted with it.':'This file has a depth match. The model does not use it: curves and core are taken at the depths of their files.')}</p>:null;
}
