import {fillMessage,useTranslation} from '../i18n';

/** Fields that the chart used and the data no longer has. No other field takes their place. */
export default function MissingFields({names}:{names:readonly string[]}){
  const t=useTranslation();
  return names.length?<p role="alert" data-testid="missing-fields">{fillMessage(t('Fields that are no longer in the data: {names}'),{names:names.join(', ')})}</p>:null;
}
