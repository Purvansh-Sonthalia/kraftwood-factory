import { z } from "zod";

export const sources = ["stock","layers","ageing","reorder","movements","vouchers","receipts","costs","counts","waste","activity"] as const;
export type Source = typeof sources[number];
export const sourceLabels: Record<Source,string> = {
  stock: "Stock summary", layers: "FIFO layers", ageing: "Stock ageing", reorder: "Reorder",
  movements: "Movement register", vouchers: "Voucher register", receipts: "Purchase history",
  costs: "Material costs", counts: "Physical counts", waste: "Wastage", activity: "Inventory Activity",
};
const identity = ["variant_id","material","dimensions","sku","family","material_group","unit","location_id","location"];
const stock = [...identity,"quantity","available","amount","opening_quantity","inward","outward","recent_usage","closing_rate"];
const register = ["voucher_id","number","movement","date","document_date","reference","reason","supplier_id","supplier","actor"];
const costing = [...register,...identity,"line_no","lot_id","movement_id","site_id","site","item_id","item","quantity","rate","amount","issued_quantity","returned_quantity"];
export const catalog: Record<Source, string[]> = {
  stock, layers: [...stock,"lot","lot_id","date","age_days"], ageing: [...stock,"lot","lot_id","date","age_days","age_band"],
  reorder: [...stock,"minimum","reorder_target","minimum_order","suggested_order"],
  movements: costing.filter((key) => !["issued_quantity","returned_quantity"].includes(key)),
  vouchers: register, receipts: [...register,...identity,"quantity","entered_quantity","entered_unit","supplier_amount","supplier_rate","amount","rate"],
  costs: costing, counts: [...register,...identity,"book_quantity","counted_quantity","quantity","rate","amount"],
  waste: [...register,...identity,"quantity","amount","site_id","site","item_id","item","already_charged","original_issue"],
  activity: ["id","date","occurred_at","actor","action","entity_name","change_summary","entity_id","entity_kind","before_data","after_data"],
};
export const labels: Record<string,string> = {
  quantity:"Quantity", available:"Available", amount:"Material cost / value", rate:"Cost per base unit",
  date:"Posting date", document_date:"Document date", family:"Material family", material_group:"Stock group",
  opening_quantity:"Opening quantity", inward:"Inward quantity", outward:"Outward quantity",
  issued_quantity:"Issued quantity", returned_quantity:"Returned quantity", age_days:"Age in days",
  book_quantity:"Book quantity", counted_quantity:"Counted quantity", supplier_amount:"Supplier value", supplier_rate:"Supplier rate",
  suggested_order:"Suggested order", recent_usage:"Last 30 days' usage", reorder_target:"Reorder target", minimum_order:"Minimum order",
  before_data:"Before", after_data:"After", lot:"Supplier lot",age_band:"Age band",closing_rate:"Closing value per base unit",
  entity_name:"Record",change_summary:"Change details",entity_kind:"Record type",
};
const numeric = new Set(["quantity","available","amount","rate","closing_rate","opening_quantity","inward","outward","age_days",
  "issued_quantity","returned_quantity","book_quantity","counted_quantity","supplier_amount","supplier_rate","entered_quantity","minimum","reorder_target","minimum_order","suggested_order","recent_usage"]);
const quantities = new Set(["quantity","available","opening_quantity","inward","outward","issued_quantity","returned_quantity","book_quantity","counted_quantity","entered_quantity","minimum","reorder_target","minimum_order","suggested_order","recent_usage"]);
const money = new Set(["amount","supplier_amount"]);
const rates = new Set(["rate","supplier_rate","closing_rate"]);
export type ReportFields = Record<string,{label:string;type:string}>;
export const isReportDisplayField = (field:string) => field!=="id"&&!field.endsWith("_id")&&field!=="before_data"&&field!=="after_data";
const measured = new Set(["length","width","thickness"]);
export const isNumeric = (field: string, fields:ReportFields={}) => numeric.has(field) || measured.has(field) || ["number","measurement"].includes(fields[field]?.type);
export const canConvert = (source:Source,field:string) => catalog[source].includes("variant_id") && field!=="entered_quantity" && (quantities.has(field)||field==="rate");
export const fieldLabel = (field: string) => labels[field] ?? field.replaceAll("_", " ").replace(/^./, (c) => c.toUpperCase());
const field = z.string().min(1).max(120);
const filterSchema = z.object({ field, op: z.enum(["contains","eq","neq","gte","lte","gt","lt","empty","in"]), value: z.string().max(500) });
const columnSchema = z.object({ field, title: z.string().max(120).optional(), decimals:z.number().int().min(0).max(6).optional(),
  outputUnit:z.string().trim().max(40).optional(),
  aggregate: z.enum(["sum","count","min","max","avg"]).optional() });
