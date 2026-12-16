import { inventoryServerClient } from "@/lib/inventory/server";
import { inventoryDesktopMessage, isMobileInventoryRequest } from "@/lib/inventory/device";

export const runtime = "nodejs";
const uuid=/^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;
function detected(bytes: Buffer) {
  if (bytes.subarray(0,5).toString()==="%PDF-") return "application/pdf";
  if (bytes.subarray(0,3).equals(Buffer.from([255,216,255]))) return "image/jpeg";
  if (bytes.subarray(0,8).equals(Buffer.from([137,80,78,71,13,10,26,10]))) return "image/png";
  if (bytes.subarray(0,4).toString()==="RIFF"&&bytes.subarray(8,12).toString()==="WEBP") return "image/webp";
  return null;
}
export async function POST(request:Request) {
  if(isMobileInventoryRequest(request.headers))return new Response(inventoryDesktopMessage,{status:403});
  const client=inventoryServerClient(request);
  if(!client)return new Response("Sign in required.",{status:401});
  const {searchParams}=new URL(request.url);
  const org=searchParams.get("org")??"",target=searchParams.get("target")??"";
  if(!uuid.test(org)||!uuid.test(target))return new Response("Invalid reference.",{status:400});
  const bucket=client.storage.from("inventory-private");
  if(searchParams.get("download")==="1"){
    const {data,error}=await bucket.download(org+"/"+target);
    if(error||!data)return new Response("Evidence unavailable.",{status:404});
    const bytes=Buffer.from(await data.arrayBuffer());
    const mime=detected(bytes);
    if(!mime)return new Response("Invalid file.",{status:415});
    const extension:Record<string,string>={"application/pdf":"pdf","image/jpeg":"jpg","image/png":"png","image/webp":"webp"};
    return new Response(new Uint8Array(bytes),{headers:{"Content-Type":mime,"Content-Disposition":'attachment; filename="inventory-evidence.'+extension[mime]+'"',"Cache-Control":"private,no-store","X-Content-Type-Options":"nosniff"}});
  }
  const size=Number(request.headers.get("Content-Length")??0);
  if(size>27_000_000)return new Response("Evidence must be 25 MB or smaller.",{status:413});
  try{
    const form=await request.formData(), file=form.get("file");
    if(!(file instanceof File)||file.size<1||file.size>26214400)return new Response("Choose an image or PDF up to 25 MB.",{status:400});
    const bytes=Buffer.from(await file.arrayBuffer()), mime=detected(bytes);
    if(!mime)return new Response("Choose a supported image or PDF.",{status:415});
    const replace_id=searchParams.get("replace");
    if(replace_id&&!uuid.test(replace_id))return new Response("Invalid evidence reference.",{status:400});
    const begin=await client.rpc("inventory_evidence_begin",{org,target,filename:file.name,mime,size_bytes:file.size,replace_id});
    if(begin.error)return new Response(begin.error.message,{status:400});
    const uploaded=await bucket.upload(begin.data.path,bytes,{contentType:mime,upsert:false});
    if(uploaded.error)return new Response(uploaded.error.message,{status:400});
    const finished=await client.rpc("inventory_evidence_finish",{org,target:begin.data.id});
    if(finished.error)return new Response(finished.error.message,{status:400});
    return Response.json({id:begin.data.id});
  }catch{
    return new Response("Evidence could not be uploaded.",{status:400});
  }
}
