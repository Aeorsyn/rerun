//! RERUN — Self-Contained Native Linux x86_64 Executable
//!
//! Embeds the full standalone HTML5/Canvas/WebAudio game directly inside the ELF binary,
//! serves it over an ephemeral localhost socket, and launches a dedicated native app window.

use std::env;
use std::io::{Read, Write};
use std::net::{TcpListener, TcpStream};
use std::process::{Command, Stdio};
use std::thread;

const GAME_HTML: &[u8] = include_bytes!("../../../dist/rerun-standalone.html");

fn handle_client(mut stream: TcpStream) {
    let mut buf = [0u8; 2048];
    let _ = stream.read(&mut buf);

    let header = format!(
        "HTTP/1.1 200 OK\r\nContent-Type: text/html; charset=utf-8\r\nContent-Length: {}\r\nCache-Control: no-cache\r\nConnection: close\r\n\r\n",
        GAME_HTML.len()
    );
    let _ = stream.write_all(header.as_bytes());
    let _ = stream.write_all(GAME_HTML);
    let _ = stream.flush();
}

fn launch_app_window(url: &str) -> Option<std::process::Child> {
    let app_arg = format!("--app={url}");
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
                &app_arg,
                "--window-size=1440,900",
                "--class=RERUN",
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

    println!("RERUN v0.4.0 running at {url} (Ctrl+C to quit)");

    // Serve requests in background thread
    thread::spawn(move || {
        for stream in listener.incoming().flatten() {
            thread::spawn(move || handle_client(stream));
        }
    });

    if !no_open {
        if let Some(mut child) = launch_app_window(&url) {
            let _ = child.wait();
            return;
        }
    }

    // Keep server alive until user exits
    loop {
        thread::park();
    }
}
