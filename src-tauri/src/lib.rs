mod store;

use base64::{engine::general_purpose::STANDARD, Engine};
use std::fs;
use std::sync::{
    atomic::{AtomicBool, Ordering},
    Mutex,
};
use store::{Note, NoteKind, NotesStore, COLLAPSED_HEIGHT};
use tauri::{
    menu::{CheckMenuItem, Menu, MenuItem},
    tray::{MouseButton, MouseButtonState, TrayIconBuilder, TrayIconEvent},
    window::Color,
    AppHandle, Emitter, LogicalSize, Manager, RunEvent, State, WebviewUrl, WebviewWindowBuilder,
    WindowEvent, Wry,
};
use tauri_plugin_autostart::{MacosLauncher, ManagerExt as AutostartExt};
use tauri_plugin_global_shortcut::{Code, GlobalShortcutExt, Modifiers, Shortcut, ShortcutState};

struct AppState {
    store: Mutex<NotesStore>,
    tray_autostart: Mutex<Option<CheckMenuItem<Wry>>>,
}

static QUITTING: AtomicBool = AtomicBool::new(false);
static HUB_BOOT_HANDLED: AtomicBool = AtomicBool::new(false);

fn window_label(id: &str) -> String {
    format!("note-{id}")
}

fn emit_notes_changed(app: &AppHandle) {
    let _ = app.emit("notes-changed", ());
}

fn apply_window_props(app: &AppHandle, note: &Note) {
    let label = window_label(&note.id);
    if let Some(win) = app.get_webview_window(&label) {
        let _ = win.set_title(&note.title);
        let _ = win.set_always_on_top(note.always_on_top);
        let _ = win.set_ignore_cursor_events(note.ghost);
        let target_h = if note.collapsed && !note.chromeless {
            COLLAPSED_HEIGHT
        } else {
            note.expanded_height
        };
        let _ = win.set_size(LogicalSize::new(note.width, target_h));
        let _ = app.emit_to(&label, "note-updated", note);
    }
}

fn open_note_window(app: &AppHandle, note: &Note) -> Result<(), String> {
    let label = window_label(&note.id);
    if let Some(win) = app.get_webview_window(&label) {
        let _ = win.show();
        let _ = win.unminimize();
        let _ = win.set_focus();
        apply_window_props(app, note);
        return Ok(());
    }

    let target_h = if note.collapsed && !note.chromeless {
        COLLAPSED_HEIGHT
    } else {
        note.expanded_height
    };

    let url = WebviewUrl::App(format!("note.html?id={}", note.id).into());
    // Start hidden + transparent background so WebView2 never flashes white before paint
    let win = WebviewWindowBuilder::new(app, &label, url)
        .title(&note.title)
        .inner_size(note.width, target_h)
        .position(note.x as f64, note.y as f64)
        .min_inner_size(140.0, COLLAPSED_HEIGHT)
        .decorations(false)
        .transparent(true)
        .background_color(Color(0, 0, 0, 0))
        .visible(false)
        .always_on_top(note.always_on_top)
        .skip_taskbar(true)
        .resizable(true)
        .build()
        .map_err(|e| e.to_string())?;

    if note.ghost {
        let _ = win.set_ignore_cursor_events(true);
    }

    let note_id = note.id.clone();
    let app_handle = app.clone();
    win.on_window_event(move |event| match event {
        WindowEvent::Moved(pos) => {
            let state = app_handle.state::<AppState>();
            if let Ok(mut store) = state.store.lock() {
                if let Some(n) = store.notes.iter_mut().find(|n| n.id == note_id) {
                    let scale = app_handle
                        .get_webview_window(&window_label(&note_id))
                        .and_then(|w| w.scale_factor().ok())
                        .unwrap_or(1.0);
                    n.x = (pos.x as f64 / scale).round() as i32;
                    n.y = (pos.y as f64 / scale).round() as i32;
                    let _ = store.save();
                }
            };
        }
        WindowEvent::Resized(size) => {
            if size.width == 0 || size.height == 0 {
                return;
            }
            let state = app_handle.state::<AppState>();
            if let Ok(mut store) = state.store.lock() {
                if let Some(n) = store.notes.iter_mut().find(|n| n.id == note_id) {
                    let scale = app_handle
                        .get_webview_window(&window_label(&note_id))
                        .and_then(|w| w.scale_factor().ok())
                        .unwrap_or(1.0);
                    let w = (size.width as f64 / scale).round();
                    let h = (size.height as f64 / scale).round();
                    n.width = w.max(140.0);
                    n.height = h.max(COLLAPSED_HEIGHT);
                    if !n.collapsed && h > COLLAPSED_HEIGHT + 12.0 {
                        n.expanded_height = h;
                    }
                    let _ = store.save();
                }
            };
        }
        _ => {}
    });

    Ok(())
}

