use serde::{Deserialize, Serialize};
use std::fs;
use std::path::PathBuf;
use std::time::{SystemTime, UNIX_EPOCH};

pub const COLLAPSED_HEIGHT: f64 = 38.0;

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "lowercase")]
pub enum NoteKind {
    Text,
    Code,
    Image,
    Video,
    Embed,
}

impl Default for NoteKind {
    fn default() -> Self {
        Self::Text
    }
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct Note {
    pub id: String,
    pub title: String,
    pub kind: NoteKind,
    pub content: String,
    pub x: i32,
    pub y: i32,
    pub width: f64,
    pub height: f64,
    pub expanded_height: f64,
    pub always_on_top: bool,
    pub opacity: f64,
    pub ghost: bool,
    pub collapsed: bool,
    #[serde(default)]
    pub chromeless: bool,
    pub visible: bool,
    pub color: String,
    pub updated_at: u64,
}

pub fn now_ms() -> u64 {
    SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .map(|d| d.as_millis() as u64)
        .unwrap_or(0)
}

pub struct NotesStore {
    pub path: PathBuf,
    pub media_dir: PathBuf,
    pub notes: Vec<Note>,
    next_seq: u64,
}

impl NotesStore {
    pub fn load(app_data_dir: PathBuf) -> Self {
        let path = app_data_dir.join("notes.json");
        let media_dir = app_data_dir.join("media");
        let _ = fs::create_dir_all(&media_dir);

        let notes: Vec<Note> = fs::read_to_string(&path)
            .ok()
            .and_then(|raw| serde_json::from_str(&raw).ok())
            .unwrap_or_default();

        Self {
            path,
            media_dir,
            notes,
            next_seq: 1,
        }
    }

    pub fn save(&self) -> Result<(), String> {
        if let Some(parent) = self.path.parent() {
            fs::create_dir_all(parent).map_err(|e| e.to_string())?;
        }
        let json = serde_json::to_string_pretty(&self.notes).map_err(|e| e.to_string())?;
        fs::write(&self.path, json).map_err(|e| e.to_string())
    }

    pub fn create(&mut self, kind: NoteKind, content: String) -> Result<Note, String> {
        let ts = now_ms();
        let seq = self.next_seq;
        self.next_seq += 1;

        let offset = ((self.notes.len() as i32) % 8) * 32;
        let title = match kind {
            NoteKind::Text => "Sticky Note",
            NoteKind::Code => "Code Snippet",
            NoteKind::Image => "Pinned Image",
            NoteKind::Video => "Pinned Video",
            NoteKind::Embed => "Pinned Embed",
        }
        .to_string();

        let (width, height) = match kind {
            NoteKind::Video | NoteKind::Embed => (480.0, 310.0),
            NoteKind::Code => (440.0, 320.0),
            _ => (340.0, 280.0),
        };

        let note = Note {
            id: format!("n{ts}_{seq}"),
            title,
            kind,
            content,
            x: 120 + offset,
            y: 100 + offset,
            width,
            height,
            expanded_height: height,
            always_on_top: true,
            opacity: 1.0,
            ghost: false,
            collapsed: false,
            chromeless: false,
            visible: true,
            color: "lime".to_string(),
            updated_at: ts,
        };

        self.notes.insert(0, note.clone());
        self.save()?;
        Ok(note)
    }

    pub fn get(&self, id: &str) -> Option<Note> {
        self.notes.iter().find(|n| n.id == id).cloned()
    }

    pub fn update(&mut self, mut updated: Note) -> Result<Note, String> {
        updated.opacity = updated.opacity.clamp(0.2, 1.0);
        updated.width = updated.width.clamp(180.0, 3840.0);
        updated.height = updated.height.clamp(COLLAPSED_HEIGHT, 2160.0);
        updated.expanded_height = updated.expanded_height.clamp(120.0, 2160.0);
        updated.updated_at = now_ms();

        if let Some(existing) = self.notes.iter_mut().find(|n| n.id == updated.id) {
            *existing = updated.clone();
            self.save()?;
            Ok(updated)
        } else {
            Err(format!("Note not found: {}", updated.id))
        }
    }

    pub fn delete(&mut self, id: &str) -> Result<(), String> {
        if let Some(pos) = self.notes.iter().position(|n| n.id == id) {
            let removed = self.notes.remove(pos);
            // Clean up clipboard-pasted media owned by JustPinIt
            let content_path = PathBuf::from(&removed.content);
            if content_path.starts_with(&self.media_dir) {
                let _ = fs::remove_file(content_path);
            }
            self.save()?;
        }
        Ok(())
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn crud_and_clamp_work() {
        let dir = std::env::temp_dir().join(format!("justpinit_test_{}", now_ms()));
        let mut store = NotesStore::load(dir.clone());
        let mut note = store.create(NoteKind::Code, "fn main() {}".into()).unwrap();
        assert_eq!(store.notes.len(), 1);
        assert!(note.always_on_top);

        note.opacity = 0.01;
        note.width = 50.0;
        let updated = store.update(note).unwrap();
        assert_eq!(updated.opacity, 0.2);
        assert_eq!(updated.width, 180.0);

        let reloaded = NotesStore::load(dir.clone());
        assert_eq!(reloaded.notes.len(), 1);
        assert_eq!(reloaded.notes[0].content, "fn main() {}");

        let _ = fs::remove_dir_all(dir);
    }
}
