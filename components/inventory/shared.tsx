"use client";

import { createContext, isValidElement, useCallback, useContext, useEffect, useState, type CSSProperties, type InputHTMLAttributes, type ReactNode } from "react";
import { useAuth } from "@/components/auth/auth-provider";
import { SelectField } from "@/components/ui/form-fields";
import { errorMessage, inv, type Master } from "@/lib/inventory/client";
import { ShortcutKey } from "./shortcuts";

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
export function Field({label,children,configKey}:{label:string;children:ReactNode;configKey?:string}) {
  const {scope,screens}=useContext(InventoryConfigureContext);
  const key=configKey??inventoryFieldKey(label);
  const setting=screens[scope]?.[key];
  const required=isValidElement<{required?:boolean}>(children)&&children.props.required===true;
  const style:CSSProperties|undefined=setting?.order===undefined?undefined:{order:setting.order};
  return <label className="inv-field" data-inventory-config-screen={scope} data-inventory-config-field={key} hidden={setting?.visible===false&&!required} style={style}><span>{setting?.label||label}</span>{children}</label>;
}
export function InventoryCheck({label,configKey,...props}:{label:string;configKey?:string}&InputHTMLAttributes<HTMLInputElement>){
  const {scope,screens}=useContext(InventoryConfigureContext);
  const key=configKey??inventoryFieldKey(label);
  const setting=screens[scope]?.[key];
  const style:CSSProperties|undefined=setting?.order===undefined?undefined:{order:setting.order};
  return <label className="inv-check" data-inventory-config-screen={scope} data-inventory-config-field={key} hidden={setting?.visible===false} style={style}>
    <input {...props} type="checkbox"/><span>{setting?.label||label}</span>
  </label>;
}
export const InventoryOrganization = createContext("");

export type InventoryFieldSetting={visible?:boolean;label?:string;order?:number};
export type InventoryUiConfiguration={revision:number;screens:Record<string,Record<string,InventoryFieldSetting>>};
type InventoryConfigureContextValue={scope:string;screens:InventoryUiConfiguration["screens"]};
export const InventoryConfigureContext=createContext<InventoryConfigureContextValue>({scope:"",screens:{}});

export function inventoryFieldKey(label:string){
  return label.trim().toLowerCase().normalize("NFKD").replace(/[\u0300-\u036f]/g,"").replace(/[^a-z0-9]+/g,"-").replace(/^-|-$/g,"");
}

export function InventoryConfigureScope({scope,children}:{scope:string;children:ReactNode}){
  const parent=useContext(InventoryConfigureContext);
  return <InventoryConfigureContext.Provider value={{...parent,scope}}>{children}</InventoryConfigureContext.Provider>;
}

export function WorksheetHeading({title,detail,children}:{title:string;detail?:string;children?:ReactNode}) {
  const organization=useContext(InventoryOrganization);
  return <header className="inv-page-title">
    <div className="inv-title-band"><h1>{title}</h1>{children&&<div className="inv-title-actions">{children}</div>}</div>
    <div className="inv-company-band"><strong>{organization}</strong>{detail&&<span>{detail}</span>}</div>
  </header>;
}
export function MasterPicker({org,kind,label,value,change,required=false,exclude,inline,accept}:{org:string;kind:string;label:string;value:string;
  change:(value:string)=>void;required?:boolean;exclude?:string;inline?:()=>void;accept?:(row:Master)=>boolean}) {
  const {scope,screens}=useContext(InventoryConfigureContext);
  const configKey=inventoryFieldKey(label);
  const setting=screens[scope]?.[configKey];
  const [search,setSearch]=useState("");
  const [lastChoice,setLastChoice]=useState<Master>();
  const page=useRead<Master[]>("masters_page",{org,category:kind,search},!!org);
  const retained=lastChoice?.id===value?lastChoice:undefined;
  const exact=useRead<Master>("get_master",{org,target:value},!!org&&!!value&&!retained&&!(page.data??[]).some(row=>row.id===value));
  const found=page.data??[];
  const selected=retained??exact.data;
  const rows=(selected&&selected.id===value&&!found.some(row=>row.id===value)?[selected,...found]:found)
    .filter(row=>row.active&&row.id!==exclude&&(!accept||accept(row)) || row.id===value);
  const style:CSSProperties|undefined=setting?.order===undefined?undefined:{order:setting.order};
  return <div className={inline?"inv-picker inv-picker-inline":"inv-picker"} data-inventory-config-screen={scope} data-inventory-config-field={configKey} hidden={setting?.visible===false&&!required} style={style}>
    <SelectField label={setting?.label||label} value={value} onChange={e=>{
      setLastChoice(rows.find(row=>row.id===e.target.value));
      change(e.target.value);
    }} onQueryChange={setSearch} required={required}>
      <option value="">Choose {label.toLowerCase()}</option>
      {rows.map(row=><option key={row.id} value={row.id}>{row.name}{row.code ? " · "+row.code:""}{row.kind==="variant" ? [row.properties.length,row.properties.width,row.properties.thickness].filter(Boolean).join(" × ") ? " · "+[row.properties.length,row.properties.width,row.properties.thickness].filter(Boolean).join(" × ")+" "+String(row.properties.dimension_unit??"mm"):"":""}</option>)}
    </SelectField>
    {inline&&<button className="inv-picker-action" type="button" aria-keyshortcuts="Alt+C" onClick={inline}>Create / alter <ShortcutKey>Alt+C</ShortcutKey></button>}
    <ErrorText>{page.error}</ErrorText>
  </div>;
}

export function InventorySelectField({label,configKey,children,...props}:{label:string;configKey?:string;children:ReactNode}&React.SelectHTMLAttributes<HTMLSelectElement>){
  const {scope,screens}=useContext(InventoryConfigureContext);
  const key=configKey??inventoryFieldKey(label);
  const setting=screens[scope]?.[key];
  const style:CSSProperties|undefined=setting?.order===undefined?undefined:{order:setting.order};
  return <div className="inv-picker" data-inventory-config-screen={scope} data-inventory-config-field={key} hidden={setting?.visible===false&&!props.required} style={style}>
    <SelectField {...props} label={setting?.label||label}>{children}</SelectField>
  </div>;
}
