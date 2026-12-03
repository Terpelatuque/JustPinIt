import { invoke } from "@tauri-apps/api/core";
import { listen } from "@tauri-apps/api/event";
import { ACCENT_COLORS, KIND_ICON, type Note, type NoteKind } from "./types";

let notes: Note[] = [];
let activeFilter: "all" | NoteKind = "all";
let searchQuery = "";
let autostartEnabled = false;

const listEl = document.getElementById("notes-list")!;
const statusEl = document.getElementById("hub-status")!;
const searchEl = document.getElementById("search-input") as HTMLInputElement;
const filterEl = document.getElementById("filter-pills")!;
const guideDialog = document.getElementById("guide-dialog") as HTMLDialogElement;
const btnAutostart = document.getElementById("btn-autostart")!;

function renderAutostart() {
  btnAutostart.textContent = autostartEnabled ? "Startup: On" : "Startup: Off";
  btnAutostart.classList.toggle("active", autostartEnabled);
}

btnAutostart.addEventListener("click", async () => {
  autostartEnabled = await invoke<boolean>("set_autostart", { enabled: !autostartEnabled });
  renderAutostart();
});

listen<boolean>("autostart-changed", (e) => {
  autostartEnabled = e.payload;
  renderAutostart();
});

document.getElementById("btn-guide")!.addEventListener("click", () => guideDialog.showModal());
document.getElementById("btn-guide-close")!.addEventListener("click", () => guideDialog.close());
guideDialog.addEventListener("click", (e) => {
  if (e.target === guideDialog) guideDialog.close();
});

function escapeHtml(s: string): string {
  return s.replace(/[&<>"']/g, (c) =>
    ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c] ?? c
  );
}

function previewText(note: Note): string {
  if (!note.content.trim()) return "Empty — tap Show to edit";
  if (note.kind === "image" || note.kind === "video") {
    return note.content.split(/[\\/]/).pop() ?? note.content;
  }
  return note.content.replace(/\s+/g, " ").trim().slice(0, 64);
}

function cardToneClass(note: Note): string {
  if (!note.visible) return "";
  if (note.color === "lime") return "tone-lime";
  if (note.color === "violet") return "tone-violet";
  return "";
}

function render() {
  const activeCount = notes.filter((n) => n.visible).length;
  statusEl.innerHTML = `<span class="status-dot"></span><span>${activeCount} active · ${notes.length} total pins</span>`;

  const q = searchQuery.trim().toLowerCase();
  const filtered = notes.filter((n) => {
    if (activeFilter !== "all" && n.kind !== activeFilter) return false;
    if (!q) return true;
    return (
      n.title.toLowerCase().includes(q) ||
      n.content.toLowerCase().includes(q) ||
      n.kind.toLowerCase().includes(q)
    );
  });

  if (filtered.length === 0) {
    listEl.innerHTML = `<div class="empty-state">
      ${
        notes.length === 0
          ? "No pins yet.<br/>Tap <b>+ Pin</b> below or press <kbd>Ctrl+Shift+N</kbd>."
          : "No matching pins."
      }
    </div>`;
    return;
  }

  listEl.innerHTML = filtered
    .map((n) => {
      const accent = ACCENT_COLORS[n.color] ?? ACCENT_COLORS.lime;
      const w = Math.round(n.width);
      const h = Math.round(n.collapsed ? n.expandedHeight : n.height);
      const pct = Math.round(n.opacity * 100);
      return `
      <article class="note-card ${cardToneClass(n)}" style="--card-accent:${accent}" data-id="${escapeHtml(n.id)}">
        <div class="note-card-head">
          <div class="kind-orb" title="${n.kind}">${KIND_ICON[n.kind]}</div>
          <div class="badges">
            ${n.ghost ? `<span class="badge ghost">GHOST</span>` : ""}
            ${!n.visible ? `<span class="badge">HIDDEN</span>` : `<span class="badge">${n.kind}</span>`}
          </div>
        </div>
        <div>
          <div class="note-card-title">${escapeHtml(n.title || "Untitled")}</div>
          <div class="note-card-preview">${escapeHtml(previewText(n))}</div>
        </div>
        <div style="display:flex;flex-direction:column;gap:7px;">
          <div class="progress-row">
            <div class="progress-track"><div class="progress-fill" style="width:${pct}%"></div></div>
            <span class="note-meta">${w}×${h}</span>
          </div>
          <div class="note-btns">
            ${
              n.ghost
                ? `<button class="card-btn" data-action="unghost" data-id="${escapeHtml(n.id)}">Un-Ghost</button>`
                : `<button class="card-btn" data-action="${n.visible ? "hide" : "show"}" data-id="${escapeHtml(n.id)}">${n.visible ? "Hide" : "Show"}</button>`
            }
            <button class="card-btn" data-action="delete" data-id="${escapeHtml(n.id)}">Del</button>
          </div>
        </div>
      </article>`;
    })
    .join("");
}

async function refresh() {
  notes = await invoke<Note[]>("list_notes");
  render();
}

document.querySelectorAll<HTMLButtonElement>("[data-create]").forEach((btn) => {
  btn.addEventListener("click", async () => {
    const kind = btn.dataset.create as NoteKind;
    await invoke("create_note", { kind, content: "" });
  });
});

document.getElementById("dock-new")!.addEventListener("click", () => {
  invoke("create_note", { kind: "text", content: "" });
});

for (const id of ["btn-toggle-all", "dock-toggle"]) {
  document.getElementById(id)!.addEventListener("click", () => invoke("toggle_all_notes"));
}

for (const id of ["btn-toggle-ghost", "dock-ghost"]) {
  document.getElementById(id)!.addEventListener("click", () => invoke("toggle_ghost_all"));
}

searchEl.addEventListener("input", () => {
  searchQuery = searchEl.value;
  render();
});

filterEl.addEventListener("click", (e) => {
  const target = (e.target as HTMLElement).closest<HTMLButtonElement>("[data-filter]");
  if (!target) return;
  activeFilter = target.dataset.filter as "all" | NoteKind;
  filterEl.querySelectorAll(".pill").forEach((p) => p.classList.remove("active"));
  target.classList.add("active");
  render();
});

listEl.addEventListener("click", async (e) => {
  const btn = (e.target as HTMLElement).closest<HTMLButtonElement>("[data-action]");
  if (!btn) return;
  const id = btn.dataset.id!;
  const action = btn.dataset.action!;
  if (action === "show") {
    await invoke("show_note", { id });
  } else if (action === "hide") {
    await invoke("hide_note", { id });
  } else if (action === "delete") {
    await invoke("delete_note", { id });
  } else if (action === "unghost") {
    const note = notes.find((n) => n.id === id);
    if (note) {
      await invoke("update_note", { note: { ...note, ghost: false } });
    }
  }
});

listen("notes-changed", refresh);

(async () => {
  const [, auto] = await Promise.all([refresh(), invoke<boolean>("get_autostart")]);
  autostartEnabled = auto;
  renderAutostart();
  requestAnimationFrame(() => {
    invoke("hub_ready");
  });
})();
