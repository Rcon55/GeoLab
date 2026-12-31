import {Dialog,DialogBody} from '@blueprintjs/core';
import {useTranslation} from '../i18n';
import {suggestSpectra} from '../../../../src/geolab/log_spectra.ts';
import type {LogSource,SourceSpectrum} from './logSource';
import SpectrumForm from './SpectrumForm';

/** Builds a spectrum for a well that is already open. */
export default function SpectrumDialog({source,add,close}:{source:LogSource;add:(spectrum:SourceSpectrum)=>void;close:()=>void}){
  const t=useTranslation();
  const used=new Set(source.spectra.flatMap(({positions})=>positions));
  const suggested=suggestSpectra(source.logs).find(({positions})=>!positions.some(position=>used.has(position)));
  return <Dialog isOpen onClose={close} title={t('NMR spectrum')+' · '+source.name} style={{width:760}}><DialogBody>
    {suggested&&<p className="note">{t('Columns with consecutive numbers are already chosen. Check that they are a spectrum.')}</p>}
    <SpectrumForm logs={source.logs} suggested={suggested} cancel={close} confirm={spectrum=>add({...spectrum,id:'spectrum:'+crypto.randomUUID()})}/>
  </DialogBody></Dialog>;
}