const date = z.string().regex(/^\d{4}-\d{2}-\d{2}$/);
export const reportSchema = z.object({
  source: z.enum(sources), columns: z.array(columnSchema).min(1).max(30),
  groupBy: z.array(field).max(6).default([]),
  filterMode: z.enum(["all","any"]).default("all"),
  filters: z.array(filterSchema).max(20).default([]),
  drillFilters: z.array(filterSchema).max(6).default([]),
  filterGroups: z.array(z.object({ mode:z.enum(["all","any"]), filters:z.array(filterSchema).max(12) })).max(6).default([]),
  totalFilters: z.array(filterSchema).max(10).default([]),
  formulas: z.array(z.object({ title:z.string().min(1).max(100), left:field, op:z.enum(["+","-","*","/"]), right:field })).max(8).default([]),
  sortBy: field.optional(), descending:z.boolean().default(false),
  from: date.optional(), to: date.optional(), period: z.enum(["fixed","month","last30"]).default("fixed"),
  basis: z.enum(["posting","document"]).default("posting"),
  compare: z.enum(["none","month","location"]).default("none"),
  title:z.string().max(160).optional(), decimals:z.number().int().min(0).max(6).optional(),
  orientation:z.enum(["portrait","landscape"]).optional(),
  ageBands:z.array(z.object({label:z.string().trim().min(1).max(50),through:z.number().int().min(0).max(36500)})).max(12).default([]),
  subtotals:z.boolean().default(true),
});
export type Report = z.infer<typeof reportSchema>;
export type Fact = Record<string, unknown>;
export type ReportColumn = { field: string; title: string; numeric?: boolean };
export type ReportDrill = { voucher_id?:string; variant_id?:string; site_id?:string; item_id?:string; entity_id?:string; entity_kind?:string; subtotal?:boolean; filters?:Report["filters"] };
export type ReportResult = { columns: ReportColumn[]; rows: Record<string, string>[]; details: ReportDrill[]; totals: Record<string,string>; count: number };

