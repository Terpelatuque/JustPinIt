import { convertFileSrc, invoke } from "@tauri-apps/api/core";
import { listen } from "@tauri-apps/api/event";
import { getCurrentWebview } from "@tauri-apps/api/webview";
import { getCurrentWindow } from "@tauri-apps/api/window";
import { open } from "@tauri-apps/plugin-dialog";
import { ACCENT_COLORS, detectKindFromPath, toEmbedUrl, type Note, type NoteKind } from "./types";

const noteId = new URLSearchParams(window.location.search).get("id") ?? "";
const appWindow = getCurrentWindow();

const shellEl = document.getElementById("note-shell")!;
const headerEl = document.getElementById("note-header")!;
const btnRevealBar = document.getElementById("btn-reveal-bar")!;
const titleInput = document.getElementById("title-input") as HTMLInputElement;
const kindSelect = document.getElementById("kind-select") as HTMLSelectElement;
const btnPin = document.getElementById("btn-pin")!;
const btnSize = document.getElementById("btn-size")!;
const btnStyle = document.getElementById("btn-style")!;
const btnChromeless = document.getElementById("btn-chromeless")!;
const btnCollapse = document.getElementById("btn-collapse")!;
const btnHide = document.getElementById("btn-hide")!;
const drawerSize = document.getElementById("drawer-size")!;
const drawerStyle = document.getElementById("drawer-style")!;
const inputW = document.getElementById("input-w") as HTMLInputElement;
const inputH = document.getElementById("input-h") as HTMLInputElement;
const lockRatioEl = document.getElementById("lock-ratio") as HTMLInputElement;
const opacitySlider = document.getElementById("opacity-slider") as HTMLInputElement;
const opacityLabel = document.getElementById("opacity-label")!;
const swatchesEl = document.getElementById("swatches")!;
const btnGhost = document.getElementById("btn-ghost")!;
const contentEl = document.getElementById("note-content")!;
const dropOverlay = document.getElementById("drop-overlay")!;

let note: Note | null = null;
let saveTimer: number | null = null;
let aspectRatio = 16 / 9;

function scheduleSave() {
  if (!note) return;
  if (saveTimer !== null) window.clearTimeout(saveTimer);
  saveTimer = window.setTimeout(async () => {
    if (!note) return;
    note = await invoke<Note>("update_note", { note });
  }, 220);
}

async function saveNow() {
  if (!note) return;
  if (saveTimer !== null) {
    window.clearTimeout(saveTimer);
    saveTimer = null;
  }
  note = await invoke<Note>("update_note", { note });
}

function renderSwatches() {
  swatchesEl.innerHTML = Object.entries(ACCENT_COLORS)
    .map(
      ([key, hex]) =>
        `<button class="swatch ${note?.color === key ? "active" : ""}" data-color="${key}" style="background:${hex}" title="${key}"></button>`
    )
    .join("");
}

function applyChrome() {
  if (!note) return;
  const accent = ACCENT_COLORS[note.color] ?? ACCENT_COLORS.lime;
  shellEl.style.setProperty("--note-accent", accent);
  shellEl.style.opacity = String(note.opacity);
  shellEl.classList.toggle("collapsed", note.collapsed && !note.chromeless);
  shellEl.classList.toggle("chromeless", !!note.chromeless);
  shellEl.classList.toggle("ghost-active", note.ghost);

  if (document.activeElement !== titleInput) titleInput.value = note.title;
  kindSelect.value = note.kind;
  btnPin.classList.toggle("active", note.alwaysOnTop);
  btnCollapse.textContent = note.collapsed ? "▸" : "▾";
  btnGhost.classList.toggle("btn-accent", note.ghost);

  const pct = Math.round(note.opacity * 100);
  opacitySlider.value = String(pct);
  opacityLabel.textContent = `${pct}%`;

  const effectiveH = note.collapsed ? note.expandedHeight : note.height;
  if (document.activeElement !== inputW) inputW.value = String(Math.round(note.width));
  if (document.activeElement !== inputH) inputH.value = String(Math.round(effectiveH));
  aspectRatio = note.width / Math.max(1, effectiveH);

  renderSwatches();
}

