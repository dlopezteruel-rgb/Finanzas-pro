import { sortByLabel } from '../utils/sortByLabel';
import {storageOwnedText} from '../i18n/storageMessages';
import {personalMessages} from '../i18n/personalMessages';
import {SafeDialog} from './SafeDialog';
import React,{createContext,useContext,useState} from 'react';
import {Pencil,Copy,ArrowRightLeft} from 'lucide-react';
import type {BudgetGroup,BudgetPartida,MovementType} from '../types/finance';
import type {CatalogArchiveTarget,CatalogEdit} from '../utils/budgetCatalog';
import {useI18n} from '../i18n';
import {useCatalogNames} from '../i18n/catalogNames';
import {compactMessages} from '../i18n/compactMessages';
import {ActionMenu} from './ActionMenu';

export type CatalogEditor=
 | {kind:'family';item?:BudgetGroup;type?:MovementType;addItemAfterSave?:boolean}
 | {kind:'partida';item?:BudgetPartida;type?:MovementType}
 | {kind:'deleteFamily';item:BudgetGroup}
 | {kind:'deletePartida';item:BudgetPartida};
export const CatalogEditingContext=createContext<{
 open:(editor:CatalogEditor,group?:BudgetGroup)=>void;
 archive:(target:CatalogArchiveTarget,value:boolean)=>void;
 submit:(edit:CatalogEdit)=>Promise<boolean>;
 review:()=>void;
 busy:boolean;
 error?:string;
 groups:BudgetGroup[];
}|null>(null);

