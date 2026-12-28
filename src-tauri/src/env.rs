pub fn setup_environment() {
    #[cfg(target_os = "linux")]
    {
        // Force GTK3 and GIO to use XDG Desktop Portal for file choosers (modern Libadwaita / GNOME dialog)
        std::env::set_var("GTK_USE_PORTAL", "1");
        std::env::set_var("GIO_USE_PORTALS", "1");

        // Set GLib program name and application name so GNOME Shell / Wayland matches window to com.linecounter.desktop
        unsafe {
            extern "C" {
                fn g_set_prgname(prgname: *const std::os::raw::c_char);
                fn g_set_application_name(app_name: *const std::os::raw::c_char);
            }
            if let Ok(prg) = std::ffi::CString::new("com.linecounter.desktop") {
                g_set_prgname(prg.as_ptr());
            }
            if let Ok(app) = std::ffi::CString::new("LineCounter") {
                g_set_application_name(app.as_ptr());
            }
        }

        // Suppress Mesa / Intel Vulkan DMA-BUF format modifier bugs and driver hangs
        std::env::set_var("WEBKIT_DISABLE_DMABUF_RENDERER", "1");
        std::env::set_var("DRIRC_CONFIG_PATH", "/dev/null");
        std::env::set_var("LIBGL_DEBUG", "quiet");
        std::env::set_var("LIBGL_DRIRC_DISABLE", "1");
        std::env::set_var("MESA_LOG_LEVEL", "none");
        std::env::set_var("MESA_VK_LOG_LEVEL", "none");
        std::env::set_var("ANV_DEBUG", "none");
        std::env::set_var("GSK_RENDERER", "ngl");

        // Attempt creating dummy user drirc if missing
        if let Ok(home) = std::env::var("HOME") {
            let drirc_path = format!("{}/.drirc", home);
            if !std::path::Path::new(&drirc_path).exists() {
                let _ = std::fs::write(&drirc_path, "<driconf>\n</driconf>\n");
            }

            // Ensure DnD cursor fallbacks exist in user icons to prevent missing theme warnings
            let cdir = format!("{}/.local/share/icons/Adwaita/cursors", home);
            if let Ok(()) = std::fs::create_dir_all(&cdir) {
                use std::os::unix::fs::symlink;
                if !std::path::Path::new(&format!("{}/dnd-none", cdir)).exists() {
                    let _ = symlink("/usr/share/icons/Adwaita/cursors/no-drop", format!("{}/dnd-none", cdir));
                }
                if !std::path::Path::new(&format!("{}/dnd-move", cdir)).exists() {
                    let _ = symlink("/usr/share/icons/Adwaita/cursors/move", format!("{}/dnd-move", cdir));
                }
                if !std::path::Path::new(&format!("{}/dnd-copy", cdir)).exists() {
                    let _ = symlink("/usr/share/icons/Adwaita/cursors/copy", format!("{}/dnd-copy", cdir));
                }
            }
        }
    }
}



pub fn apply_linux_window_icon() {
    #[cfg(target_os = "linux")]
    unsafe {
        extern "C" {
            fn gtk_window_set_default_icon_name(name: *const std::os::raw::c_char);
            fn gtk_window_set_default_icon_from_file(
                filename: *const std::os::raw::c_char,
                err: *mut *mut std::ffi::c_void,
            ) -> i32;
        }
        if let Ok(icon) = std::ffi::CString::new("com.linecounter.desktop") {
            gtk_window_set_default_icon_name(icon.as_ptr());
        }
        if let Ok(home) = std::env::var("HOME") {
            let candidates = [
                format!("{}/.local/share/icons/hicolor/256x256/apps/com.linecounter.desktop.png", home),
                format!("{}/.local/share/icons/hicolor/128x128/apps/com.linecounter.desktop.png", home),
                format!("{}/.local/share/pixmaps/com.linecounter.desktop.png", home),
                format!("{}/.local/share/pixmaps/linecounter.png", home),
            ];
            for p in &candidates {
                if std::path::Path::new(p).exists() {
                    if let Ok(c_p) = std::ffi::CString::new(p.as_str()) {
                        gtk_window_set_default_icon_from_file(c_p.as_ptr(), std::ptr::null_mut());
                        break;
                    }
                }
            }
        }
    }
}