const SCALE = BigInt(1_000_000);
function decimal(value: unknown): bigint | null {
  const match = /^(-?)(\d{1,36})(?:\.(\d+))?$/.exec(String(value ?? ""));
  return match ? (match[1] ? -BigInt(1) : BigInt(1)) * (BigInt(match[2]) * SCALE + BigInt((match[3] ?? "").padEnd(6,"0").slice(0,6))) : null;
}
function format(value: bigint, places?: number) {
  let abs = value < BigInt(0) ? -value : value;
  if (places !== undefined) {
    const step = BigInt(10) ** BigInt(6 - places);
    abs = (abs + step / BigInt(2)) / step * step;
  }
  const sign = value < BigInt(0) && abs ? "-" : "";
  const fractional = (abs % SCALE).toString().padStart(6,"0");
  const fraction = places === undefined ? fractional.replace(/0+$/,"") : fractional.slice(0,places);
  return sign + (abs / SCALE).toString() + (fraction ? "." + fraction : "");
}
function str(value: unknown) {
  if (value === null || value === undefined) return "";
  return typeof value === "object" ? JSON.stringify(value) : String(value);
}
function record(value:unknown):Fact{return value&&typeof value==="object"&&!Array.isArray(value)?value as Fact:{};}
function hasAuditValues(value:Fact){return Object.values(value).some(item=>item!==null&&item!==undefined&&item!=="");}
function auditValue(value:unknown){
 if(value===null||value===undefined||value==="")return "(blank)";
 if(typeof value==="boolean")return value?"Yes":"No";
 if(typeof value==="object")return JSON.stringify(value);
 return String(value);
}
function auditKind(row:Fact){
 const snapshot=record(row.after_data);
 const before=record(row.before_data);
 const action=str(row.action);
 const raw=String(snapshot.kind??before.kind??action.match(/^master ([a-z_]+)/)?.[1]??"");
 if(["variant","family","group","unit","location","supplier","reason","field","threshold","preset","series"].includes(raw))return raw;
 if(action.startsWith("record inventory_masters "))return "master";
 if(action.includes("voucher")||action.includes("inventory_vouchers")||action.includes("inventory_lines"))return "voucher";
 if(action.includes("inventory_evidence"))return "evidence";
 if(action.includes("inventory_reports"))return "report";
 return raw||"record";
}
function auditAction(row:Fact){
 const action=str(row.action);
 const before=record(row.before_data),after=record(row.after_data);
 const kind=auditKind(row);
 const names:Record<string,string>={variant:"stock item",family:"material family",group:"material group",unit:"unit",location:"location",
  supplier:"supplier",reason:"movement reason",field:"custom field",threshold:"reorder rule",preset:"voucher preset",series:"number series"};
 const table=action.match(/^record ([a-z_]+)/)?.[1]??"";
 const tableNames:Record<string,string>={inventory_grants:"Inventory access",inventory_settings:"Inventory period settings",inventory_series:"Number series",
  inventory_vouchers:"Voucher",inventory_lines:"Voucher line",inventory_lots:"Stock lot",inventory_lot_stock:"Stock layer",
  inventory_balances:"Stock balance",inventory_movements:"Stock movement",inventory_costs:"Material cost",inventory_waste_links:"Waste link",
  inventory_evidence:"Voucher evidence",inventory_reports:"Saved report"};
 const thing=table==="inventory_masters"?names[kind]??"Inventory master":tableNames[table]??names[kind]??kind;
 const verb=!hasAuditValues(after)?"deleted":!hasAuditValues(before)?"created":"updated";
 if(action.startsWith("record "))return `${thing[0].toUpperCase()+thing.slice(1)} ${verb}`;
 const labels:Record<string,string>={
  "voucher posted":"Voucher posted","draft saved":"Voucher draft saved","draft cancelled":"Voucher draft cancelled",
  "voucher reversed":"Voucher reversed","operator grant":"Inventory access changed","period settings":"Inventory period settings changed",
  "evidence added":"Voucher evidence added","evidence replaced":"Voucher evidence replaced","evidence removed":"Voucher evidence removed",
  "screen configuration":"Inventory screens configured","report saved":"Inventory report saved","report exported":"Inventory report exported",
  "inventory reset":"Inventory reset",
 };
 if(action.startsWith("master "))return `${thing[0].toUpperCase()+thing.slice(1)} ${verb}`;
 return labels[action]??action.replaceAll("_"," ").replace(/^./,letter=>letter.toUpperCase());
}
function auditEntity(row:Fact){
 const current=Object.keys(record(row.after_data)).length?record(row.after_data):record(row.before_data);
 const name=str(current.name||current.number||current.reference||current.filename||current.title);
 const code=str(current.code);
 if(name&&code&&name!==code)return `${name} · ${code}`;
 if(name)return name;
 const id=str(row.entity_id);
 return id?`${auditKind(row)} · ${id.slice(0,8)}`:"Inventory record";
}
function auditChanges(row:Fact,metadata:ReportFields){
 const before=record(row.before_data),after=record(row.after_data);
 if(!hasAuditValues(before))return `${auditAction(row)}${auditEntity(row)?`: ${auditEntity(row)}`:""}.`;
 if(!hasAuditValues(after))return `${auditAction(row)}: ${auditEntity(row)}.`;
 const changed:string[]=[];
 const labels:Record<string,string>={name:"Name",code:"Code",active:"Active",parent_id:"Parent",kind:"Type",state:"Status",
  movement:"Movement",document_date:"Document date",posting_day:"Posting date",reference:"Reference",reason:"Reason",quantity:"Quantity",
  value:"Value",version:"Version",contact:"Contact"};
 for(const key of Object.keys({...before,...after})){
  if(key==="properties"){
   const oldProperties=record(before.properties),newProperties=record(after.properties);
   const propertyLabels:Record<string,string>={length:"Length",width:"Width",thickness:"Thickness",dimension_unit:"Dimension unit",
    grade:"Grade",finish:"Finish",precision:"Quantity precision",aliases:"Aliases",supplier_sku:"Supplier SKU",barcode:"Barcode",
    sheet:"Requires sheet dimensions",interchangeable:"Interchangeable dimensions"};
   const changedProperties=Object.keys({...oldProperties,...newProperties}).filter(property=>property!=="attributes"&&
    JSON.stringify(oldProperties[property])!==JSON.stringify(newProperties[property]));
   if(changedProperties.length)changed.push("Specifications: "+changedProperties.map(property=>
    `${propertyLabels[property]??property} ${auditValue(oldProperties[property])} → ${auditValue(newProperties[property])}`).join(", "));
   const oldAttributes=record(oldProperties.attributes),newAttributes=record(newProperties.attributes);
   const changedAttributes=Object.keys({...oldAttributes,...newAttributes}).filter(attribute=>JSON.stringify(oldAttributes[attribute])!==JSON.stringify(newAttributes[attribute]));
   if(changedAttributes.length)changed.push("Custom fields: "+changedAttributes.map(attribute=>
    `${metadata["attribute:"+attribute]?.label??attribute} ${auditValue(oldAttributes[attribute])} → ${auditValue(newAttributes[attribute])}`).join(", "));
  }else if(JSON.stringify(before[key])!==JSON.stringify(after[key])){
   changed.push(`${labels[key]??key.replaceAll("_"," ")} ${auditValue(before[key])} → ${auditValue(after[key])}`);
  }
 }
 return changed.length?changed.slice(0,6).join("; "):"Record updated.";
}
function pick(row: Fact, key: string, metadata:ReportFields={}): unknown {
  if(key==="action"&&row.action!==undefined)return auditAction(row);
  if(key==="entity_name")return auditEntity(row);
  if(key==="change_summary")return auditChanges(row,metadata);
  if(key==="entity_kind")return auditKind(row);
  if(key==="occurred_at"&&row.occurred_at){
   const occurred=new Date(str(row.occurred_at));
   if(!Number.isNaN(occurred.getTime()))return new Intl.DateTimeFormat("en-IN",{timeZone:"Asia/Kolkata",day:"2-digit",month:"short",year:"numeric",
    hour:"2-digit",minute:"2-digit",second:"2-digit",hour12:true}).format(occurred);
  }
  if (key.startsWith("attribute:")) {
    const attrs = (row.specifications as { attributes?: Fact } | undefined)?.attributes;
    return attrs?.[key.slice(10)];
  }
  if (key === "month") return str("report_date" in row ? row.report_date : row.date).slice(0,7);
  if (key === "site" && "site_id" in row && !row.site_id) return "Non-job";
  if (key === "item" && "item_id" in row && !row.item_id) return row.site_id ? "Direct to site" : "Non-job";
  if (key === "dimensions") {
    const dimensions=row.specifications as Fact|undefined;
    if (!dimensions) return "";
    const values=[dimensions.length,dimensions.width,dimensions.thickness].filter((v)=>v!=null&&v!=="");
    return values.length ? values.join(" × ")+" "+(dimensions.dimension_unit??"mm") : "";
  }
  if (["length","width","thickness","grade","finish"].includes(key))
    return (row.specifications as Fact | undefined)?.[key];
  if (key === "closing_rate") {
    const quantity=decimal(row.quantity),value=decimal(row.amount);
    return quantity!==null&&quantity>BigInt(0)&&value!==null?format(value*SCALE/quantity):"";
  }
  if (key === "suggested_order") {
    const available = decimal(row.available) ?? BigInt(0);
    const min = decimal(row.minimum);
    const target = decimal(row.reorder_target) ?? BigInt(0);
    const order = decimal(row.minimum_order) ?? BigInt(0);
    const need = target - available;
    return format(min !== null && available < min ? (need > order ? need : order) : BigInt(0));
  }
  return row[key];
}
const groupIdentities: Record<string,string> = {item:"item_id",site:"site_id",material:"variant_id",location:"location_id",supplier:"supplier_id"};
function groupFilter(row:Fact,key:string,metadata:ReportFields={}):Report["filters"][number]{
  const stable=groupIdentities[key];
  if(stable&&stable in row) return {field:stable,op:row[stable]?"eq":"empty",value:str(row[stable])};
  return {field:key,op:"eq",value:str(pick(row,key,metadata))};
}