fn show_hub(app: &AppHandle) {
    if let Some(hub) = app.get_webview_window("hub") {
        let _ = hub.show();
        let _ = hub.unminimize();
        let _ = hub.set_focus();
    }
}

fn do_create_note(app: &AppHandle, kind: NoteKind, content: String) -> Result<Note, String> {
    let state = app.state::<AppState>();
    let note = state
        .store
        .lock()
        .map_err(|_| "Store lock poisoned".to_string())?
        .create(kind, content)?;
    open_note_window(app, &note)?;
    emit_notes_changed(app);
    Ok(note)
}

fn do_toggle_all_notes(app: &AppHandle) {
    let state = app.state::<AppState>();
    let notes_snapshot = {
        let Ok(mut store) = state.store.lock() else {
            return;
        };
        let any_visible = store.notes.iter().any(|n| n.visible);
        for n in &mut store.notes {
            n.visible = !any_visible;
        }
        let _ = store.save();
        store.notes.clone()
    };

    for note in &notes_snapshot {
        let label = window_label(&note.id);
        if note.visible {
            let _ = open_note_window(app, note);
        } else if let Some(win) = app.get_webview_window(&label) {
            let _ = win.close();
        }
    }
    emit_notes_changed(app);
}

fn do_toggle_ghost_all(app: &AppHandle) {
    let state = app.state::<AppState>();
    let notes_snapshot = {
        let Ok(mut store) = state.store.lock() else {
            return;
        };
        let any_ghost = store.notes.iter().any(|n| n.ghost);
        let next_ghost = !any_ghost;
        for n in &mut store.notes {
            if n.visible || n.ghost {
                n.ghost = next_ghost;
            }
        }
        let _ = store.save();
        store.notes.clone()
    };

    for note in &notes_snapshot {
        apply_window_props(app, note);
    }
    emit_notes_changed(app);
}

fn sync_autostart_state(app: &AppHandle, enabled: bool) -> Result<bool, String> {
    let mgr = app.autolaunch();
    if enabled {
        mgr.enable().map_err(|e| e.to_string())?;
    } else {
        let _ = mgr.disable();
    }
    let actual = mgr.is_enabled().unwrap_or(false);
    if let Ok(guard) = app.state::<AppState>().tray_autostart.lock() {
        if let Some(item) = guard.as_ref() {
            let _ = item.set_checked(actual);
        }
    }
    let _ = app.emit("autostart-changed", actual);
    Ok(actual)
}

#[tauri::command]
fn hub_ready(app: AppHandle) {
    if !HUB_BOOT_HANDLED.swap(true, Ordering::SeqCst) {
        let minimized = std::env::args().any(|a| a == "--minimized");
        if !minimized {
            show_hub(&app);
        }
    }
}

#[tauri::command]
fn get_autostart(app: AppHandle) -> bool {
    app.autolaunch().is_enabled().unwrap_or(false)
}

#[tauri::command]
fn set_autostart(app: AppHandle, enabled: bool) -> Result<bool, String> {
    sync_autostart_state(&app, enabled)
}

#[tauri::command]
fn list_notes(state: State<AppState>) -> Result<Vec<Note>, String> {
    let store = state
        .store
        .lock()
        .map_err(|_| "Store lock poisoned".to_string())?;
    Ok(store.notes.clone())
}

#[tauri::command]
fn get_note(id: String, state: State<AppState>) -> Result<Option<Note>, String> {
    let store = state
        .store
        .lock()
        .map_err(|_| "Store lock poisoned".to_string())?;
    Ok(store.get(&id))
}

#[tauri::command]
async fn create_note(
    app: AppHandle,
    kind: Option<NoteKind>,
    content: Option<String>,
) -> Result<Note, String> {
    do_create_note(&app, kind.unwrap_or_default(), content.unwrap_or_default())
}

#[tauri::command]
async fn update_note(app: AppHandle, state: State<'_, AppState>, note: Note) -> Result<Note, String> {
    let updated = state
        .store
        .lock()
        .map_err(|_| "Store lock poisoned".to_string())?
        .update(note)?;
    apply_window_props(&app, &updated);
    emit_notes_changed(&app);
    Ok(updated)
}

