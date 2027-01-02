import {useLanguage} from '../i18n';
import {movesAnything} from '../picking/matching';
import {useSession} from '../workspace/dataSession';

/** By depth models read samples at one depth of the file, while a match moves curves apart only on the tracks. Readings of beds are taken after it. */
export function MatchWarning({logId,beds=false,fit=false,core=false,functions=false}:{/** Functions of a bed use the match, curves do not. */functions?:boolean;logId:string;beds?:boolean;/** Only the fit to core uses the match. */fit?:boolean;/** Core follows the match, curves do not. */core?:boolean}){
  const {t}=useLanguage(),match=useSession().interpretation.matches.find(item=>item.logId===logId);
  return match?.on&&movesAnything(match)?<p className="note" role="note">{t(beds?'This file has a depth match. Readings of beds are taken at matched depths, and core is shifted with it.':functions?'This file has a depth match. Functions of a bed read samples at matched depths. The curves themselves stay at the depths of their file.':core?'This file has a depth match. Core is placed by it. The curves of the model stay at the depths of their file.':fit?'This file has a depth match. The fit to core uses it. The curve itself stays at the depths of its file.':'This file has a depth match. The model does not use it: curves and core are taken at the depths of their files.')}</p>:null;
}
