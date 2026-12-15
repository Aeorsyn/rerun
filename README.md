# RERUN

**Endless Neon-Tactical Twin-Stick Survivor Shooter** — inspired by Xbox 360 *Geometry Wars*, reimagined around an armored survivor with a 25+ tier evolving weapon system, endless Overdrive scaling, warping spring-mass grid physics, and zero final stage.

## Features
- **Warping Spring-Mass Grid + Tactical Arena**: Real-time `48×30` spring lattice that ripples, stretches, and glows from explosions, dashes, black holes, and heavy gunfire over a dark metallic tactical floor.
- **25+ Evolving Gun Tiers + Infinite Overdrive**: Collect magnetized Geoms to continuously level your gun in real time—from `LV.01 SIDEARM MK-I` through `PIERCING RAIL`, `RICOCHET SMGs`, `SWARM LAUNCHER`, `CHAIN ARC RIFLE`, `ORBITAL SENTINEL`, `PRISM SPLITTER`, `SINGULARITY CORE`, `APEX SURVIVOR`, and infinite `APEX OVERDRIVE +N`.
- **Live Powerup Drops + Non-Blocking Milestone Perks**: Overclock, Aegis Shield, Smart Bomb (+1), Magnet Surge, Wingman Drones, plus quick 1/2/3 survivor perks every 4 gun levels.
- **Geometry Wars-Inspired Enemy Roster**: Wanderers, Grunts, bullet-dodging Weavers, Splitters, articulated Snakes, grid-warping Gravity Wells (with Proton bursts), laser-locking Lancers, and armored Dreadnoughts.
- **Universal Twin-Stick Controls**: Keyboard + Mouse (`WASD`, Mouse, `Shift` Dash, `Space` EMP Bomb, `F` Auto-Fire), Xbox/PS Gamepad, and dual-thumb Mobile Touch controls.
- **Web + Rust Desktop/Mobile Ready**: Built with TypeScript, HTML5 Canvas, and Vite, paired with a Rust core (`native/rerun-core`) and Tauri v2 desktop/mobile config (`native/rerun-tauri`).

## Quick Start (Web)
```bash
npm install
npm run dev
```

## Production Build & Rust Core Tests
```bash
npm run build
cargo test --manifest-path native/Cargo.toml
```

## Native Desktop & Mobile Packaging (Rust / Tauri v2)
The Tauri v2 configuration in `native/rerun-tauri/tauri.conf.json` points directly at Vite's `dist/` output and dev server (`http://localhost:5173`) for native Windows, macOS, Linux, iOS, and Android builds.