export function validateReport(input: unknown, fields:ReportFields={}) {
  const report = reportSchema.parse(input);
  if(report.columns.some(column=>!isReportDisplayField(column.field))||report.groupBy.some(key=>!isReportDisplayField(key)))
    throw new Error("Internal record IDs and audit data cannot be displayed in reports.");
  const raw = new Set([...catalog[report.source], "month", ...(catalog[report.source].includes("variant_id") ? ["length","width","thickness","grade","finish"] : [])]);
  const rawAllowed = (id: string) => raw.has(id) || (raw.has("variant_id") && /^attribute:[a-f0-9-]{36}$/.test(id));
  for (const name of [...report.columns.map((c) => c.field), ...report.groupBy, ...report.filters.map((f) => f.field), ...report.drillFilters.map(f=>f.field),
    ...report.filterGroups.flatMap(g=>g.filters.map(f=>f.field))]) {
    if (!rawAllowed(name) || (name.startsWith("attribute:") && !(name in fields)))
      throw new Error("This field is unavailable for the selected report source: " + name);
  }
  if (new Set(report.columns.map(({field}) => field)).size !== report.columns.length) throw new Error("A column can only be selected once.");
  for(const column of report.columns) {
    if (column.aggregate==="sum"&&rates.has(column.field)) throw new Error("Use an average, minimum or maximum for rates.");
    if (column.aggregate&&column.aggregate!=="count"&&!isNumeric(column.field,fields)) throw new Error("Use Count to aggregate text columns.");
    if (column.outputUnit&&(!canConvert(report.source,column.field)||column.aggregate==="count"))
      throw new Error("Choose an output unit for a base stock quantity or base unit rate.");
  }
  if (report.from && report.to && report.from > report.to) throw new Error("The reporting period ends before it begins.");
  if (report.ageBands.some((band,i)=>i>0&&band.through<=report.ageBands[i-1].through)) throw new Error("Age bands must have increasing day limits.");
  if (report.basis==="document" && !raw.has("document_date")) throw new Error("This source uses the stock ledger date.");
  if (report.compare === "location" && !raw.has("location")) throw new Error("This source has no locations to compare.");
  if (report.compare === "month" && !raw.has("date")) throw new Error("This source has no transaction dates to compare.");
  const numericOutput = new Set(report.columns.filter(c => isNumeric(c.field,fields) || c.aggregate === "count").map(c => c.field));
  const compatible = (id: string) => {
    const column=report.columns.find(c=>c.field===id);
    if(column?.aggregate==="count")return "scalar";
    if(id==="entered_quantity")return "entered quantity";
    if(quantities.has(id)||rates.has(id))return (quantities.has(id)?"quantity":"rate")+(column?.outputUnit?":"+column.outputUnit:"");
    return money.has(id)?"money":measured.has(id)?"length":fields[id]?.type==="measurement"?id:"scalar";
  };
  for (const [i, formula] of report.formulas.entries()) {
    if (![formula.left,formula.right].every((id) => numericOutput.has(id))) throw new Error("Formulas must reference visible numeric columns.");
    if (["+", "-"].includes(formula.op) && compatible(formula.left) !== compatible(formula.right))
      throw new Error("Use matching units for addition or subtraction.");
    const units=[compatible(formula.left),compatible(formula.right)];
    const matchingRate=units[0].startsWith("quantity")&&units[0].replace("quantity","rate")===units[1] ||
      units[1].startsWith("quantity")&&units[1].replace("quantity","rate")===units[0];
    if (formula.op==="*" && !units.includes("scalar") && !matchingRate)
      throw new Error("Multiply quantities by a unit rate, or use a unitless multiplier.");
    numericOutput.add("formula:" + i);
  }
  for (const spec of report.totalFilters) {
    if (!report.columns.some(c=>c.field===spec.field) && !numericOutput.has(spec.field) && !report.groupBy.includes(spec.field))
      throw new Error("A total filter must reference a report column.");
  }
  if (report.sortBy && !report.columns.some(c=>c.field===report.sortBy) && !numericOutput.has(report.sortBy) && !report.groupBy.includes(report.sortBy))
    throw new Error("Choose a visible sort column.");
  return report;
}
export function resolvePeriod(report: Report) {
  const today = new Intl.DateTimeFormat("en-CA",{ timeZone:"Asia/Kolkata",year:"numeric",month:"2-digit",day:"2-digit" }).format(new Date());
  if (report.period === "month") return { from:today.slice(0,7) + "-01",to:today };
  if (report.period === "last30") {
    const start = new Date(today + "T00:00:00Z");
    start.setUTCDate(start.getUTCDate() - 29);
    return { from:start.toISOString().slice(0,10),to:today };
  }
  return { from:report.from,to:report.to };
}
function matches(value: unknown, {op,value: needle}: z.infer<typeof filterSchema>, numberField: boolean) {
  const a = str(value);
  const left = decimal(a), right = decimal(needle);
  const compare = numberField && left !== null && right !== null
    ? left < right ? -1 : left > right ? 1 : 0
    : a.localeCompare(needle, undefined, { sensitivity:"base",numeric:true });
  switch (op) {
    case "contains": return a.toLowerCase().includes(needle.toLowerCase());
    case "in": return needle.split(",").some((entry)=>entry.trim().toLowerCase()===a.toLowerCase());
    case "empty": return !a;
    case "eq": return compare===0;
    case "neq": return compare!==0;
    case "gte": return compare>=0;
    case "lte": return compare<=0;
    case "gt": return compare>0;
    case "lt": return compare<0;
  }
}
function aggregate(rows: Fact[], column: Report["columns"][number], fields:ReportFields) {
  const { field, aggregate: operation, outputUnit } = column;
  if (operation === "count") return String(rows.filter(r=>str(pick(r,field,fields))!=="").length);
  const numberField=isNumeric(field,fields);
  if (!(operation || numberField)) {
    const values = new Set(rows.map((r)=>str(pick(r,field,fields))));
    return values.size === 1 ? values.values().next().value ?? "" : "";
  }
  if (!numberField) return "";
  if (quantities.has(field)&&!outputUnit) {
    const unitKey = field === "entered_quantity" ? "entered_unit" : "unit";
    if (new Set(rows.map((r) => str(pick(r,unitKey,fields))).filter(Boolean)).size > 1) return "";
  }
  const values: bigint[]=[];
  for(const row of rows){
    const value=decimal(pick(row,field,fields));
    if(value===null)continue;
    if(!outputUnit||str(row.unit)===outputUnit){values.push(value);continue;}
    const factors=(row.specifications as { conversions?:Fact }|undefined)?.conversions;
    const conversion=/^(\d{1,36})(?:\.(\d{1,40}))?$/.exec(str(factors?.[outputUnit]));
    if(!conversion)return "";
    const fraction=conversion[2]??"";
    const factor=BigInt(conversion[1]+fraction);
    if(factor<=BigInt(0))return "";
    const divisor=BigInt(10)**BigInt(fraction.length);
    values.push(field==="rate"?value*factor/divisor:value*divisor/factor);
  }
  if (!values.length) return "";
  if (operation==="min") return format(values.reduce((a,b)=>a<b?a:b));
  if (operation==="max") return format(values.reduce((a,b)=>a>b?a:b));
  const total = values.reduce((a,b)=>a+b,BigInt(0));
  if (operation==="avg") return format(total/BigInt(values.length));
  if (!operation && (rates.has(field) || measured.has(field) || fields[field]?.type==="measurement") && values.length > 1) return "";
  return format(total);
}