async function pickMedia(kind: "image" | "video") {
  const filters =
    kind === "image"
      ? [{ name: "Images", extensions: ["png", "jpg", "jpeg", "gif", "webp", "bmp", "svg", "avif"] }]
      : [{ name: "Videos", extensions: ["mp4", "webm", "mov", "mkv", "ogg", "m4v"] }];
  const selected = await open({ multiple: false, filters });
  if (typeof selected === "string" && note) {
    note.kind = kind;
    note.content = selected;
    if (/^(Sticky Note|Pinned Image|Pinned Video)$/i.test(note.title)) {
      note.title = selected.split(/[\\/]/).pop() ?? note.title;
    }
    await saveNow();
    renderContent();
    applyChrome();
  }
}

function renderContent(): HTMLImageElement | null {
  if (!note) return null;
  contentEl.innerHTML = "";
  contentEl.appendChild(dropOverlay);

  if (note.kind === "text" || note.kind === "code") {
    const ta = document.createElement("textarea");
    ta.className = `text-editor ${note.kind === "code" ? "code-mode" : ""}`;
    ta.placeholder =
      note.kind === "code"
        ? "// Paste or type code snippet..."
        : "Type a note, paste an image (Ctrl+V), or drop media...";
    ta.value = note.content;
    ta.spellcheck = note.kind === "text";
    ta.addEventListener("input", () => {
      if (!note) return;
      note.content = ta.value;
      scheduleSave();
    });
    if (note.kind === "code") {
      ta.addEventListener("keydown", (e) => {
        if (e.key === "Tab") {
          e.preventDefault();
          ta.setRangeText("  ", ta.selectionStart, ta.selectionEnd, "end");
          if (note) {
            note.content = ta.value;
            scheduleSave();
          }
        }
      });

      const copyBtn = document.createElement("button");
      copyBtn.className = "btn floating-copy";
      copyBtn.textContent = "Copy";
      copyBtn.addEventListener("click", async () => {
        await navigator.clipboard.writeText(ta.value);
        copyBtn.textContent = "Copied!";
        setTimeout(() => (copyBtn.textContent = "Copy"), 1100);
      });
      contentEl.appendChild(copyBtn);
    }
    contentEl.appendChild(ta);
    return null;
  }

  if (note.kind === "image") {
    const wrap = document.createElement("div");
    wrap.className = "media-wrap";
    wrap.setAttribute("data-tauri-drag-region", "");
    if (note.content) {
      const img = document.createElement("img");
      img.src = convertFileSrc(note.content);
      img.alt = note.title;
      img.draggable = false;
      img.style.pointerEvents = "none";
      wrap.appendChild(img);

      const replaceBtn = document.createElement("button");
      replaceBtn.className = "btn media-floating-btn";
      replaceBtn.textContent = "Replace";
      replaceBtn.addEventListener("click", () => pickMedia("image"));
      wrap.appendChild(replaceBtn);

      contentEl.appendChild(wrap);
      return img;
    } else {
      const ph = document.createElement("div");
      ph.className = "media-placeholder";
      ph.innerHTML = `<div>Drop an image, press <b>Ctrl+V</b>, or pick a file.</div>`;
      const pickBtn = document.createElement("button");
      pickBtn.className = "btn btn-accent";
      pickBtn.textContent = "Choose Image";
      pickBtn.addEventListener("click", () => pickMedia("image"));
      ph.appendChild(pickBtn);
      wrap.appendChild(ph);
      contentEl.appendChild(wrap);
      return null;
    }
  }

  if (note.kind === "video") {
    const wrap = document.createElement("div");
    wrap.className = "media-wrap";
    if (note.content) {
      const video = document.createElement("video");
      video.src = convertFileSrc(note.content);
      video.controls = true;
      video.loop = true;
      video.playsInline = true;
      wrap.appendChild(video);

      const bar = document.createElement("div");
      bar.className = "media-controls-bar";
      const left = document.createElement("div");
      left.style.display = "flex";
      left.style.gap = "6px";

      const loopBtn = document.createElement("button");
      loopBtn.className = "btn btn-accent";
      loopBtn.textContent = "Loop: ON";
      loopBtn.addEventListener("click", () => {
        video.loop = !video.loop;
        loopBtn.textContent = video.loop ? "Loop: ON" : "Loop: OFF";
        loopBtn.classList.toggle("btn-accent", video.loop);
      });

      const muteBtn = document.createElement("button");
      muteBtn.className = "btn";
      muteBtn.textContent = "Mute";
      muteBtn.addEventListener("click", () => {
        video.muted = !video.muted;
        muteBtn.textContent = video.muted ? "Muted" : "Mute";
        muteBtn.classList.toggle("btn-accent", video.muted);
      });

      const replaceBtn = document.createElement("button");
      replaceBtn.className = "btn";
      replaceBtn.textContent = "Replace";
      replaceBtn.addEventListener("click", () => pickMedia("video"));

      left.append(loopBtn, muteBtn);
      bar.append(left, replaceBtn);
      contentEl.appendChild(wrap);
      contentEl.appendChild(bar);
    } else {
      const ph = document.createElement("div");
      ph.className = "media-placeholder";
      ph.innerHTML = `<div>Drop a local video (MP4, WebM, MOV) or pick one.</div>`;
      const pickBtn = document.createElement("button");
      pickBtn.className = "btn btn-accent";
      pickBtn.textContent = "Choose Video";
      pickBtn.addEventListener("click", () => pickMedia("video"));
      ph.appendChild(pickBtn);
      wrap.appendChild(ph);
      contentEl.appendChild(wrap);
    }
    return null;
  }

  if (note.kind === "embed") {
    const bar = document.createElement("div");
    bar.className = "embed-bar";
    const urlInput = document.createElement("input");
    urlInput.className = "embed-url-input";
    urlInput.placeholder = "Paste YouTube or website URL...";
    urlInput.value = note.content;
    const goBtn = document.createElement("button");
    goBtn.className = "btn btn-accent";
    goBtn.textContent = "Load";

    const loadUrl = async () => {
      if (!note) return;
      note.content = urlInput.value.trim();
      await saveNow();
      renderContent();
    };
    goBtn.addEventListener("click", loadUrl);
    urlInput.addEventListener("keydown", (e) => {
      if (e.key === "Enter") loadUrl();
    });

    bar.append(urlInput, goBtn);
    contentEl.appendChild(bar);

    if (note.content) {
      const iframe = document.createElement("iframe");
      iframe.className = "embed-frame";
      iframe.src = toEmbedUrl(note.content);
      iframe.allow = "accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture";
      iframe.allowFullscreen = true;
      contentEl.appendChild(iframe);
    } else {
      const ph = document.createElement("div");
      ph.className = "media-placeholder";
      ph.style.margin = "auto";
      ph.textContent = "Paste a YouTube link or URL above and press Enter.";
      contentEl.appendChild(ph);
    }
  }
  return null;
}

