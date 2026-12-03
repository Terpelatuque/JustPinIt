export type NoteKind = "text" | "code" | "image" | "video" | "embed";

export interface Note {
  id: string;
  title: string;
  kind: NoteKind;
  content: string;
  x: number;
  y: number;
  width: number;
  height: number;
  expandedHeight: number;
  alwaysOnTop: boolean;
  opacity: number;
  ghost: boolean;
  collapsed: boolean;
  chromeless: boolean;
  visible: boolean;
  color: string;
  updatedAt: number;
}

export const ACCENT_COLORS: Record<string, string> = {
  lime: "#C8F560",
  violet: "#8B7CFF",
  ice: "#7CE8DC",
  rose: "#F28BA8",
  sand: "#E8C67A",
  zinc: "#9A9AA6",
};

export const KIND_ICON: Record<NoteKind, string> = {
  text: "¶",
  code: "</>",
  image: "▣",
  video: "▶",
  embed: "↗",
};

const IMAGE_EXTS = new Set(["png", "jpg", "jpeg", "gif", "webp", "bmp", "svg", "avif"]);
const VIDEO_EXTS = new Set(["mp4", "webm", "mov", "mkv", "ogg", "m4v"]);

export function detectKindFromPath(path: string): NoteKind | null {
  const ext = path.split(".").pop()?.toLowerCase() ?? "";
  if (IMAGE_EXTS.has(ext)) return "image";
  if (VIDEO_EXTS.has(ext)) return "video";
  return null;
}

export function toEmbedUrl(raw: string): string {
  const trimmed = raw.trim();
  if (!trimmed) return "";
  const withProto = /^https?:\/\//i.test(trimmed) ? trimmed : `https://${trimmed}`;
  try {
    const u = new URL(withProto);
    const host = u.hostname.replace(/^www\./, "");
    if (host === "youtu.be") {
      const id = u.pathname.slice(1).split("/")[0];
      if (id) return `https://www.youtube.com/embed/${id}`;
    }
    if (host === "youtube.com" || host === "m.youtube.com") {
      if (u.pathname === "/watch") {
        const id = u.searchParams.get("v");
        if (id) return `https://www.youtube.com/embed/${id}`;
      }
      if (u.pathname.startsWith("/shorts/")) {
        const id = u.pathname.split("/")[2];
        if (id) return `https://www.youtube.com/embed/${id}`;
      }
    }
    return withProto;
  } catch {
    return trimmed;
  }
}