#[tauri::command]
async fn set_note_exact_size(
    app: AppHandle,
    state: State<'_, AppState>,
    id: String,
    width: f64,
    height: f64,
) -> Result<Note, String> {
    let updated = {
        let mut store = state
            .store
            .lock()
            .map_err(|_| "Store lock poisoned".to_string())?;
        let mut note = store
            .get(&id)
            .ok_or_else(|| format!("Note not found: {id}"))?;
        note.width = width;
        note.height = height;
        note.expanded_height = height.max(120.0);
        note.collapsed = false;
        store.update(note)?
    };
    apply_window_props(&app, &updated);
    emit_notes_changed(&app);
    Ok(updated)
}

#[tauri::command]
async fn show_note(app: AppHandle, state: State<'_, AppState>, id: String) -> Result<(), String> {
    let note = {
        let mut store = state
            .store
            .lock()
            .map_err(|_| "Store lock poisoned".to_string())?;
        let mut n = store
            .get(&id)
            .ok_or_else(|| format!("Note not found: {id}"))?;
        n.visible = true;
        store.update(n)?
    };
    open_note_window(&app, &note)?;
    emit_notes_changed(&app);
    Ok(())
}

#[tauri::command]
async fn hide_note(app: AppHandle, state: State<'_, AppState>, id: String) -> Result<(), String> {
    {
        let mut store = state
            .store
            .lock()
            .map_err(|_| "Store lock poisoned".to_string())?;
        if let Some(mut n) = store.get(&id) {
            n.visible = false;
            n.ghost = false;
            store.update(n)?;
        }
    }
    if let Some(win) = app.get_webview_window(&window_label(&id)) {
        let _ = win.close();
    }
    emit_notes_changed(&app);
    Ok(())
}

#[tauri::command]
async fn delete_note(app: AppHandle, state: State<'_, AppState>, id: String) -> Result<(), String> {
    if let Some(win) = app.get_webview_window(&window_label(&id)) {
        let _ = win.close();
    }
    state
        .store
        .lock()
        .map_err(|_| "Store lock poisoned".to_string())?
        .delete(&id)?;
    emit_notes_changed(&app);
    Ok(())
}

#[tauri::command]
async fn toggle_all_notes(app: AppHandle) {
    do_toggle_all_notes(&app);
}

#[tauri::command]
async fn toggle_ghost_all(app: AppHandle) {
    do_toggle_ghost_all(&app);
}

#[tauri::command]
fn save_pasted_image(
    state: State<AppState>,
    base64_data: String,
    ext: String,
) -> Result<String, String> {
    let clean_ext = ext
        .chars()
        .filter(|c| c.is_ascii_alphanumeric())
        .collect::<String>();
    let safe_ext = if clean_ext.is_empty() {
        "png".to_string()
    } else {
        clean_ext
    };

    let bytes = STANDARD
        .decode(base64_data.trim())
        .map_err(|e| format!("Invalid image data: {e}"))?;

    let media_dir = {
        let store = state
            .store
            .lock()
            .map_err(|_| "Store lock poisoned".to_string())?;
        store.media_dir.clone()
    };
    fs::create_dir_all(&media_dir).map_err(|e| e.to_string())?;

    let file_path = media_dir.join(format!("paste_{}.{safe_ext}", store::now_ms()));
    fs::write(&file_path, bytes).map_err(|e| e.to_string())?;
    Ok(file_path.to_string_lossy().to_string())
}

