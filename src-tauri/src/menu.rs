//! macOS menu bar, localised.
//!
//! Tauri's default menu hardcodes English titles ("About", "Hide Others",
//! "Quit", ...). The items themselves are the standard predefined ones — only
//! their text is replaced — so the shortcuts and behaviour are unchanged.
//! The frontend calls `set_app_menu` whenever the UI language is resolved or
//! changed (see App.tsx), which rebuilds and swaps the whole menu.
//!
//! Settings, New Playlist, Playback and the like are ours: they emit
//! `menu-action` with the item's name (App.tsx runs it). Space also plays and
//! pauses, but as a menu shortcut it would swallow spaces typed in text fields,
//! so the Play/Pause item carries none.
//!
//! "About" is custom too: instead of macOS's bare About panel it
//! emits `menu-about`, and the frontend opens Settings on the About tab
//! (version, tagline, manual, licenses, Ko-fi).
use serde::Deserialize;
use tauri::menu::{Menu, MenuItem, PredefinedMenuItem, Submenu};
use tauri::{AppHandle, Emitter};

const ABOUT_ID: &str = "about";
const HELP_MANUAL_ID: &str = "help-manual";
const HELP_WELCOME_ID: &str = "help-welcome";
const HELP_REPORT_ID: &str = "help-report";
/// Items whose id is this plus the action name `menu-action` carries.
const ACTION_PREFIX: &str = "action:";

#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct MenuLabels {
    about: String,
    settings: String,
    services: String,
    hide: String,
    hide_others: String,
    quit: String,
    file: String,
    new_playlist: String,
    new_smart_playlist: String,
    add_folder: String,
    close_window: String,
    edit: String,
    undo: String,
    redo: String,
    cut: String,
    copy: String,
    paste: String,
    select_all: String,
    find: String,
    view: String,
    back: String,
    fullscreen: String,
    playback: String,
    play_pause: String,
    next: String,
    previous: String,
    volume_up: String,
    volume_down: String,
    mute: String,
    window: String,
    minimize: String,
    maximize: String,
    help: String,
    help_manual: String,
    help_welcome: String,
    help_report: String,
}