export function buildReport(report: Report, input: Fact[], metadata: ReportFields = {}): ReportResult {
  validateReport(report,metadata);
  const masterEntities=report.source==="activity"?new Set(input.filter(row=>str(row.action).startsWith("master ")).map(row=>str(row.entity_id))):new Set<string>();
  const activityInput=report.source==="activity"?input.filter(row=>!(str(row.action).startsWith("record inventory_masters ")&&masterEntities.has(str(row.entity_id)))):input;
  const facts=report.source==="ageing"?activityInput.map(row=>{
    const age=row.age_days;
    const band=age==null?"Unknown age":report.ageBands.find(entry=>Number(age)<=entry.through)?.label ??
      (report.ageBands.length ? "Over "+report.ageBands.at(-1)?.through+" days" : "Known age");
    return {...row,age_band:band};
  }):report.basis==="document"?activityInput.map(row=>({...row,report_date:row.document_date})):activityInput;
  const filtered = facts.filter((row)=>{
    if (report.source === "reorder" && (decimal(pick(row,"suggested_order",metadata)) ?? BigInt(0)) <= BigInt(0)) return false;
    const check = (f: Report["filters"][number]) => matches(pick(row,f.field,metadata),f,isNumeric(f.field,metadata));
    const decisions = [
      ...report.filters.map(check),
      ...report.filterGroups.filter(g=>g.filters.length).map(g=>g.mode==="any"?g.filters.some(check):g.filters.every(check)),
    ];
    return report.drillFilters.every(check) && (!decisions.length || (report.filterMode === "any" ? decisions.some(Boolean) : decisions.every(Boolean)));
  });
  const title = (name: string) => metadata[name]?.label ?? fieldLabel(name);
  const columns: ReportColumn[] = report.columns.map(c=>({field:c.field,title:(c.title || title(c.field))+(c.outputUnit?" ("+c.outputUnit+")":""),
    numeric:isNumeric(c.field,metadata)||c.aggregate==="count"}));
  report.groupBy.forEach((key) => { if (!columns.some(c=>c.field===key)) columns.unshift({field:key,title:title(key)}); });
  const comparisonKey = report.compare === "month" ? "month" : "location";
  const comparison = report.compare === "none" ? [] : [...new Set(filtered.map(row=>str(pick(row,comparisonKey,metadata)) || "Unspecified"))].sort();
  if (comparison.length>24) throw new Error("Limit comparisons to 24 periods or locations.");
  const comparisonFields = columns.filter(c=>c.numeric && !report.groupBy.includes(c.field));
  for (const [index, value] of comparison.entries())
    for (const c of comparisonFields)
      columns.push({ field:"compare:"+index+":"+c.field,title:value+" · "+c.title,numeric:true });
  report.formulas.forEach((f,i)=>columns.push({field:"formula:"+i,title:f.title,numeric:true}));

  const groups = new Map<string, Fact[]>();
  filtered.forEach((row,i)=>{
    const key = report.groupBy.length ? JSON.stringify(report.groupBy.map(k=>groupFilter(row,k,metadata).value)) : comparison.length ? "all" : String(i);
    const group = groups.get(key);
    if (group) group.push(row); else groups.set(key,[row]);
  });
  function makeRow(group: Fact[], total=false) {
    const result: Record<string,string> = {};
    for (const c of report.columns) result[c.field] = aggregate(group,c,metadata);
    if (!total) for (const key of report.groupBy) result[key]=str(pick(group[0],key,metadata));
    for (const [index, value] of comparison.entries()) {
      const subset = group.filter(row=>(str(pick(row,comparisonKey,metadata))||"Unspecified")===value);
      for (const c of report.columns.filter(c=>comparisonFields.some(f=>f.field===c.field)))
        result["compare:"+index+":"+c.field]=aggregate(subset,c,metadata);
    }
    for (const [index, formula] of report.formulas.entries()) {
      const left=decimal(result[formula.left]),right=decimal(result[formula.right]);
      result["formula:"+index] = left===null || right===null || (formula.op==="/" && right===BigInt(0)) ? "" : format(
        formula.op==="+" ? left+right : formula.op==="-" ? left-right : formula.op==="*" ? left*right/SCALE : left*SCALE/right,
      );
    }
    return result;
  }
  const displayed = [...groups.values()].map(group=>({group,row:makeRow(group)}))
    .filter(({row})=>report.totalFilters.every(f=>matches(row[f.field],f,columns.some(c=>c.field===f.field&&c.numeric))));
  const sortBy=report.sortBy;
  if (sortBy) displayed.sort(({row:a},{row:b}) => {
    const av=decimal(a[sortBy]), bv=decimal(b[sortBy]);
    const compare = av!==null && bv!==null && columns.some(c=>c.field===sortBy&&c.numeric)
      ? av<bv?-1:av>bv?1:0 : (a[sortBy]??"").localeCompare(b[sortBy]??"",undefined,{numeric:true});
    return report.descending ? -compare : compare;
  });
  const precision=new Map(report.columns.map(c=>[c.field,c.decimals]));
  function display(row: Record<string,string>) {
    for (const column of columns) {
      const value = column.numeric ? decimal(row[column.field]) : null;
      if (value === null) continue;
      const base = column.field.replace(/^compare:\d+:/,"");
      const decimals=precision.get(base)??report.decimals;
      if (money.has(base) || rates.has(base) || column.field.startsWith("formula:"))
        row[column.field] = format(value,decimals ?? (rates.has(base) ? 4 : 2));
      else if (decimals !== undefined) row[column.field]=format(value,decimals);
    }
    return row;
  }
  const totals=makeRow(displayed.flatMap(({group})=>group),true);
  for (const c of columns.filter(c=>!c.numeric)) delete totals[c.field];
  function detailFor(group: Fact[]) {
    const detail: ReportDrill = {};
    if(report.source==="activity"){
      const id=str(group[0].entity_id);
      if(id)detail.entity_id=id;
      detail.entity_kind=auditKind(group[0]);
    }
    for (const field of ["voucher_id","variant_id","site_id","item_id"] as const) {
      const id = str(pick(group[0],field,metadata));
      if(id && group.every(row=>str(pick(row,field,metadata))===id)) detail[field]=id;
    }
    if(report.groupBy.length)detail.filters=report.groupBy.map(field=>groupFilter(group[0],field,metadata));
    return detail;
  }
  const lines: {row:Record<string,string>;detail:ReportDrill}[]=[];
  function insertGroups(entries: typeof displayed, depth: number) {
    if (!report.subtotals || depth >= report.groupBy.length-1) {
      entries.forEach(({row,group})=>lines.push({row,detail:detailFor(group)}));
      return;
    }
    const key=report.groupBy[depth];
    const sections=new Map<string,typeof displayed>();
    for(const item of entries){
      const groupKey=groupFilter(item.group[0],key,metadata).value;
      const section=sections.get(groupKey);
      if(section)section.push(item);else sections.set(groupKey,[item]);
    }
    for(const section of sections.values()){
      insertGroups(section,depth+1);
      if(section.length>1){
        const label=section[0].row[key];
        const groupedFacts=section.flatMap(e=>e.group);
        const row=makeRow(groupedFacts,true);
        report.groupBy.forEach((groupKey,index)=>{row[groupKey]=index===depth?label+" subtotal":index<depth?section[0].row[groupKey]:"";});
        for(const c of columns)if(!c.numeric&&!report.groupBy.includes(c.field))row[c.field]="";
        lines.push({row,detail:{...detailFor(groupedFacts),subtotal:true}});
      }
    }
  }
  insertGroups(displayed,0);
  return { columns,rows:lines.map(line=>display(line.row)),details:lines.map(line=>line.detail),totals:display(totals),count:lines.length };
}
export function defaultReport(source: Source): Report {
  const defaults: Partial<Record<Source,string[]>> = {
    stock:["material","dimensions","location","unit","opening_quantity","inward","outward","quantity","available","closing_rate","amount"],
    layers:["material","location","lot","date","quantity","amount"],
    ageing:["material","location","date","age_days","age_band","quantity","amount"],
    reorder:["material","location","unit","available","minimum","suggested_order","recent_usage"],
    movements:["date","number","movement","material","location","quantity","amount"],
    vouchers:["date","number","movement","reference","actor"],
    receipts:["date","number","supplier","material","quantity","supplier_rate","amount"],
    costs:["site","item","material","dimensions","unit","issued_quantity","returned_quantity","quantity","amount"],
    counts:["date","material","location","book_quantity","counted_quantity","quantity","amount","reason"],
    waste:["date","material","location","quantity","amount","already_charged","original_issue","site","reason"],
    activity:["occurred_at","actor","action","entity_name","change_summary"],
  };
  return { source, columns:(defaults[source]??catalog[source]).map(field=>({field})),
    groupBy:source==="costs"?["site","item","material","dimensions","unit"]:[], filters:[],drillFilters:[],filterGroups:[],totalFilters:[],formulas:[],subtotals:true,filterMode:"all",period:"fixed",basis:"posting",descending:false,compare:"none",
    ageBands:source==="ageing"?[{label:"0–30 days",through:30},{label:"31–60 days",through:60},{label:"61–90 days",through:90}]:[] };
}