fn setup_tray(app: &AppHandle) -> tauri::Result<()> {
    let open_hub = MenuItem::with_id(app, "open_hub", "Open JustPinIt Hub", true, None::<&str>)?;
    let new_note = MenuItem::with_id(
        app,
        "new_note",
        "New Sticky Note (Ctrl+Shift+N)",
        true,
        None::<&str>,
    )?;
    let toggle_all = MenuItem::with_id(
        app,
        "toggle_all",
        "Show / Hide All Notes (Ctrl+Shift+H)",
        true,
        None::<&str>,
    )?;
    let toggle_ghost = MenuItem::with_id(
        app,
        "toggle_ghost",
        "Toggle Ghost Mode (Ctrl+Shift+G)",
        true,
        None::<&str>,
    )?;
    let initial_auto = app.autolaunch().is_enabled().unwrap_or(false);
    let autostart_item = CheckMenuItem::with_id(
        app,
        "autostart",
        "Start on Startup",
        true,
        initial_auto,
        None::<&str>,
    )?;
    let quit = MenuItem::with_id(app, "quit", "Quit JustPinIt", true, None::<&str>)?;

    if let Ok(mut slot) = app.state::<AppState>().tray_autostart.lock() {
        *slot = Some(autostart_item.clone());
    }

    let menu = Menu::with_items(
        app,
        &[
            &open_hub,
            &new_note,
            &toggle_all,
            &toggle_ghost,
            &autostart_item,
            &quit,
        ],
    )?;

    let mut builder = TrayIconBuilder::with_id("justpinit-tray")
        .menu(&menu)
        .tooltip("JustPinIt")
        .on_menu_event(|app, event| match event.id.as_ref() {
            "open_hub" => show_hub(app),
            "new_note" => {
                let h = app.clone();
                tauri::async_runtime::spawn(async move {
                    let _ = do_create_note(&h, NoteKind::Text, String::new());
                });
            }
            "toggle_all" => {
                let h = app.clone();
                tauri::async_runtime::spawn(async move {
                    do_toggle_all_notes(&h);
                });
            }
            "toggle_ghost" => {
                let h = app.clone();
                tauri::async_runtime::spawn(async move {
                    do_toggle_ghost_all(&h);
                });
            }
            "autostart" => {
                let next = !app.autolaunch().is_enabled().unwrap_or(false);
                let _ = sync_autostart_state(app, next);
            }
            "quit" => {
                QUITTING.store(true, Ordering::SeqCst);
                app.exit(0);
            }
            _ => {}
        })
        .on_tray_icon_event(|tray, event| {
            if let TrayIconEvent::Click {
                button: MouseButton::Left,
                button_state: MouseButtonState::Up,
                ..
            } = event
            {
                show_hub(tray.app_handle());
            }
        });

    if let Some(icon) = app.default_window_icon().cloned() {
        builder = builder.icon(icon);
    }

    builder.build(app)?;
    Ok(())
}

fn setup_shortcuts(app: &AppHandle) {
    let sc_new = Shortcut::new(Some(Modifiers::CONTROL | Modifiers::SHIFT), Code::KeyN);
    let sc_hide = Shortcut::new(Some(Modifiers::CONTROL | Modifiers::SHIFT), Code::KeyH);
    let sc_ghost = Shortcut::new(Some(Modifiers::CONTROL | Modifiers::SHIFT), Code::KeyG);

    let gs = app.global_shortcut();
    let _ = gs.on_shortcut(sc_new, |app, _sc, event| {
        if event.state == ShortcutState::Pressed {
            let h = app.clone();
            tauri::async_runtime::spawn(async move {
                let _ = do_create_note(&h, NoteKind::Text, String::new());
            });
        }
    });
    let _ = gs.on_shortcut(sc_hide, |app, _sc, event| {
        if event.state == ShortcutState::Pressed {
            let h = app.clone();
            tauri::async_runtime::spawn(async move {
                do_toggle_all_notes(&h);
            });
        }
    });
    let _ = gs.on_shortcut(sc_ghost, |app, _sc, event| {
        if event.state == ShortcutState::Pressed {
            let h = app.clone();
            tauri::async_runtime::spawn(async move {
                do_toggle_ghost_all(&h);
            });
        }
    });
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    tauri::Builder::default()
        .plugin(tauri_plugin_autostart::init(
            MacosLauncher::LaunchAgent,
            Some(vec!["--minimized"]),
        ))
        .plugin(tauri_plugin_dialog::init())
        .plugin(tauri_plugin_global_shortcut::Builder::new().build())
        .setup(|app| {
            let app_data_dir = app.path().app_data_dir()?;
            let store = NotesStore::load(app_data_dir);
            let visible_notes: Vec<Note> =
                store.notes.iter().filter(|n| n.visible).cloned().collect();

            app.manage(AppState {
                store: Mutex::new(store),
                tray_autostart: Mutex::new(None),
            });

            if let Some(hub) = app.get_webview_window("hub") {
                let hub_clone = hub.clone();
                hub.on_window_event(move |event| {
                    if let WindowEvent::CloseRequested { api, .. } = event {
                        api.prevent_close();
                        let _ = hub_clone.hide();
                    }
                });
            }

            let handle = app.handle().clone();
            setup_tray(&handle)?;
            setup_shortcuts(&handle);

            for note in &visible_notes {
                let _ = open_note_window(&handle, note);
            }

            Ok(())
        })
        .invoke_handler(tauri::generate_handler![
            hub_ready,
            get_autostart,
            set_autostart,
            list_notes,
            get_note,
            create_note,
            update_note,
            set_note_exact_size,
            show_note,
            hide_note,
            delete_note,
            toggle_all_notes,
            toggle_ghost_all,
            save_pasted_image,
        ])
        .build(tauri::generate_context!())
        .expect("error while building JustPinIt")
        .run(|_app, event| {
            if let RunEvent::ExitRequested { api, .. } = event {
                if !QUITTING.load(Ordering::SeqCst) {
                    api.prevent_exit();
                }
            }
        });
}
