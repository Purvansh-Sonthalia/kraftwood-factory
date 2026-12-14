function isNativeCapacitor(): boolean {
  if (typeof window === "undefined") return false;
  const cap = (
    window as Window & { Capacitor?: { isNativePlatform?: () => boolean } }
  ).Capacitor;
  return Boolean(cap?.isNativePlatform?.());
}

async function captureViaCameraPlugin(): Promise<Blob> {
  const { Camera, CameraResultType, CameraSource } =
    await import("@capacitor/camera");
  const current = await Camera.checkPermissions();
  if (current.camera !== "granted") {
    const requested = await Camera.requestPermissions({
      permissions: ["camera"],
    });
    if (requested.camera !== "granted") {
      throw new Error("Camera permission is required to take diagram photos.");
    }
  }
  const photo = await Camera.getPhoto({
    source: CameraSource.Camera,
    resultType: CameraResultType.Uri,
    quality: 95,
    allowEditing: false,
    correctOrientation: true,
    saveToGallery: false,
  });
  if (!photo.webPath) {
    throw new Error("Could not read captured photo.");
  }
  const response = await fetch(photo.webPath);
  const blob = await response.blob();
  if (!blob.type.startsWith("image/")) {
    return new Blob([blob], { type: "image/jpeg" });
  }
  return blob;
}

function hasImageCapture(): boolean {
  return typeof ImageCapture !== "undefined";
}

function ensureJpegBlob(blob: Blob): Blob {
  if (blob.type === "image/jpeg" || blob.type === "image/jpg") {
    return blob;
  }
  if (blob.type.startsWith("image/")) {
    return blob;
  }
  return new Blob([blob], { type: "image/jpeg" });
}

type CameraFacing = "environment" | "user";

type CameraTarget =
  | { kind: "facing"; facing: CameraFacing }
  | { kind: "device"; deviceId: string };

function isMobileLikeDevice(): boolean {
  if (typeof navigator === "undefined") return false;
  return /android|iphone|ipad|ipod|mobile/i.test(navigator.userAgent);
}

function mapCameraError(err: unknown, switching: boolean): string {
  const raw =
    err instanceof Error
      ? err.message
      : typeof err === "object" && err && "message" in err
        ? String((err as { message: unknown }).message)
        : "";
  const lower = raw.toLowerCase();
  if (
    lower.includes("could not start video source") ||
    lower.includes("failed to allocate")
  ) {
    return switching
      ? "Camera is busy. Wait a moment and try Switch camera again."
      : "Could not open the camera. Close other apps that might be using it and try again.";
  }
  if (err instanceof Error && err.name === "NotFoundError")
    return "No camera found on this device.";
  if (lower.includes("notallowed") || lower.includes("permission")) {
    return "Camera permission is required.";
  }
  if (lower.includes("notfound") || lower.includes("devicesnotfound")) {
    return switching
      ? "This camera is not available on your device."
      : "No camera found on this device.";
  }
  return (
    raw || (switching ? "Could not switch camera." : "Could not open camera.")
  );
}

const CAMERA_HANDOFF_MS = 200;

async function getUserMediaWithFallbacks(
  constraints: MediaStreamConstraints[],
): Promise<MediaStream> {
  let lastError: unknown;
  for (const constraint of constraints) {
    try {
      return await navigator.mediaDevices.getUserMedia(constraint);
    } catch (err) {
      if (
        err instanceof Error &&
        [
          "NotAllowedError",
          "SecurityError",
          "NotFoundError",
          "NotReadableError",
        ].includes(err.name)
      )
        throw err;
      lastError = err;
    }
  }
  throw lastError instanceof Error
    ? lastError
    : new Error("Could not open camera.");
}

async function openMediaStreamForFacing(
  facing: CameraFacing,
  forSwitch: boolean,
): Promise<MediaStream> {
  const constraints: MediaStreamConstraints[] = [
    { video: { facingMode: { ideal: facing } }, audio: false },
    { video: { facingMode: facing }, audio: false },
  ];
  if (!forSwitch) {
    constraints.unshift({
      video: {
        facingMode: { ideal: facing },
        width: { ideal: 1920 },
        height: { ideal: 1080 },
      },
      audio: false,
    });
  }
  constraints.push({ video: { facingMode: { exact: facing } }, audio: false });
  if (!forSwitch) {
    constraints.push({ video: true, audio: false });
  }
  return getUserMediaWithFallbacks(constraints);
}

async function openMediaStreamForTarget(
  target: CameraTarget,
  forSwitch: boolean,
): Promise<MediaStream> {
  if (target.kind === "device") {
    return openMediaStreamForDevice(target.deviceId, forSwitch);
  }
  return openMediaStreamForFacing(target.facing, forSwitch);
}

