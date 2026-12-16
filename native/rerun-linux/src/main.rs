//! RERUN — Self-Contained Native Linux x86_64 Executable
//!
//! Embeds the full standalone HTML5/Canvas/WebAudio game directly inside the ELF binary,
//! serves it over an ephemeral localhost socket, and launches a dedicated native app window.

use std::env;
use std::io::{Read, Write};
use std::net::{Shutdown, TcpListener, TcpStream};
use std::path::PathBuf;
use std::process::{Command, Stdio};
use std::thread;
use std::time::{Duration, Instant};

const GAME_HTML: &[u8] = include_bytes!("../../../dist/rerun-standalone.html");

fn handle_client(mut stream: TcpStream) {
    let _ = stream.set_read_timeout(Some(Duration::from_secs(2)));
    let _ = stream.set_write_timeout(Some(Duration::from_secs(5)));

    let mut req = Vec::with_capacity(2048);
    let mut chunk = [0u8; 1024];
    loop {
        match stream.read(&mut chunk) {
            Ok(0) => break,
            Ok(n) => {
                req.extend_from_slice(&chunk[..n]);
                if req.windows(4).any(|w| w == b"\r\n\r\n") || req.len() >= 16384 {
                    break;
                }
            }
            Err(_) => break,
        }
    }

    let first_line = String::from_utf8_lossy(&req)
        .lines()
        .next()
        .unwrap_or("")
        .to_string();
    let mut parts = first_line.split_whitespace();
    let method = parts.next().unwrap_or("GET");
    let path = parts.next().unwrap_or("/");

    if path == "/favicon.ico" {
        let resp = "HTTP/1.1 204 No Content\r\nConnection: close\r\n\r\n";
        let _ = stream.write_all(resp.as_bytes());
        let _ = stream.flush();
        let _ = stream.shutdown(Shutdown::Write);
        return;
    }

    let header = format!(
        "HTTP/1.1 200 OK\r\nContent-Type: text/html; charset=utf-8\r\nContent-Length: {}\r\nCache-Control: no-store\r\nConnection: close\r\n\r\n",
        GAME_HTML.len()
    );
    let _ = stream.write_all(header.as_bytes());
    if method != "HEAD" {
        let _ = stream.write_all(GAME_HTML);
    }
    let _ = stream.flush();
    let _ = stream.shutdown(Shutdown::Write);
}

fn app_profile_dir() -> PathBuf {
    if let Ok(xdg) = env::var("XDG_DATA_HOME") {
        if !xdg.is_empty() {
            return PathBuf::from(xdg).join("rerun-app-profile");
        }
    }
    if let Ok(home) = env::var("HOME") {
        if !home.is_empty() {
            return PathBuf::from(home)
                .join(".local")
                .join("share")
                .join("rerun-app-profile");
        }
    }
    env::temp_dir().join("rerun-app-profile")
}

fn launch_app_window(url: &str) -> Option<std::process::Child> {
    let app_arg = format!("--app={url}");
    let profile_dir = app_profile_dir();
    let _ = std::fs::create_dir_all(&profile_dir);
    let profile_arg = format!("--user-data-dir={}", profile_dir.display());

    // Dedicated Chromium-based app window with isolated user-data-dir so Chrome does NOT
    // immediately hand off to an existing browser process and exit (which would kill the server).
    // Using a persistent profile dir also preserves localStorage (high scores, Armory, settings).
    let app_browsers = [
        "google-chrome",
        "google-chrome-stable",
        "chromium",
        "chromium-browser",
        "brave-browser",
        "microsoft-edge",
    ];

    for bin in app_browsers {
        if let Ok(child) = Command::new(bin)
            .args([
                &profile_arg,
                &app_arg,
                "--new-window",
                "--window-size=1440,900",
                "--class=RERUN",
                "--no-first-run",
                "--no-default-browser-check",
                "--disable-features=TranslateUI",
            ])
            .stdout(Stdio::null())
            .stderr(Stdio::null())
            .spawn()
        {
            return Some(child);
        }
    }

    // Fallback to default desktop browser via xdg-open
    let _ = Command::new("xdg-open")
        .arg(url)
        .stdout(Stdio::null())
        .stderr(Stdio::null())
        .spawn();
    None
}

fn main() {
    let args: Vec<String> = env::args().collect();
    let mut port: u16 = 0;
    let mut no_open = false;

    let mut i = 1;
    while i < args.len() {
        match args[i].as_str() {
            "--help" | "-h" => {
                println!("RERUN — Endless Neon-Tactical Twin-Stick Survivor (Linux Native)");
                println!("Usage: rerun [--port <PORT>] [--no-open]");
                return;
            }
            "--no-open" => no_open = true,
            "--port" if i + 1 < args.len() => {
                if let Ok(p) = args[i + 1].parse::<u16>() {
                    port = p;
                }
                i += 1;
            }
            _ => {}
        }
        i += 1;
    }

    let listener = TcpListener::bind(("127.0.0.1", port))
        .expect("Failed to bind local loopback port for RERUN");
    let addr = listener.local_addr().expect("Failed to read bound address");
    let url = format!("http://127.0.0.1:{}", addr.port());

    println!("RERUN v0.4.1 running at {url} (Ctrl+C to quit)");

    // Serve requests in background thread
    thread::spawn(move || {
        for stream in listener.incoming().flatten() {
            thread::spawn(move || handle_client(stream));
        }
    });

    if !no_open {
        let launched_at = Instant::now();
        if let Some(mut child) = launch_app_window(&url) {
            let _ = child.wait();
            // If Chrome/Chromium exited almost immediately (< 3s), it handed off the window
            // to an already-running browser instance — keep serving so the page loads!
            if launched_at.elapsed() >= Duration::from_secs(3) {
                return;
            }
            println!("RERUN window attached to existing browser session. Keep this running (Ctrl+C to quit).");
        }
    }

    // Keep server alive until user exits
    loop {
        thread::park();
    }
}
