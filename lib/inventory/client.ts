import { getSupabaseClient } from "@/lib/supabase/client";

export type OrgAccess = { id:string; name:string; operator:boolean; managing:boolean };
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
export async function inventoryRequest(path:string,body:unknown) {
  const {data}=await getSupabaseClient().auth.getSession();
  if(!data.session) throw new Error("Sign in again to continue.");
  const response=await fetch(path,{method:"POST",headers:{Authorization:"Bearer "+data.session.access_token,"Content-Type":"application/json"},body:JSON.stringify(body)});
  if(!response.ok) throw new Error(await response.text());
  return response;
}
export const errorMessage = (e:unknown) => e instanceof Error ? e.message : "Unable to complete the request.";
