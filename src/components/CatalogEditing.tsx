import React,{createContext,useContext} from 'react';
import {Pencil,Plus} from 'lucide-react';
import type {BudgetGroup,BudgetPartida} from '../types/finance';
import type {CatalogArchiveTarget,CatalogEdit} from '../utils/budgetCatalog';
import {useI18n} from '../i18n';
import {useCatalogNames} from '../i18n/catalogNames';
import {compactMessages} from '../i18n/compactMessages';
import {ActionMenu} from './ActionMenu';

export type CatalogEditor={kind:'family';item?:BudgetGroup}|{kind:'partida';item?:BudgetPartida}|{kind:'deleteFamily';item:BudgetGroup}|{kind:'deletePartida';item:BudgetPartida};
export const CatalogEditingContext=createContext<{
 open:(editor:CatalogEditor,group?:BudgetGroup)=>void;
 archive:(target:CatalogArchiveTarget,value:boolean)=>void;
 submit:(edit:CatalogEdit)=>void;
 review:()=>void;
 busy:boolean;
 groups:BudgetGroup[];
}|null>(null);

export function CatalogToolbar({children}:{children?:React.ReactNode}){
 const editing=useContext(CatalogEditingContext),{language,t}=useI18n(),m=compactMessages(language);
 if(!editing)return null;
 return <div className="catalog-toolbar"><button type="button" className="button-secondary" disabled={editing.busy} onClick={()=>editing.open({kind:'family'})}>{m.addGroup}</button>
 <ActionMenu label={m.budget} disabled={editing.busy}>{children}<button type="button" onClick={editing.review}>{t('catalog.names.review')}</button></ActionMenu></div>;
}
export function AddCatalogItem({group}:{group:BudgetGroup}){
 const editing=useContext(CatalogEditingContext),{language}=useI18n(),m=compactMessages(language),names=useCatalogNames();
 return editing?<button type="button" className="catalog-add-item" aria-label={`${m.addItem}: ${names.family(group)}`} disabled={editing.busy||group.archived} onClick={()=>editing.open({kind:'partida'},group)}>{m.addItem}</button>:null;
}
export function CatalogFamilyActions({group}:{group:BudgetGroup}){
 const editing=useContext(CatalogEditingContext),{t}=useI18n(),names=useCatalogNames();
 if(!editing)return null;
 const name=names.family(group),siblings=editing.groups.filter(g=>g.type===group.type),index=siblings.findIndex(g=>g.code===group.code);
 return <div className="catalog-inline-actions"><button type="button" className="compact-icon" aria-label={t('catalog_manager.renombrar_familia',{name})} disabled={editing.busy} onClick={()=>editing.open({kind:'family',item:group})}><Pencil size={15}/></button>
 <ActionMenu label={name} disabled={editing.busy}>
 <button type="button" onClick={()=>editing.open({kind:'partida'},group)} disabled={group.archived}>{t('catalog_manager.crear_partida')}</button>
 <button type="button" onClick={()=>editing.archive({kind:'archiveFamily',code:group.code},!group.archived)}>{t(group.archived?'catalog_manager.reactivateFamily':'catalog_manager.archiveFamily',{name})}</button>
 <button type="button" disabled={index===0} onClick={()=>editing.submit({kind:'reorderFamily',code:group.code,direction:-1})}>{t('catalog_manager.subir_familia',{name})}</button>
 <button type="button" disabled={index===siblings.length-1} onClick={()=>editing.submit({kind:'reorderFamily',code:group.code,direction:1})}>{t('catalog_manager.bajar_familia',{name})}</button>
 <button type="button" onClick={()=>editing.open({kind:'deleteFamily',item:group})}>{t('catalog_manager.eliminar_familia',{name})}</button>
 </ActionMenu></div>;
}
export function CatalogItemActions({item,children}:{item:BudgetPartida;children?:React.ReactNode}){
 const editing=useContext(CatalogEditingContext),{t}=useI18n(),names=useCatalogNames();
 if(!editing)return null;
 const name=names.item(item);
 return <div className="catalog-inline-actions"><button type="button" className="compact-icon" aria-label={t('catalog_manager.editar_partida',{name})} disabled={editing.busy} onClick={()=>editing.open({kind:'partida',item})}><Pencil size={15}/></button>
 <ActionMenu label={name} disabled={editing.busy}>{children}
 <button type="button" onClick={()=>editing.archive({kind:'archivePartida',parent:item},!item.archived)}>{t(item.archived?'catalog_manager.reactivateItem':'catalog_manager.archiveItem',{name})}</button>
 <button type="button" onClick={()=>editing.open({kind:'deletePartida',item})}>{t('catalog_manager.eliminar_partida',{name})}</button>
 </ActionMenu></div>;
}
