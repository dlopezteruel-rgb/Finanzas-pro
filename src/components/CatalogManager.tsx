import { sortByLabel } from '../utils/sortByLabel';
import {catalogPresentation} from '../i18n/catalogNames';
import {CatalogNameReview} from './CatalogNameReview';
import {storageOwnedText} from '../i18n/storageMessages';
import { useI18n, I18nText } from "../i18n";
import {catalogDependencyText} from '../i18n/presenters';
import React,{useState} from 'react';
import {CatalogEditingContext,type CatalogEditor as Editor} from './CatalogEditing';
import type {FinanceData} from '../utils/backup';
import type {BudgetGroup,BudgetPartida,MovementType} from '../types/finance';
import {catalogDependencies,catalogArchiveImpact,type CatalogArchiveTarget,type CatalogEdit} from '../utils/budgetCatalog';
import {useAsyncForm} from '../utils/useAsyncForm';
import type {SaveResult} from '../utils/saveResult';
import {SafeDialog} from './SafeDialog';

export function CatalogManager({data,onEdit,children,blocked=false}:{data:FinanceData;onEdit:(edit:CatalogEdit)=>Promise<SaveResult>;children:React.ReactNode;blocked?:boolean}){
  const { t: uiText, language } = useI18n();
  const form=useAsyncForm(),names=catalogPresentation(data,uiText);
  const [nameTouched,setNameTouched]=useState(false),[review,setReview]=useState(false);
  const [editor,setEditor]=useState<Editor|null>(null),[name,setName]=useState(''),[description,setDescription]=useState(''),[keywords,setKeywords]=useState(''),[type,setType]=useState<MovementType>('GASTO'),[groupCode,setGroupCode]=useState(''),[notice,setNotice]=useState(false);
  const [archive,setArchive]=useState<{edit:CatalogEdit;impact:ReturnType<typeof catalogArchiveImpact>}|null>(null);
  const requestArchive=(target:CatalogArchiveTarget,archived:boolean)=>{form.clearError();const impact=catalogArchiveImpact(data,target),edit={...target,archived,scope:impact.scope} as CatalogEdit;if(archived&&impact.dependencies.length)setArchive({edit,impact});else submit(edit);};
  const groups=data.budgetGroups.filter(g=>!g.deleted);
  const familyLabel = (g: BudgetGroup) => `${g.type==='GASTO'?uiText("catalog_manager.gastos"):uiText("catalog_manager.ingresos")} · ${names.family(g)}`;
  const submit=async(edit:CatalogEdit,close=false)=>{let saved=false;await form.submit(()=>onEdit(edit),()=>{saved=true;setNotice(true);if(close)setEditor(null);});return saved;};
  const open=(e:Editor,preset?:BudgetGroup)=>{
    form.clearError();
    setName(e.item?(e.kind==='family'||e.kind==='deleteFamily'?names.family(e.item):names.item(e.item)):'');
    setNameTouched(false);
    setDescription(e.kind==='partida'?e.item?.description??'':'');
    setKeywords(e.kind==='partida'?e.item?.keywords.join(', ')??'':'');
    setType(e.item?.type??preset?.type??('type' in e?e.type:undefined)??'GASTO');
    setGroupCode(preset?.code??'');
    setEditor(e);
  };
  const destinations=editor?.kind==='partida'&&!editor.item
    ? sortByLabel(groups.filter(g=>g.type===type&&!g.archived),names.family,language) : [];
  const destination=groupCode||(destinations.length===1?destinations[0].code:'');
  const close=()=>{if(!form.saving)setEditor(null);};
  const title=editor?.kind==='deleteFamily'?uiText("catalog_manager.deleteFamilyTitle"):editor?.kind==='deletePartida'?uiText("catalog_manager.deleteItemTitle"):editor?.kind==='family'?(editor.item?uiText("catalog_manager.renameFamilyTitle"):uiText("catalog_manager.crear_familia")):(editor?.item?uiText("catalog_manager.editItemTitle"):uiText("catalog_manager.crear_partida"));
  const removal=editor?.kind==='deleteFamily'||editor?.kind==='deletePartida';
  const blockers=editor?.kind==='deleteFamily'?(editor.item.partidas.some(p=>!p.deleted)?[uiText("catalog_manager.familyNotEmpty")]:[]):editor?.kind==='deletePartida'?catalogDependencies(data,editor.item).map(value=>catalogDependencyText(value,uiText)):[];
  return <CatalogEditingContext.Provider value={{open,archive:requestArchive,submit,review:()=>setReview(true),busy:form.saving||blocked,error:form.error,groups}}>
    {notice&&<p role="status" className="catalog-save-notice">{uiText("catalog_manager.saved")}</p>}
    {form.error&&!editor&&!archive&&<p role="alert">{storageOwnedText(form.error,uiText)}</p>}
    {children}
    {archive&&<SafeDialog title={uiText("catalog_manager.confirmar_archivo_con_reglas_activas")} onCancel={()=>{if(!form.saving)setArchive(null);}}>
      <p><I18nText id="catalog_manager.vas_a_archivar_estas_reglas_activas_dependen_de_sus" values={{ name: (archive.edit.kind==='archiveFamily'?names.familyRef(archive.edit.code,archive.impact.name??''):archive.edit.kind==='archivePartida'?names.itemRef(archive.edit.parent.type,archive.edit.parent.code,archive.impact.name):archive.impact.name) }} /></p>
      <ul>{archive.impact.dependencies.map(r=><li key={`${r.kind}:${r.id}`}>{uiText(r.kind==='Movimiento periódico'?"catalog_manager.recurringDependency":"catalog_manager.planningDependency")}: <strong>{r.name}</strong> · {(()=>{const rule=r.kind==='Movimiento periódico'?data.intelligentFinance?.recurringRules.find(rule=>rule.id===r.id):data.planningAutomation?.rules.find(rule=>rule.id===r.id);return rule&&('type' in rule||rule.target!=='SAVINGS')?names.itemRef('type' in rule?rule.type:rule.target as MovementType,rule.code??'',r.partida):r.partida;})()}</li>)}</ul>
      <p>{uiText("catalog_manager.las_reglas_se_conservaran_activas_sin_borrarlas_desactivarlas_ni")}</p>
      {form.error&&<p role="alert">{storageOwnedText(form.error,uiText)}</p>}
      <div className="catalog-actions"><button type="button" disabled={form.saving} onClick={()=>setArchive(null)}>{uiText("catalog_manager.cancelar")}</button><button type="button" disabled={form.saving} onClick={()=>{void form.submit(()=>onEdit(archive.edit),()=>{setNotice(true);setArchive(null);});}}>{form.saving?uiText("catalog_manager.guardando"):uiText("catalog_manager.confirmar_archivo")}</button></div>
    </SafeDialog>}
    {review&&<CatalogNameReview data={data} onEdit={onEdit} onClose={()=>setReview(false)}/>}
    {editor&&<SafeDialog key={editor.kind} title={title} onCancel={close}><form className="catalog-editor" aria-busy={form.saving} onSubmit={async e=>{
      e.preventDefault();
      if(editor.kind==='deleteFamily')submit({kind:'deleteFamily',code:editor.item.code},true);
      else if(editor.kind==='deletePartida')submit({kind:'deletePartida',parent:editor.item},true);
      else if(editor.kind==='family'&&editor.item&&!nameTouched){close();}
      else if(editor.kind==='family'){
        const saved=await submit(editor.item?{kind:'renameFamily',code:editor.item.code,name}:{kind:'createFamily',id:crypto.randomUUID(),type,name},!editor.addItemAfterSave);
        if(saved&&editor.addItemAfterSave)open({kind:'partida',type});
      }
      else {const fields={name:editor.item&&!nameTouched?editor.item.name:name,description,keywords:keywords.split(',').map(k=>k.trim()).filter(Boolean)};submit(editor.item?{kind:'updatePartida',parent:editor.item,...fields,personalizeName:nameTouched}:{kind:'createPartida',id:crypto.randomUUID(),groupCode:destination,...fields},true);}
    }}><fieldset disabled={form.saving}>
      {form.error&&<p role="alert">{storageOwnedText(form.error,uiText)}</p>}
      {removal?<><p><I18nText id="catalog_manager.eliminar_requiere_que_no_existan_dependencias_la_identidad_retirada" values={{ content: (editor.item?(editor.kind==='deleteFamily'?names.family(editor.item as BudgetGroup):names.item(editor.item as BudgetPartida)):'') }} /></p>{blockers.length>0&&<div role="alert">{uiText("catalog_manager.blockedRemoval",{dependencies:blockers.join(', ')})}</div>}</>:<>

        {editor.kind==='family'&&editor.addItemAfterSave&&<p>{uiText("catalog_manager.createGroupFirst")}</p>}
        <label>{uiText("catalog_manager.nombre")}<input data-autofocus autoFocus onFocus={e=>e.currentTarget.select()} aria-label={uiText("catalog_manager.nombre_del_catalogo")} required maxLength={100} value={name} onChange={e=>{setName(e.target.value);setNameTouched(true);}}/></label>
        {editor.kind==='family'&&!editor.item&&<label>{uiText("catalog_manager.tipo_principal")}<select aria-label={uiText("catalog_manager.tipo_principal")} disabled={editor.addItemAfterSave} value={type} onChange={e=>setType(e.target.value as MovementType)}><option value="GASTO">{uiText("catalog_manager.gastos")}</option><option value="INGRESO">{uiText("catalog_manager.ingresos")}</option></select></label>}
        {editor.kind==='partida'&&<>{!editor.item&&<label>{uiText("catalog_manager.familia_de_la_partida")}
          <select aria-label={uiText("catalog_manager.familia_de_la_partida")} required value={destination} onChange={e=>setGroupCode(e.target.value)}>
            {!destination&&<option value="" disabled>{uiText("catalog_manager.chooseGroup")}</option>}
            {destinations.map(g=><option key={g.code} value={g.code}>{familyLabel(g)}</option>)}
          </select>
        </label>}
          <label>{uiText("catalog_manager.descripcion")}<textarea aria-label={uiText("catalog_manager.descripcion_de_partida")} maxLength={2000} value={description} onChange={e=>setDescription(e.target.value)}/></label>
          <label>{uiText("catalog_manager.palabras_clave_separadas_por_comas")}<input aria-label={uiText("catalog_manager.palabras_clave_de_partida")} value={keywords} onChange={e=>setKeywords(e.target.value)}/></label></>}
      </>}
      <div className="catalog-actions"><button type="button" onClick={close}>{uiText("catalog_manager.cancelar")}</button><button type="submit" disabled={blockers.length>0}>{form.saving?uiText("catalog_manager.guardando"):removal?uiText("catalog_manager.confirmar_eliminacion"):uiText("catalog_manager.guardar_catalogo")}</button></div>
    </fieldset></form></SafeDialog>}
  </CatalogEditingContext.Provider>;
}
