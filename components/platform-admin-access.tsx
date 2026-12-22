"use client";

import { useCallback, useEffect, useMemo, useRef, useState, type FormEvent } from "react";
import { getSupabaseClient } from "@/lib/supabase/client";
import { PasswordField } from "@/components/ui/form-fields";
import { PlatformBackups } from "@/components/platform-backups";

type Organization = { id:string; name:string; is_active:boolean; created_at:string; member_count:number };
type Membership = { membership_id:string; user_id:string; username:string; full_name:string; role:"owner"|"admin"|"supervisor"; membership_active:boolean; profile_active:boolean };
const roles: Membership["role"][] = ["owner","admin","supervisor"];
type RoleFilter = "all"|Membership["role"];

async function call<T>(name:string,args:Record<string,unknown>={}):Promise<T>{
  const {data,error}=await getSupabaseClient().rpc(name,args);
  if(error)throw new Error(error.message);
  return data as T;
}

export function PlatformAdminAccess({signOut}:{signOut:()=>Promise<void>}){
  const [tab,setTab]=useState<"organizations"|"backups">("organizations");
  const [organizations,setOrganizations]=useState<Organization[]>([]);
  const [selected,setSelected]=useState("");
  const [members,setMembers]=useState<Membership[]>([]);
  const [loading,setLoading]=useState(true);
  const [busy,setBusy]=useState(false);
  const [error,setError]=useState("");
  const [notice,setNotice]=useState("");
  const [orgName,setOrgName]=useState("");
  const [query,setQuery]=useState("");
  const [roleFilter,setRoleFilter]=useState<RoleFilter>("all");
  const [addAccountOpen,setAddAccountOpen]=useState(false);
  const addAccountDialog=useRef<HTMLDialogElement>(null);
  const [account,setAccount]=useState({full_name:"",username:"",password:"",role:"admin" as Membership["role"]});
  const active=organizations.find((org)=>org.id===selected);
  const filtered=useMemo(()=>members.filter((member)=>(roleFilter==="all"||member.role===roleFilter)&&(member.username+" "+member.full_name).toLowerCase().includes(query.trim().toLowerCase())),[members,query,roleFilter]);
  const roleCount=(role:RoleFilter)=>role==="all"?members.length:members.filter((member)=>member.role===role).length;

  useEffect(()=>{
    const dialog=addAccountDialog.current;
    if(!dialog)return;
    if(addAccountOpen&&!dialog.open)dialog.showModal();
    else if(!addAccountOpen&&dialog.open)dialog.close();
  },[addAccountOpen]);

  const loadOrganizations=useCallback(async()=>{
    const rows=await call<Organization[]>("platform_list_organizations");
    setOrganizations(rows??[]);
    setSelected((current)=>current&&rows?.some((org)=>org.id===current)?current:rows?.[0]?.id??"");
  },[]);
  const fetchOrganizations=useCallback(()=>call<Organization[]>("platform_list_organizations"),[]);
  const loadMembers=useCallback(async(orgId:string)=>{
    if(!orgId){setMembers([]);return;}
    setMembers(await call<Membership[]>("platform_list_memberships",{p_organization_id:orgId}));
  },[]);
  useEffect(()=>{
    let live=true;
    void fetchOrganizations().then((rows)=>{
      if(!live)return;
      setOrganizations(rows??[]);
      setSelected(rows?.[0]?.id??"");
      if(!rows?.length)setMembers([]);
    }).catch((cause)=>{if(live)setError(cause instanceof Error?cause.message:"Could not load organizations.");})
      .finally(()=>{if(live)setLoading(false);});
    return ()=>{live=false;};
  },[fetchOrganizations]);
  useEffect(()=>{
    if(!selected)return;
    let live=true;
    void call<Membership[]>("platform_list_memberships",{p_organization_id:selected})
      .then((rows)=>{if(live)setMembers(rows??[]);})
      .catch((cause)=>{if(live)setError(cause instanceof Error?cause.message:"Could not load accounts.");});
    return ()=>{live=false;};
  },[selected]);

  async function perform(action:()=>Promise<void>,message:string){
    setBusy(true);setError("");setNotice("");
    try{await action();setNotice(message);return true;}
    catch(cause){setError(cause instanceof Error?cause.message:"The change could not be saved.");return false;}
    finally{setBusy(false);}
  }
  async function refresh(){
    await perform(async()=>{await loadOrganizations();await loadMembers(selected);},"Access data refreshed.");
  }
  async function createOrganization(event:FormEvent){
    event.preventDefault();const name=orgName.trim();if(!name)return;
    await perform(async()=>{await call<string>("platform_create_organization",{p_name:name});setOrgName("");await loadOrganizations();},`Organization “${name}” created.`);
  }
  async function setOrganizationActive(org:Organization){
    await perform(async()=>{await call<void>("platform_set_organization_active",{p_organization_id:org.id,p_is_active:!org.is_active});await loadOrganizations();},`${org.name} ${org.is_active?"deactivated":"activated"}.`);
  }
  async function updateMember(member:Membership,patch:Partial<Pick<Membership,"role"|"membership_active"|"profile_active">>){
    await perform(async()=>{
      if(patch.role)await call<void>("platform_set_membership_role",{p_membership_id:member.membership_id,p_role:patch.role});
      if(patch.membership_active!==undefined)await call<void>("platform_set_membership_active",{p_membership_id:member.membership_id,p_is_active:patch.membership_active});
      if(patch.profile_active!==undefined)await call<void>("platform_set_profile_active",{p_user_id:member.user_id,p_is_active:patch.profile_active});
      await loadMembers(selected);
    },"Account access updated.");
  }
  async function createAccount(event:FormEvent){
    event.preventDefault();if(!active)return;
    const username=account.username.trim().toLowerCase();
    if(!/^[a-z0-9][a-z0-9._-]{2,31}$/.test(username)){setError("Use a 3–32 character username with letters, numbers, dots, underscores, or hyphens.");return;}
    if(account.password.length<8){setError("Password must be at least 8 characters.");return;}
    const saved=await perform(async()=>{
      const {data,error:invokeError}=await getSupabaseClient().functions.invoke("platform-manage",{body:{organization_id:active.id,username,password:account.password,full_name:account.full_name.trim(),role:account.role}});
      if(invokeError)throw invokeError;
      if(data&&typeof data==="object"&&"error" in data&&data.error)throw new Error(String(data.error));
      setAccount((value)=>({...value,full_name:"",username:"",password:""}));await loadOrganizations();await loadMembers(active.id);
    },`Account ${username} added.`);
    if(saved)setAddAccountOpen(false);
  }

  return <main className="factory platform-access">
    <header className="platform-access-head">
      <div><span className="platform-eyebrow">KRAFTWOOD · PLATFORM</span><h1>Organizations &amp; accounts</h1><p>Manage organization access, account roles, and login status across Factory and Attendance.</p></div>
      <div className="platform-head-actions"><button onClick={()=>void refresh()} disabled={busy||loading}>Refresh</button><button onClick={()=>void signOut()}>Sign out</button></div>
    </header>
    <nav className="platform-admin-tabs" role="tablist" aria-label="Platform admin sections">
      <button type="button" role="tab" aria-selected={tab==="organizations"} onClick={()=>setTab("organizations")}>Organizations &amp; accounts</button>
      <button type="button" role="tab" aria-selected={tab==="backups"} onClick={()=>setTab("backups")}>Database backup</button>
    </nav>
    {tab==="backups"?<PlatformBackups/>:<>
    <section className="platform-metrics" aria-label="Platform summary">
      <article><small>Organizations</small><strong>{organizations.length}</strong></article>
      <article><small>Active organizations</small><strong>{organizations.filter((org)=>org.is_active).length}</strong></article>
      <article><small>Accounts</small><strong>{organizations.reduce((total,org)=>total+Number(org.member_count||0),0)}</strong></article>
    </section>
    {(error||notice)&&<p className={error?"platform-message error":"platform-message success"} role={error?"alert":"status"}>{error||notice}</p>}
    {loading?<section className="panel"><p>Loading organizations and accounts…</p></section>:<div className="platform-columns">
      <section className="panel platform-organizations">
        <header><div><h2>Organizations</h2><small>Select an organization to manage accounts.</small></div></header>
        <div className="platform-org-list">{organizations.map((org)=><button type="button" key={org.id} aria-current={selected===org.id?"true":undefined} onClick={()=>setSelected(org.id)}>
          <span><strong>{org.name}</strong><small>{org.member_count} accounts</small></span><span className={org.is_active?"platform-state active":"platform-state inactive"}>{org.is_active?"Active":"Inactive"}</span>
        </button>)}{!organizations.length&&<p>No organizations yet.</p>}</div>
        <form className="platform-inline-form" onSubmit={(event)=>void createOrganization(event)}><label>New organization<input value={orgName} onChange={(event)=>setOrgName(event.target.value)} maxLength={160} required placeholder="Organization name"/></label><button className="primary" disabled={busy}>Add organization</button></form>
      </section>
      <section className="panel platform-accounts">
        <header><div><h2>{active?.name??"Accounts"}</h2><small>{active?"Manage organization membership and login access.":"Choose an organization to view accounts."}</small></div>{active&&<div className="platform-account-head-actions"><button className="primary" onClick={()=>{setError("");setAddAccountOpen(true);}}>+ Add account</button><button disabled={busy} onClick={()=>void setOrganizationActive(active)}>{active.is_active?"Deactivate organization":"Activate organization"}</button></div>}</header>
        {active&&<><div className="platform-account-toolbar"><label className="platform-search">Find account<input type="search" value={query} onChange={(event)=>setQuery(event.target.value)} placeholder="Name or username"/></label>
          <div className="platform-role-filters" role="group" aria-label="Filter accounts by role">{(["all",...roles] as RoleFilter[]).map((role)=><button type="button" key={role} aria-pressed={roleFilter===role} onClick={()=>setRoleFilter(role)}>{role==="all"?"All":role.charAt(0).toUpperCase()+role.slice(1)} <span>{roleCount(role)}</span></button>)}</div>
        </div><div className="platform-account-workspace"><div className="platform-member-list">{filtered.map((member)=><article key={member.membership_id}>
            <div className="platform-member-info"><strong>{member.full_name||member.username}</strong><small>@{member.username}</small><span className={member.membership_active&&member.profile_active?"platform-state active":"platform-state inactive"}>{member.membership_active&&member.profile_active?"Login active":"Access restricted"}</span></div>
            <div className="platform-member-actions"><label>Role<select value={member.role} disabled={busy} onChange={(event)=>void updateMember(member,{role:event.target.value as Membership["role"]})}>{roles.map((role)=><option key={role} value={role}>{role}</option>)}</select></label>
              <button disabled={busy} onClick={()=>void updateMember(member,{membership_active:!member.membership_active})}>{member.membership_active?"Revoke organization":"Restore organization"}</button>
              <button disabled={busy} onClick={()=>void updateMember(member,{profile_active:!member.profile_active})}>{member.profile_active?"Lock login":"Unlock login"}</button>
            </div>
          </article>)}{!filtered.length&&<p className="platform-empty">No matching accounts.</p>}</div></div>
        </>}
      </section>
    </div>}
    <dialog ref={addAccountDialog} className="platform-account-dialog" aria-labelledby="platform-account-title" onCancel={()=>setAddAccountOpen(false)} onClose={()=>setAddAccountOpen(false)}>
      <form className="platform-create-account" onSubmit={(event)=>void createAccount(event)}>
        <header><div><span className="platform-eyebrow">NEW ACCESS</span><h2 id="platform-account-title">Add account</h2><p>Create an account in {active?.name??"the selected organization"}.</p></div><button type="button" aria-label="Close" onClick={()=>setAddAccountOpen(false)}>Close</button></header>
        {error&&<p className="platform-message error" role="alert">{error}</p>}
        <div className="platform-create-grid">
          <label>Full name<input autoFocus value={account.full_name} onChange={(event)=>setAccount({...account,full_name:event.target.value})} maxLength={160} required/></label>
          <label>Username<input value={account.username} onChange={(event)=>setAccount({...account,username:event.target.value})} autoComplete="off" required/></label>
          <PasswordField label="Temporary password" value={account.password} onChange={(event)=>setAccount({...account,password:event.target.value})} minLength={8} autoComplete="new-password" required/>
          <label>Role<select value={account.role} onChange={(event)=>setAccount({...account,role:event.target.value as Membership["role"]})}>{roles.map((role)=><option key={role} value={role}>{role}</option>)}</select></label>
        </div>
        <footer><button type="button" disabled={busy} onClick={()=>setAddAccountOpen(false)}>Cancel</button><button className="primary" disabled={busy}>{busy?"Creating…":"Create account"}</button></footer>
      </form>
    </dialog>
    </>}
  </main>;
}