// ---------- Controls ----------
titleInput.addEventListener("input", () => {
  if (!note) return;
  note.title = titleInput.value;
  scheduleSave();
});

kindSelect.addEventListener("change", async () => {
  if (!note) return;
  const nextKind = kindSelect.value as NoteKind;
  if ((note.kind === "image" || note.kind === "video") && nextKind !== note.kind) {
    note.content = "";
  }
  note.kind = nextKind;
  await saveNow();
  renderContent();
  applyChrome();
});

btnPin.addEventListener("click", async () => {
  if (!note) return;
  note.alwaysOnTop = !note.alwaysOnTop;
  await saveNow();
  applyChrome();
});

btnSize.addEventListener("click", () => {
  drawerStyle.classList.remove("open");
  drawerSize.classList.toggle("open");
});

btnStyle.addEventListener("click", () => {
  drawerSize.classList.remove("open");
  drawerStyle.classList.toggle("open");
});

async function setChromeless(active: boolean) {
  if (!note) return;
  note.chromeless = active;
  if (active && note.collapsed) {
    note.collapsed = false;
    note.height = note.expandedHeight;
  }
  drawerSize.classList.remove("open");
  drawerStyle.classList.remove("open");
  await saveNow();
  applyChrome();
}

btnChromeless.addEventListener("click", () => setChromeless(true));
btnRevealBar.addEventListener("click", () => setChromeless(false));

async function toggleCollapse() {
  if (!note) return;
  if (!note.collapsed) {
    note.expandedHeight = Math.max(note.height, 140);
    note.collapsed = true;
    note.chromeless = false;
  } else {
    note.collapsed = false;
    note.height = note.expandedHeight;
  }
  drawerSize.classList.remove("open");
  drawerStyle.classList.remove("open");
  await saveNow();
  applyChrome();
}

btnCollapse.addEventListener("click", toggleCollapse);
headerEl.addEventListener("dblclick", (e) => {
  if ((e.target as HTMLElement).closest("input, select, button")) return;
  toggleCollapse();
});