fn build(app: &AppHandle, l: &MenuLabels) -> tauri::Result<Menu<tauri::Wry>> {
    let sep = || PredefinedMenuItem::separator(app);
    let action = |name: &str, label: &str, keys: Option<&str>| {
        MenuItem::with_id(app, format!("{ACTION_PREFIX}{name}"), label, true, keys)
    };

    let app_menu = Submenu::with_items(
        app,
        &app.package_info().name,
        true,
        &[
            &MenuItem::with_id(app, ABOUT_ID, &l.about, true, None::<&str>)?,
            &sep()?,
            &action("settings", &l.settings, Some("CmdOrCtrl+,"))?,
            &sep()?,
            &PredefinedMenuItem::services(app, Some(&l.services))?,
            &sep()?,
            &PredefinedMenuItem::hide(app, Some(&l.hide))?,
            &PredefinedMenuItem::hide_others(app, Some(&l.hide_others))?,
            &sep()?,
            &PredefinedMenuItem::quit(app, Some(&l.quit))?,
        ],
    )?;
    let file_menu = Submenu::with_items(
        app,
        &l.file,
        true,
        &[
            &action("new-playlist", &l.new_playlist, Some("CmdOrCtrl+N"))?,
            &action("new-smart-playlist", &l.new_smart_playlist, Some("CmdOrCtrl+Alt+N"))?,
            &sep()?,
            &action("add-folder", &l.add_folder, None)?,
            &sep()?,
            &PredefinedMenuItem::close_window(app, Some(&l.close_window))?,
        ],
    )?;
    let edit_menu = Submenu::with_items(
        app,
        &l.edit,
        true,
        &[
            &PredefinedMenuItem::undo(app, Some(&l.undo))?,
            &PredefinedMenuItem::redo(app, Some(&l.redo))?,
            &sep()?,
            &PredefinedMenuItem::cut(app, Some(&l.cut))?,
            &PredefinedMenuItem::copy(app, Some(&l.copy))?,
            &PredefinedMenuItem::paste(app, Some(&l.paste))?,
            &PredefinedMenuItem::select_all(app, Some(&l.select_all))?,
            &sep()?,
            &action("find", &l.find, Some("CmdOrCtrl+F"))?,
        ],
    )?;
    let view_menu = Submenu::with_items(
        app,
        &l.view,
        true,
        &[
            &action("back", &l.back, Some("CmdOrCtrl+["))?,
            &sep()?,
            &PredefinedMenuItem::fullscreen(app, Some(&l.fullscreen))?,
        ],
    )?;
    let playback_menu = Submenu::with_items(
        app,
        &l.playback,
        true,
        &[
            &action("play-pause", &l.play_pause, None)?,
            &action("next", &l.next, Some("CmdOrCtrl+Right"))?,
            &action("previous", &l.previous, Some("CmdOrCtrl+Left"))?,
            &sep()?,
            &action("volume-up", &l.volume_up, Some("CmdOrCtrl+Up"))?,
            &action("volume-down", &l.volume_down, Some("CmdOrCtrl+Down"))?,
            &action("mute", &l.mute, None)?,
        ],
    )?;
    let window_menu = Submenu::with_items(
        app,
        &l.window,
        true,
        &[
            &PredefinedMenuItem::minimize(app, Some(&l.minimize))?,
            &PredefinedMenuItem::maximize(app, Some(&l.maximize))?,
            &sep()?,
            &PredefinedMenuItem::close_window(app, Some(&l.close_window))?,
        ],
    )?;
    let help_menu = Submenu::with_items(
        app,
        &l.help,
        true,
        &[
            &MenuItem::with_id(app, HELP_MANUAL_ID, &l.help_manual, true, None::<&str>)?,
            &MenuItem::with_id(app, HELP_WELCOME_ID, &l.help_welcome, true, None::<&str>)?,
            &sep()?,
            &MenuItem::with_id(app, HELP_REPORT_ID, &l.help_report, true, None::<&str>)?,
        ],
    )?;

    let menu = Menu::with_items(
        app,
        &[&app_menu, &file_menu, &edit_menu, &view_menu, &playback_menu, &window_menu, &help_menu],
    )?;
    window_menu.set_as_windows_menu_for_nsapp()?;
    help_menu.set_as_help_menu_for_nsapp()?;
    Ok(menu)
}

/// Tauri command: replaces the menu bar with one using the given titles.
#[tauri::command]
pub fn set_app_menu(app: AppHandle, labels: MenuLabels) -> Result<(), String> {
    // AppKit menus must be touched on the main thread; Tauri commands run on
    // a worker thread by default.
    let handle = app.clone();
    app.run_on_main_thread(move || {
        if let Ok(menu) = build(&handle, &labels) {
            let _ = handle.set_menu(menu);
        }
    })
    .map_err(|e| e.to_string())
}

/// Tells the frontend to show the About tab when "About" is chosen. The menu
/// is rebuilt on language changes, but this handler is app-wide so it only
/// needs registering once.
pub fn install(app: &AppHandle) {
    app.on_menu_event(|app, event| {
        match event.id().as_ref() {
            ABOUT_ID => {
                let _ = app.emit("menu-about", ());
            }
            HELP_MANUAL_ID => {
                let _ = app.emit("menu-help", "manual");
            }
            HELP_WELCOME_ID => {
                let _ = app.emit("menu-help", "welcome");
            }
            HELP_REPORT_ID => {
                let _ = app.emit("menu-help", "report");
            }
            id => {
                if let Some(name) = id.strip_prefix(ACTION_PREFIX) {
                    let _ = app.emit("menu-action", name);
                }
            }
        }
    });
}
