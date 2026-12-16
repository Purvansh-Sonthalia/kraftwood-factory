"use client";

import { createContext, useCallback, useContext, useEffect, useState, type ReactNode } from "react";
import { useAuth } from "@/components/auth/auth-provider";
import { SelectField } from "@/components/ui/form-fields";
import { errorMessage, inv, type Master } from "@/lib/inventory/client";

export const href = (org:string,path="",params:Record<string,string>={}) =>
  "/inventory" + (path ? "/" + path : "") + "?" + new URLSearchParams({org,...params});
export const today = () => new Intl.DateTimeFormat("en-CA",{ timeZone:"Asia/Kolkata",year:"numeric",month:"2-digit",day:"2-digit" }).format(new Date());

export function confirmInventoryLeave(scope: ParentNode = document) {
  const draft = scope.querySelector<HTMLElement>("[data-inventory-dirty=true]");
  return !draft || window.confirm(draft.dataset.inventoryWarning ?? "Leave without saving your voucher changes?");
}

export function useInventoryLeaveWarning(dirty: boolean) {
  useEffect(()=>{
    if(!dirty)return;
    function beforeUnload(event: BeforeUnloadEvent) {
      event.preventDefault();
      event.returnValue="";
    }
    function navigate(event: MouseEvent) {
      if(event.defaultPrevented||!(event.target instanceof Element))return;
      const anchor=event.target.closest("a");
      if(!anchor||anchor.target==="_blank"||event.ctrlKey||event.metaKey||event.shiftKey||event.altKey)return;
      if(!confirmInventoryLeave()){event.preventDefault();event.stopPropagation();}
    }
    window.addEventListener("beforeunload",beforeUnload);
    document.addEventListener("click",navigate,true);
    return ()=>{
      window.removeEventListener("beforeunload",beforeUnload);
      document.removeEventListener("click",navigate,true);
    };
  },[dirty]);
}

const pendingReads=new Map<string,Promise<unknown>>();
function read<T>(key:string,name:string,signature:string) {
  const pending=pendingReads.get(key);
  if(pending)return pending as Promise<T>;
  const request=inv<T>(name,JSON.parse(signature)).finally(()=>pendingReads.delete(key));
  pendingReads.set(key,request);
  return request;
}

export function useRead<T>(name:string,args:Record<string,unknown>,enabled=true) {
  const {user}=useAuth();
  const signature=JSON.stringify(args);
  const [revision,revise]=useState(0);
  const key=JSON.stringify([user?.id,name,signature]);
  const [result,setResult]=useState<{key:string;data?:T;error?:string}>();
  const refresh=useCallback(()=>revise(i=>i+1),[revise]);
  useEffect(()=>{
    if(!enabled||!user)return;
    let current=true;
    const timer=setTimeout(()=>{
      void read<T>(key+":"+revision,name,signature).then(data=>{
        if(current)setResult({key,data});
      }).catch(e=>{
        if(current)setResult({key,error:errorMessage(e)});
      });
    },args.search?150:0);
    return ()=>{current=false;clearTimeout(timer);};
  },[enabled,name,key,signature,revision,user,args.search]);
  return {...(enabled&&result?.key===key ? result : undefined),refresh};
}
export function ErrorText({children}:{children?:ReactNode}) {
  return children ? <p role="alert" className="inv-error">{children}</p> : null;
}
export function Field({label,children}:{label:string;children:ReactNode}) {
  return <label className="inv-field"><span>{label}</span>{children}</label>;
}
export const InventoryOrganization = createContext("");

export function WorksheetHeading({title,detail,children}:{title:string;detail?:string;children?:ReactNode}) {
  const organization=useContext(InventoryOrganization);
  return <header className="inv-page-title">
    <div className="inv-title-band"><h1>{title}</h1>{children&&<div className="inv-title-actions">{children}</div>}</div>
    <div className="inv-company-band"><strong>{organization}</strong>{detail&&<span>{detail}</span>}</div>
  </header>;
}
export function MasterPicker({org,kind,label,value,change,required=false,exclude,inline,accept}:{org:string;kind:string;label:string;value:string;
  change:(value:string)=>void;required?:boolean;exclude?:string;inline?:()=>void;accept?:(row:Master)=>boolean}) {
  const [search,setSearch]=useState("");
  const [lastChoice,setLastChoice]=useState<Master>();
  const page=useRead<Master[]>("masters_page",{org,category:kind,search},!!org);
  const retained=lastChoice?.id===value?lastChoice:undefined;
  const exact=useRead<Master>("get_master",{org,target:value},!!org&&!!value&&!retained&&!(page.data??[]).some(row=>row.id===value));
  const found=page.data??[];
  const selected=retained??exact.data;
  const rows=(selected&&selected.id===value&&!found.some(row=>row.id===value)?[selected,...found]:found)
    .filter(row=>row.active&&row.id!==exclude&&(!accept||accept(row)) || row.id===value);
  return <div className={inline?"inv-picker inv-picker-inline":"inv-picker"}>
    <SelectField label={label} value={value} onChange={e=>{
      setLastChoice(rows.find(row=>row.id===e.target.value));
      change(e.target.value);
    }} onQueryChange={setSearch} required={required}>
      <option value="">Choose {label.toLowerCase()}</option>
      {rows.map(row=><option key={row.id} value={row.id}>{row.name}{row.code ? " · "+row.code:""}{row.kind==="variant" ? [row.properties.length,row.properties.width,row.properties.thickness].filter(Boolean).join(" × ") ? " · "+[row.properties.length,row.properties.width,row.properties.thickness].filter(Boolean).join(" × ")+" "+String(row.properties.dimension_unit??"mm"):"":""}</option>)}
    </SelectField>
    {inline&&<button className="inv-picker-action" type="button" onClick={inline}>Create / alter</button>}
    <ErrorText>{page.error}</ErrorText>
  </div>;
}