btnHide.addEventListener("click", () => {
  if (!note) return;
  invoke("hide_note", { id: note.id });
});

inputW.addEventListener("input", () => {
  if (!lockRatioEl.checked) return;
  const w = Number(inputW.value);
  if (w > 0 && aspectRatio > 0) inputH.value = String(Math.round(w / aspectRatio));
});

inputH.addEventListener("input", () => {
  if (!lockRatioEl.checked) return;
  const h = Number(inputH.value);
  if (h > 0 && aspectRatio > 0) inputW.value = String(Math.round(h * aspectRatio));
});

async function applyExactSize(w: number, h: number) {
  if (!note || !Number.isFinite(w) || !Number.isFinite(h)) return;
  note = await invoke<Note>("set_note_exact_size", { id: note.id, width: w, height: h });
  applyChrome();
}

document.getElementById("btn-apply-size")!.addEventListener("click", () => {
  applyExactSize(Number(inputW.value), Number(inputH.value));
});

document.querySelectorAll<HTMLButtonElement>(".preset-size").forEach((btn) => {
  btn.addEventListener("click", () => {
    const w = Number(btn.dataset.w);
    const h = Number(btn.dataset.h);
    inputW.value = String(w);
    inputH.value = String(h);
    applyExactSize(w, h);
  });
});

opacitySlider.addEventListener("input", () => {
  if (!note) return;
  const val = Number(opacitySlider.value) / 100;
  note.opacity = val;
  shellEl.style.opacity = String(val);
  opacityLabel.textContent = `${opacitySlider.value}%`;
  scheduleSave();
});

swatchesEl.addEventListener("click", async (e) => {
  const btn = (e.target as HTMLElement).closest<HTMLButtonElement>("[data-color]");
  if (!btn || !note) return;
  note.color = btn.dataset.color!;
  await saveNow();
  applyChrome();
});

btnGhost.addEventListener("click", async () => {
  if (!note) return;
  note.ghost = !note.ghost;
  drawerStyle.classList.remove("open");
  await saveNow();
  applyChrome();
});

// ---------- Clipboard Quick Paste ----------
window.addEventListener("paste", async (e) => {
  if (!note || !e.clipboardData) return;
  const imgItem = Array.from(e.clipboardData.items).find((it) => it.type.startsWith("image/"));
  if (!imgItem) return;

  e.preventDefault();
  const file = imgItem.getAsFile();
  if (!file) return;

  const ext = imgItem.type.split("/")[1]?.replace("jpeg", "jpg") || "png";
  const reader = new FileReader();
  reader.onload = async () => {
    if (!note || typeof reader.result !== "string") return;
    const base64 = reader.result.split(",")[1];
    if (!base64) return;
    const savedPath = await invoke<string>("save_pasted_image", { base64Data: base64, ext });
    note.kind = "image";
    note.content = savedPath;
    if (note.title === "Sticky Note") note.title = "Pasted Image";
    await saveNow();
    renderContent();
    applyChrome();
  };
  reader.readAsDataURL(file);
});

// ---------- Drag & Drop ----------
getCurrentWebview().onDragDropEvent(async (event) => {
  if (event.payload.type === "over") {
    dropOverlay.classList.add("active");
  } else if (event.payload.type === "leave") {
    dropOverlay.classList.remove("active");
  } else if (event.payload.type === "drop") {
    dropOverlay.classList.remove("active");
    const firstPath = event.payload.paths[0];
    if (!firstPath || !note) return;
    const detected = detectKindFromPath(firstPath);
    if (!detected) return;
    note.kind = detected;
    note.content = firstPath;
    note.title = firstPath.split(/[\\/]/).pop() ?? note.title;
    await saveNow();
    renderContent();
    applyChrome();
  }
});

listen<Note>("note-updated", (event) => {
  if (!event.payload || event.payload.id !== noteId) return;
  const kindChanged = note?.kind !== event.payload.kind;
  note = event.payload;
  applyChrome();
  if (kindChanged) renderContent();
});

// Init: render first, decode image if present, THEN reveal native window (zero white flash)
(async () => {
  note = await invoke<Note | null>("get_note", { id: noteId });
  if (!note) return;
  applyChrome();
  const img = renderContent();
  if (img) {
    await Promise.race([
      img.decode().catch(() => {}),
      new Promise((r) => setTimeout(r, 120)),
    ]);
  }
  requestAnimationFrame(() => {
    appWindow.show();
  });
})();
