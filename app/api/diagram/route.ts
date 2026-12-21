import { createClient } from "@supabase/supabase-js";
import { getPublicEnv } from "@/lib/env";
import sharp from "sharp";
import { createCanvas } from "@napi-rs/canvas";

async function render(
  bytes: Buffer,
  page: number,
  save?: (page: number, bytes: Buffer) => Promise<void>,
) {
  if (bytes.subarray(0, 5).toString() === "%PDF-") {
    const pdf = await import("pdfjs-dist/legacy/build/pdf.mjs");
    const task = pdf.getDocument({
      data: new Uint8Array(bytes),
      useSystemFonts: true,
      maxImageSize: 20000000,
    });
    try {
      const doc = await task.promise;
      if (doc.numPages > 100) throw Error("Too many pages");
      async function renderPage(n: number) {
        const sheet = await doc.getPage(n);
        const size = sheet.getViewport({ scale: 1 });
        const viewport = sheet.getViewport({
          scale: 2400 / Math.max(size.width, size.height),
        });
        const canvas = createCanvas(
          Math.ceil(viewport.width),
          Math.ceil(viewport.height),
        );
        await sheet.render({
          canvas: canvas as unknown as HTMLCanvasElement,
          viewport,
        }).promise;
        sheet.cleanup();
        return canvas.toBuffer("image/jpeg", 90);
      }
      const data = await renderPage(page);
      if (save) {
        await save(page, data);
        for (let n = 2; n <= doc.numPages; n++)
          await save(n, await renderPage(n));
      }
      return {
        mime: "application/pdf",
        pages: doc.numPages,
        data,
      };
    } finally {
      await task.destroy();
    }
  }
  const image = sharp(bytes, { limitInputPixels: 48000000, failOn: "error" });
  const { format } = await image.metadata();
  if (!["jpeg", "png", "webp", "heif"].includes(format ?? ""))
    throw Error("Unsupported image");
  const data = await image
    .rotate()
    .resize({
      width: 3200,
      height: 3200,
      fit: "inside",
      withoutEnlargement: true,
    })
    .flatten({ background: "white" })
    .jpeg({ quality: 92 })
    .toBuffer();
  if (save) await save(1, data);
  return {
    mime: "image/" + (format === "heif" ? "heic" : format),
    pages: 1,
    data,
  };
}