async function buildCameraSwitchTargets(): Promise<CameraTarget[]> {
  if (isMobileLikeDevice()) {
    return [
      { kind: "facing", facing: "environment" },
      { kind: "facing", facing: "user" },
    ];
  }
  if (!navigator.mediaDevices?.enumerateDevices) {
    return [
      { kind: "facing", facing: "environment" },
      { kind: "facing", facing: "user" },
    ];
  }
  const devices = (await navigator.mediaDevices.enumerateDevices()).filter(
    (d) => d.kind === "videoinput" && d.deviceId,
  );
  const uniqueIds = [...new Set(devices.map((d) => d.deviceId))];
  if (uniqueIds.length >= 2) {
    return uniqueIds.map((deviceId) => ({ kind: "device", deviceId }));
  }
  return [
    { kind: "facing", facing: "environment" },
    { kind: "facing", facing: "user" },
  ];
}

function activeCameraTargetIndex(
  targets: CameraTarget[],
  current: MediaStream,
): number {
  const track = current.getVideoTracks()[0];
  const settings = track?.getSettings();
  const deviceId = settings?.deviceId;
  const facing =
    settings?.facingMode === "user" || settings?.facingMode === "environment"
      ? settings.facingMode
      : undefined;

  for (let i = 0; i < targets.length; i++) {
    const target = targets[i]!;
    if (target.kind === "device" && deviceId && target.deviceId === deviceId) {
      return i;
    }
    if (target.kind === "facing" && facing && target.facing === facing) {
      return i;
    }
  }
  return 0;
}

async function openMediaStreamForDevice(
  deviceId: string,
  forSwitch: boolean,
): Promise<MediaStream> {
  const constraints: MediaStreamConstraints[] = [
    { video: { deviceId: { ideal: deviceId } }, audio: false },
    { video: { deviceId: { exact: deviceId } }, audio: false },
  ];
  if (!forSwitch) {
    constraints.unshift({
      video: {
        deviceId: { ideal: deviceId },
        width: { ideal: 1920 },
        height: { ideal: 1080 },
      },
      audio: false,
    });
  }
  return getUserMediaWithFallbacks(constraints);
}

async function takeStillFromStream(
  stream: MediaStream,
  video: HTMLVideoElement,
): Promise<Blob> {
  const track = stream.getVideoTracks()[0];
  if (track && hasImageCapture()) {
    try {
      const capture = new ImageCapture(track);
      const photo = await capture.takePhoto({
        imageWidth: 1920,
        imageHeight: 1080,
      });
      return ensureJpegBlob(photo);
    } catch {
      /* fall back to preview frame */
    }
  }

  const w = video.videoWidth;
  const h = video.videoHeight;
  if (!w || !h) {
    throw new Error("Could not capture photo.");
  }
  const canvas = document.createElement("canvas");
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext("2d");
  if (!ctx) {
    throw new Error("Could not capture photo.");
  }
  ctx.drawImage(video, 0, 0, w, h);
  return new Promise((resolve, reject) => {
    canvas.toBlob(
      (blob) => {
        if (!blob) {
          reject(new Error("Could not encode photo."));
          return;
        }
        resolve(blob);
      },
      "image/jpeg",
      0.92,
    );
  });
}

