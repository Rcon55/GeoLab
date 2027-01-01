import {createContext,useContext,useEffect,useMemo,useState} from 'react';
import type {ReactNode} from 'react';
import russian,{russianCountLabels} from './ru';

export type Language = 'en' | 'ru';
type Translate = (message: string) => string;
const storageKey = 'geolab.language';
const english: Translate = message => message;
const Locale = createContext({language:'en' as Language,setLanguage:(_language:Language)=>{},t:english});

function preferredLanguage(): Language {
  try {
    const saved = localStorage.getItem(storageKey);
    if(saved==='ru'||saved==='en')return saved;
  } catch {
    // In a restricted browser the preference lasts for the current session.
  }
  return (navigator.languages?.[0]??navigator.language).split('-')[0].toLowerCase()==='ru'?'ru':'en';
}

export function LanguageProvider({children}:{children:ReactNode}) {
  const [language,setLanguage]=useState(preferredLanguage);
  useEffect(()=>{
    document.documentElement.lang=language;
    try{localStorage.setItem(storageKey,language);}catch{/* The current session still uses the selected language. */}
  },[language]);
  const value=useMemo(()=>{
    const t:Translate=language==='en'?english:message=>{
      const key=message.trim();
      if(!Object.hasOwn(russian,key))return message;
      return message.replace(key,russian[key]);
    };
    return {language,setLanguage,t};
  },[language]);
  return <Locale.Provider value={value}>{children}</Locale.Provider>;
}

export {fillMessage} from './messages';

export const useLanguage=()=>useContext(Locale);
export const useTranslation=()=>useContext(Locale).t;

const englishCounts={selectedCells:['selected cell','selected cells'],relatedRows:['related row','related rows'],linkedCurves:['linked curve','linked curves'],visibleLinkedSteps:['visible linked step','visible linked steps'],rows:['row','rows'],beds:['bed','beds'],columns:['column','columns'],results:['result','results'],records:['record','records'],repeatedSamples:['sample with repeated values is left out.','samples with repeated values are left out.'],invalidExperimentalRows:['row has invalid experimental identity.','rows have invalid experimental identity.']} as const;
const russianPlural=new Intl.PluralRules('ru');
export function countLabel(language:Language,key:keyof typeof englishCounts,count:number){
  if(language==='ru'){
    const forms=russianCountLabels[key];
    const category=russianPlural.select(count) as keyof typeof forms;
    if(forms?.[category])return forms[category];
  }
  return englishCounts[key][count===1?0:1];
}