/** Render private pages under the signed-in user's own Storage policies. */
export async function POST(req: Request) {
  const { supabaseUrl, supabaseAnonKey } = getPublicEnv();
  const authorization = req.headers.get("authorization");
  if (!authorization) return new Response("Sign in required.", { status: 401 });
  const client = createClient(supabaseUrl, supabaseAnonKey, {
    auth: { persistSession: false, autoRefreshToken: false },
    global: { headers: { Authorization: authorization } },
  });
  const bucket = client.storage.from("factory-private");
  const query = new URL(req.url).searchParams;
  const org = query.get("org"),
    target = query.get("id"),
    file_key = query.get("prepare");
  const uuid = /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/;
  if (!org || !target || !uuid.test(org) || !uuid.test(target))
    return new Response("Invalid request", { status: 400 });
  async function prepare(target: string, file_key: string) {
    if (!uuid.test(file_key))
      return new Response("Invalid file", { status: 400 });
    const params = { org, target, file_key };
    const { data: slot, error } = await client.rpc(
      "factory_begin_diagram",
      params,
    );
    if (error || !slot?.stored)
      return new Response("Upload unavailable. Retry the upload.", {
        status: 403,
      });
    if (slot.verified) return Response.json(slot.verified);
    const original = await bucket.download(slot.path);
    if (!original.data) throw Error("Cannot read original");
    const preview = await render(
      Buffer.from(await original.data.arrayBuffer()),
      1,
      async (n, bytes) => {
        const { error } = await bucket.upload(
          slot.path + "/preview/" + n + ".jpg",
          bytes,
          { contentType: "image/jpeg", upsert: false },
        );
        if (error && String(error.statusCode) !== "409") throw error;
      },
    );
    const finished = await client.rpc("factory_finish_diagram", {
      ...params,
      page_count: preview.pages,
    });
    if (finished.error)
      return new Response(finished.error.message, { status: 422 });
    return Response.json(finished.data);
  }
  try {
    if (file_key) return await prepare(target, file_key);
    if (query.has("recycle")) {
      const { data, error } = await client.rpc("factory_recycle_preview", { org, target });
      if (error || !data?.file) return new Response("Recycle bin attachment unavailable.", { status: 403 });
      const page_no = Number(query.get("page") || 1);
      if (!Number.isInteger(page_no) || page_no < 1 || page_no > 100)
        return new Response("Invalid page.", { status: 400 });
      let bytes: Buffer;
      let pages = Number(data.pages) || 1;
      if (data.mime === "application/pdf") {
        if (data.pages) {
          if (page_no > pages) return new Response("PDF page unavailable.", { status: 404 });
          const page = await bucket.download(org + "/" + data.file + "/preview/" + page_no + ".jpg");
          if (!page.data) return new Response("PDF page unavailable.", { status: 404 });
          bytes = Buffer.from(await page.data.arrayBuffer());
        } else {
          const object = await bucket.download(org + "/" + data.file);
          if (!object.data) return new Response("Original unavailable.", { status: 404 });
          const rendered = await render(Buffer.from(await object.data.arrayBuffer()), page_no);
          bytes = rendered.data;
          pages = rendered.pages;
        }
      } else {
        if (page_no !== 1) return new Response("Invalid page.", { status: 400 });
        const object = await bucket.download(org + "/" + data.file);
        if (!object.data) return new Response("Original unavailable.", { status: 404 });
        bytes = Buffer.from(await object.data.arrayBuffer());
      }
      const rendered = data.mime === "application/pdf" && query.has("thumb")
        ? await sharp(bytes).resize(320, 240, { fit: "inside" }).jpeg().toBuffer()
        : bytes;
      return new Response(new Uint8Array(rendered), {
        headers: {
          "Content-Type": data.mime === "application/pdf" && query.has("thumb") ? "image/jpeg" : data.mime === "application/pdf" ? "image/jpeg" : data.mime,
          "Cache-Control": "private, no-store",
          "X-Pages": String(pages),
        },
      });
    }
    if (query.has("download")) {
      const { data, error } = await client.rpc("factory_diagram_download", { org, target });
      if (error || !data?.file) return new Response("Attachment unavailable.", { status: 403 });
      const { data: original } = await bucket.download(org + "/" + data.file);
      if (!original) return new Response("Original unavailable.", { status: 404 });
      const filename = String(data.name || "diagram").replace(/[\\/\u0000-\u001f\u007f]/g, "_");
      const encodedName = encodeURIComponent(filename).replace(/['()*]/g, (c) =>
        "%" + c.charCodeAt(0).toString(16).toUpperCase(),
      );
      return new Response(original, {
        headers: {
          "Content-Type": data.mime,
          "Content-Disposition": "attachment; filename*=UTF-8''" + encodedName,
          "Cache-Control": "private, no-store",
          "X-Content-Type-Options": "nosniff",
        },
      });
    }
    const page_no = Number(query.get("page") || 1),
      thumbnail = query.has("thumb");
    const { data, error } = await client.rpc("factory_diagram_preview", {
      org,
      target,
      page_no,
      thumbnail,
    });
    if (error || !data?.file)
      return new Response("Attachment unavailable.", { status: 403 });
    // Older uploads predate the private JPEG pages. Backfill on the first manager view.
    if (!data.pages && data.can_prepare) {
      await prepare(data.item, data.file).catch(() => undefined);
    }
    const path = org + "/" + data.file;
    const object = await bucket.download(
      data.pages ? path + "/preview/" + page_no + ".jpg" : path,
    );
    if (!object.data)
      return new Response(
        data.pages
          ? "Preview unavailable."
          : "Ask a manager to open this older attachment once to prepare the preview.",
        { status: 403 },
      );
    const bytes = Buffer.from(await object.data.arrayBuffer());
    const preview = data.pages
      ? { data: bytes, pages: data.pages }
      : await render(bytes, page_no);
    const rendered = thumbnail
      ? await sharp(preview.data)
          .resize(160, 120, { fit: "inside" })
          .jpeg()
          .toBuffer()
      : preview.data;
    return new Response(new Uint8Array(rendered), {
      headers: {
        "Content-Type": "image/jpeg",
        "Cache-Control": "private, no-store",
        "X-Pages": String(preview.pages),
      },
    });
  } catch {
    return new Response(
      "Unable to prepare this file. Check the image or PDF (100 pages maximum) and retry.",
      { status: 422 },
    );
  }
}
