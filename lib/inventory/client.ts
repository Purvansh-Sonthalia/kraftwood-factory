import { getSupabaseClient } from "@/lib/supabase/client";

export type OrgAccess = { id:string; name:string; operator:boolean; managing:boolean; read_only?:boolean };
export type Master = { id:string; kind:string; name:string; code:string|null; active:boolean; version:number; parent_id:string|null; properties:Record<string,unknown> };
export type Voucher = { id:string; kind:string; number:string|null; state:string; version:number; document_date?:string|null; posting_day?:string|null; sort_time?:string; reference?:string; supplier_id?:string; reason?:string; notes?:string; series?:string; details?:Record<string,unknown>; lines?:Record<string,unknown>[]; movements?:Record<string,unknown>[]; reversed?:boolean };
export type Target = { id:string; name:string; code:string; site_id:string; site_name:string; quantity:number|null; kind:string };
export const movementNames: Record<string,string> = {
 opening:"Opening stock", receipt:"Receive stock", issue:"Issue to production", transfer:"Stock transfer",
 job_return:"Job return", supplier_return:"Supplier return", waste:"Waste or loss", count:"Physical count", reversal:"Reversal",
};
export const entryMovements = Object.entries(movementNames).filter(([key])=>key!=="opening"&&key!=="reversal");
export const entryMovement = (kind?:string) => entryMovements.find(([key])=>key===kind)?.[0]??"receipt";
export async function inv<T>(name:string,args:Record<string,unknown>={}):Promise<T>{
  const {data,error}=await getSupabaseClient().rpc("inventory_"+name,args);
  if(error) throw new Error(error.message);
  return data as T;
}
export async function platformIsAdmin():Promise<boolean>{
  const {data,error}=await getSupabaseClient().rpc("platform_is_admin");
  if(error) throw new Error(error.message);
  return data===true;
}
export async function removeInventoryFiles(org:string):Promise<number>{
  const bucket=getSupabaseClient().storage.from("inventory-private");
  const paths:string[]=[];
  let offset=0;
  while(true){
    const {data,error}=await bucket.list(org,{limit:1000,offset});
    if(error)throw new Error(error.message);
    const entries=data??[];
    paths.push(...entries.filter(entry=>!!entry.id).map(entry=>org+"/"+entry.name));
    if(entries.length<1000)break;
    offset+=entries.length;
  }
  for(let index=0;index<paths.length;index+=100){
    const {error}=await bucket.remove(paths.slice(index,index+100));
    if(error)throw new Error(error.message);
  }
  return paths.length;
}
export async function inventoryRequest(path:string,body:unknown) {
  const {data}=await getSupabaseClient().auth.getSession();
  if(!data.session) throw new Error("Sign in again to continue.");
  const response=await fetch(path,{method:"POST",headers:{Authorization:"Bearer "+data.session.access_token,"Content-Type":"application/json"},body:JSON.stringify(body)});
  if(!response.ok) throw new Error(await response.text());
  return response;
}
export const errorMessage = (e:unknown) => e instanceof Error ? e.message : "Unable to complete the request.";
