export interface RegistryQueryResult {rows:any[];rowCount:number|null}
export interface RegistryConnection {
 query(sql:string,values?:any[]):Promise<RegistryQueryResult>;
 release(broken?:boolean):void;
}
export interface RegistryPool {connect():Promise<RegistryConnection>;end():Promise<void>}
export interface Queryable {query(sql:string,values?:any[]):Promise<RegistryQueryResult>}
