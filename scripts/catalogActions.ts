import type {Page} from 'playwright-core';
import {compactMessages} from '../src/i18n/compactMessages';
import type {Language} from '../src/i18n';

/** Use the contextual controls exposed to people; assertions still read actual stored data. */
export async function catalogAction(page:Page,owner:string,action:string,method:'click'|'waitFor'='click',language:Language='es'){
 const direct=page.getByRole('button',{name:action,exact:true}).filter({visible:true});
 if(await direct.count()===1){if(method==='click')await direct.click();else await direct.waitFor();return;}
 const menu=page.getByRole('dialog',{name:owner,exact:true});
 if(!await menu.isVisible())await page.getByRole('button',{name:`${compactMessages(language).actions}: ${owner}`,exact:true}).click();
 const button=menu.getByRole('button',{name:action,exact:true});
 if(method==='click')await button.click();else{await button.waitFor();await page.keyboard.press('Escape');await menu.waitFor({state:'hidden'});}
}