/** Full-screen preview + shutter (mobile/desktop browser only; not Capacitor native). */
function captureViaWebCamera(signal: AbortSignal): Promise<Blob> {
  return new Promise((resolve, reject) => {
    if (!navigator.mediaDevices?.getUserMedia) {
      reject(new Error("Camera is not available in this browser."));
      return;
    }

    const overlay = document.createElement("dialog");
    overlay.setAttribute("aria-label", "Diagram camera");
    overlay.setAttribute("role", "dialog");
    overlay.setAttribute("aria-modal", "true");
    overlay.className =
      "fixed inset-0 m-0 h-dvh w-screen max-h-none max-w-none flex flex-col bg-black text-white pb-[max(1rem,env(safe-area-inset-bottom))] pt-[max(1rem,env(safe-area-inset-top))]";

    const video = document.createElement("video");
    video.playsInline = true;
    video.autoplay = true;
    video.muted = true;
    video.className = "min-h-0 flex-1 w-full object-contain";

    const bar = document.createElement("div");
    bar.className = "flex shrink-0 items-center justify-center gap-2 px-4 py-4";

    const cancelBtn = document.createElement("button");
    cancelBtn.type = "button";
    cancelBtn.textContent = "Cancel";
    cancelBtn.className =
      "min-h-12 min-w-0 flex-1 rounded-lg border border-white/40 bg-white/10 px-3 text-base font-medium";

    const switchBtn = document.createElement("button");
    switchBtn.type = "button";
    switchBtn.textContent = "Switch camera";
    switchBtn.className =
      "min-h-12 min-w-0 flex-1 rounded-lg border border-white/40 bg-white/10 px-3 text-sm font-medium sm:text-base";

    const hint = document.createElement("p");
    hint.className =
      "shrink-0 px-4 pb-1 text-center text-xs text-white/80 empty:hidden";
    hint.setAttribute("role", "status");
    hint.setAttribute("aria-live", "polite");

    const captureBtn = document.createElement("button");
    captureBtn.type = "button";
    captureBtn.textContent = "Capture";
    captureBtn.className =
      "min-h-12 min-w-0 flex-1 rounded-lg bg-white px-3 text-base font-semibold text-slate-900";

    bar.append(cancelBtn, switchBtn, captureBtn);
    overlay.append(video, hint, bar);
    document.body.append(overlay);
    overlay.showModal();
    switchBtn.disabled = captureBtn.disabled = true;
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";

    let stream: MediaStream | null = null;
    let switchTargets: CameraTarget[] = [];
    let targetIndex = 0;
    let switching = false;

    function releaseStream() {
      video.srcObject = null;
      if (stream) {
        for (const track of stream.getTracks()) {
          track.stop();
        }
        stream = null;
      }
    }

    async function waitForCameraHandoff() {
      await new Promise<void>((resolve) => {
        window.setTimeout(resolve, CAMERA_HANDOFF_MS);
      });
    }

    async function attachStream(next: MediaStream) {
      if (!overlay.open) {
        next.getTracks().forEach((track) => track.stop());
        return;
      }
      stream = next;
      video.srcObject = stream;
      await video.play();
    }

    async function openTarget(target: CameraTarget, forSwitch: boolean) {
      releaseStream();
      await waitForCameraHandoff();
      if (!overlay.open) return;
      const next = await openMediaStreamForTarget(target, forSwitch);
      await attachStream(next);
    }

    async function refreshSwitchTargets() {
      switchTargets = await buildCameraSwitchTargets();
      if (stream) {
        targetIndex = activeCameraTargetIndex(switchTargets, stream);
      }
      switchBtn.hidden = switchTargets.length < 2;
    }

    async function switchCamera() {
      if (switching || !stream || switchTargets.length < 2) return;
      switching = true;
      switchBtn.disabled = true;
      captureBtn.disabled = true;
      hint.textContent = "";
      const previousIndex = targetIndex;
      try {
        await refreshSwitchTargets();
        const nextIndex = (targetIndex + 1) % switchTargets.length;
        const target = switchTargets[nextIndex]!;
        await openTarget(target, true);
        targetIndex = activeCameraTargetIndex(switchTargets, stream!);
        hint.textContent = "";
      } catch (err) {
        try {
          const restore = switchTargets[previousIndex] ?? switchTargets[0];
          if (restore) {
            await openTarget(restore, true);
            targetIndex = activeCameraTargetIndex(switchTargets, stream!);
          }
        } catch {
          /* preview lost */
        }
        hint.textContent = mapCameraError(err, true);
      } finally {
        switching = false;
        switchBtn.disabled = switchTargets.length < 2;
        captureBtn.disabled = false;
      }
    }

    function cleanup() {
      if (!overlay.open) return;
      window.removeEventListener("pagehide", cancel);
      signal.removeEventListener("abort", cancel);
      overlay.close();
      document.body.style.overflow = prevOverflow;
      overlay.remove();
      releaseStream();
    }

    function cancel() {
      cleanup();
      reject(new DOMException("Capture cancelled.", "AbortError"));
    }
    cancelBtn.addEventListener("click", cancel);
    overlay.addEventListener("cancel", (e) => {
      e.preventDefault();
      cancel();
    });
    signal.addEventListener("abort", cancel);
    window.addEventListener("pagehide", cancel);

    switchBtn.addEventListener("click", () => {
      void switchCamera();
    });

    void (async () => {
      try {
        await openTarget({ kind: "facing", facing: "environment" }, false);
        await refreshSwitchTargets();

        captureBtn.disabled = false;
        switchBtn.disabled = switchTargets.length < 2;
        captureBtn.addEventListener("click", () => {
          if (!stream) {
            return;
          }
          captureBtn.disabled = true;
          void (async () => {
            try {
              const blob = await takeStillFromStream(stream, video);
              cleanup();
              resolve(blob);
            } catch (err) {
              captureBtn.disabled = false;
              cleanup();
              reject(
                err instanceof Error
                  ? err
                  : new Error("Could not capture photo."),
              );
            }
          })();
        });
      } catch (err) {
        cleanup();
        reject(new Error(mapCameraError(err, false)));
      }
    })();
  });
}

/** Live camera capture only (no gallery / file picker). */
export async function captureDiagramPhoto(signal: AbortSignal): Promise<Blob> {
  if (isNativeCapacitor()) {
    return captureViaCameraPlugin();
  }
  if (!window.isSecureContext)
    throw new Error("Camera access requires HTTPS or localhost.");
  if (navigator.mediaDevices) {
    return captureViaWebCamera(signal);
  }
  throw new Error("Camera is not available in this browser.");
}