export function CatalogToolbar({type,children}:{type:MovementType;children?:React.ReactNode}){
 const editing=useContext(CatalogEditingContext),{language,t}=useI18n(),m=compactMessages(language);
 if(!editing)return null;
 const createItem=()=>editing.open(editing.groups.some(g=>g.type===type&&!g.archived)
   ? {kind:'partida',type}
   : {kind:'family',type,addItemAfterSave:true});
 return <div className="catalog-toolbar">
   <button type="button" className="button-secondary" disabled={editing.busy} onClick={()=>editing.open({kind:'family',type})}>{m.addGroup}</button>
   <button type="button" className="button-secondary" disabled={editing.busy} onClick={createItem}>{m.addItem}</button>
   <ActionMenu label={m.budget} disabled={editing.busy}>{children}<button type="button" onClick={editing.review}>{t('catalog.names.review')}</button></ActionMenu>
 </div>;
}
export function AddCatalogItem({group}:{group:BudgetGroup}){
 const editing=useContext(CatalogEditingContext),{language}=useI18n(),m=compactMessages(language),names=useCatalogNames();
 return editing?<button type="button" className="catalog-add-item" aria-label={`${m.addItem}: ${names.family(group)}`} disabled={editing.busy||group.archived} onClick={()=>editing.open({kind:'partida'},group)}>{m.addItem}</button>:null;
}
export function CatalogFamilyActions({group,allowReorder=true}:{group:BudgetGroup;allowReorder?:boolean}){
 const editing=useContext(CatalogEditingContext),{t}=useI18n(),names=useCatalogNames();
 if(!editing)return null;
 const name=names.family(group),siblings=editing.groups.filter(g=>g.type===group.type),index=siblings.findIndex(g=>g.code===group.code);
 return <div className="catalog-inline-actions"><button type="button" className="compact-icon" aria-label={t('catalog_manager.renombrar_familia',{name})} disabled={editing.busy} onClick={()=>editing.open({kind:'family',item:group})}><Pencil size={15}/></button>
 <ActionMenu label={name} disabled={editing.busy}>
 <button type="button" onClick={()=>editing.open({kind:'partida'},group)} disabled={group.archived}>{t('catalog_manager.crear_partida')}</button>
 <button type="button" onClick={()=>editing.archive({kind:'archiveFamily',code:group.code},!group.archived)}>{t(group.archived?'catalog_manager.reactivateFamily':'catalog_manager.archiveFamily',{name})}</button>
 {allowReorder&&<button type="button" disabled={index===0} onClick={()=>editing.submit({kind:'reorderFamily',code:group.code,direction:-1})}>{t('catalog_manager.subir_familia',{name})}</button>}
 {allowReorder&&<button type="button" disabled={index===siblings.length-1} onClick={()=>editing.submit({kind:'reorderFamily',code:group.code,direction:1})}>{t('catalog_manager.bajar_familia',{name})}</button>}
 <button type="button" onClick={()=>editing.open({kind:'deleteFamily',item:group})}>{t('catalog_manager.eliminar_familia',{name})}</button>
 </ActionMenu></div>;
}
export function CatalogItemActions({item,children}:{item:BudgetPartida;children?:React.ReactNode}){
 const editing=useContext(CatalogEditingContext),{t,language}=useI18n(),names=useCatalogNames(),m=personalMessages(language);
 const [moving,setMoving]=useState(false),[destination,setDestination]=useState<string|null>(null);
 if(!editing)return null;
 const name=names.item(item);
 // System items can carry a subgroup code. Keep the actual family selected after sorting.
 const families=moving?editing.groups.filter(g=>g.type===item.type&&!g.archived&&!g.deleted):[];
 const sourceCode=families.find(g=>g.partidas.some(p=>p.code===item.code))?.code??'';
 const target=destination??sourceCode;
 return <div className="catalog-inline-actions catalog-item-tools"><button type="button" className="compact-icon" title={m.rename} aria-label={t('catalog_manager.editar_partida',{name})} disabled={editing.busy} onClick={()=>editing.open({kind:'partida',item})}><Pencil size={15}/></button>
 <button type="button" className="compact-icon catalog-quick-duplicate" title={m.duplicate} aria-label={t('budgets.duplicar_partida',{name})} disabled={editing.busy||item.archived} onClick={()=>void editing.submit({kind:'duplicatePartida',parent:item})}><Copy size={15}/></button>
 <ActionMenu label={name} disabled={editing.busy}>{children}
 <button type="button" onClick={()=>{setDestination(null);setMoving(true);}}><ArrowRightLeft size={15}/>{t('budgets.mover_de_paquete',{name})}</button>
 <button type="button" onClick={()=>editing.archive({kind:'archivePartida',parent:item},!item.archived)}>{t(item.archived?'catalog_manager.reactivateItem':'catalog_manager.archiveItem',{name})}</button>
 <button type="button" onClick={()=>editing.open({kind:'deletePartida',item})}>{t('catalog_manager.eliminar_partida',{name})}</button>
 </ActionMenu>
 {moving&&<SafeDialog title={t('budgets.mover_partida')} onCancel={()=>{if(!editing.busy)setMoving(false);}}><form className="catalog-editor catalog-quick-move" onSubmit={async e=>{e.preventDefault();if(await editing.submit({kind:'movePartida',parent:item,groupCode:target}))setMoving(false);}}><fieldset disabled={editing.busy}><>{editing.error&&<p role="alert">{storageOwnedText(editing.error,t)}</p>}</><label>{name}<select data-autofocus autoFocus aria-label={t('budgets.paquete_de_destino')} value={target} disabled={editing.busy} required onChange={e=>setDestination(e.target.value)}>{!sourceCode&&<option value="" disabled>{t('budgets.paquete_de_destino')}</option>}{sortByLabel(families, names.family, language).map(g=><option key={g.code} value={g.code}>{names.family(g)}</option>)}</select></label><div className="catalog-actions"><button type="button" disabled={editing.busy} onClick={()=>setMoving(false)}>{t('catalog_manager.cancelar')}</button><button type="submit" disabled={editing.busy||!target||target===sourceCode}>{m.move}</button></div></fieldset></form></SafeDialog>}
 </div>;
}
