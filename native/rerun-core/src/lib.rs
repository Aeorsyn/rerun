//! RERUN Core — Deterministic Endless Progression & Scoring Rules
//!
//! Shared reference implementation for Desktop & Mobile (Tauri v2 / native Rust)
//! matching the TypeScript Canvas engine's 25-tier gun evolution + endless Overdrive.

#[derive(Debug, Clone, PartialEq)]
pub struct GunTierSpec {
    pub level: u32,
    pub name: &'static str,
    pub barrels: u8,
    pub fire_rate: f32,
    pub damage: f32,
    pub pierce: u8,
    pub ricochet: u8,
    pub homing_missiles: u8,
    pub chain_arcs: u8,
    pub orbital_drones: u8,
}

pub const BASE_TIER_COUNT: u32 = 25;

pub fn xp_required_for_level(level: u32) -> u64 {
    let lv = level.max(1) as f64;
    (22.0 * lv.powf(1.38)).round() as u64
}

pub fn gun_tier_for_level(level: u32) -> GunTierSpec {
    let lv = level.max(1);
    if lv <= BASE_TIER_COUNT {
        match lv {
            1 => GunTierSpec { level: 1, name: "SIDEARM MK-I", barrels: 1, fire_rate: 5.5, damage: 18.0, pierce: 0, ricochet: 0, homing_missiles: 0, chain_arcs: 0, orbital_drones: 0 },
            2 => GunTierSpec { level: 2, name: "SIDEARM MK-II", barrels: 1, fire_rate: 7.2, damage: 21.0, pierce: 0, ricochet: 0, homing_missiles: 0, chain_arcs: 0, orbital_drones: 0 },
            3 => GunTierSpec { level: 3, name: "TWIN PULSE", barrels: 2, fire_rate: 7.4, damage: 20.0, pierce: 0, ricochet: 0, homing_missiles: 0, chain_arcs: 0, orbital_drones: 0 },
            4 => GunTierSpec { level: 4, name: "SPREAD CARBINE", barrels: 3, fire_rate: 7.2, damage: 20.0, pierce: 0, ricochet: 0, homing_missiles: 0, chain_arcs: 0, orbital_drones: 0 },
            5 => GunTierSpec { level: 5, name: "HEAVY REPEATER", barrels: 3, fire_rate: 8.2, damage: 25.0, pierce: 0, ricochet: 0, homing_missiles: 0, chain_arcs: 0, orbital_drones: 0 },
            6 => GunTierSpec { level: 6, name: "QUAD VOLLEY", barrels: 4, fire_rate: 8.5, damage: 24.0, pierce: 0, ricochet: 0, homing_missiles: 0, chain_arcs: 0, orbital_drones: 0 },
            7 => GunTierSpec { level: 7, name: "PIERCING RAIL", barrels: 3, fire_rate: 8.6, damage: 30.0, pierce: 2, ricochet: 0, homing_missiles: 0, chain_arcs: 0, orbital_drones: 0 },
            8 => GunTierSpec { level: 8, name: "RICOCHET SMGs", barrels: 4, fire_rate: 9.4, damage: 27.0, pierce: 1, ricochet: 1, homing_missiles: 0, chain_arcs: 0, orbital_drones: 0 },
            9 => GunTierSpec { level: 9, name: "TWIN SIDE-PODS", barrels: 5, fire_rate: 9.6, damage: 28.0, pierce: 1, ricochet: 1, homing_missiles: 0, chain_arcs: 0, orbital_drones: 0 },
            10 => GunTierSpec { level: 10, name: "PLASMA SCATTER", barrels: 5, fire_rate: 10.0, damage: 31.0, pierce: 1, ricochet: 1, homing_missiles: 0, chain_arcs: 0, orbital_drones: 0 },
            11 => GunTierSpec { level: 11, name: "SWARM LAUNCHER", barrels: 5, fire_rate: 10.2, damage: 32.0, pierce: 1, ricochet: 1, homing_missiles: 1, chain_arcs: 0, orbital_drones: 0 },
            12 => GunTierSpec { level: 12, name: "CHAIN ARC RIFLE", barrels: 5, fire_rate: 10.6, damage: 34.0, pierce: 1, ricochet: 1, homing_missiles: 1, chain_arcs: 2, orbital_drones: 0 },
            13 => GunTierSpec { level: 13, name: "OVERCLOCK GATLING", barrels: 6, fire_rate: 12.2, damage: 33.0, pierce: 1, ricochet: 1, homing_missiles: 1, chain_arcs: 2, orbital_drones: 0 },
            14 => GunTierSpec { level: 14, name: "VORTEX LANCE", barrels: 6, fire_rate: 12.4, damage: 38.0, pierce: 3, ricochet: 1, homing_missiles: 1, chain_arcs: 2, orbital_drones: 0 },
            15 => GunTierSpec { level: 15, name: "ORBITAL SENTINEL", barrels: 6, fire_rate: 12.6, damage: 40.0, pierce: 3, ricochet: 1, homing_missiles: 1, chain_arcs: 2, orbital_drones: 1 },
            16 => GunTierSpec { level: 16, name: "NOVA SHOTGUN", barrels: 7, fire_rate: 12.8, damage: 42.0, pierce: 3, ricochet: 2, homing_missiles: 1, chain_arcs: 2, orbital_drones: 1 },
            17 => GunTierSpec { level: 17, name: "PRISM SPLITTER", barrels: 7, fire_rate: 13.2, damage: 45.0, pierce: 3, ricochet: 2, homing_missiles: 2, chain_arcs: 3, orbital_drones: 1 },
            18 => GunTierSpec { level: 18, name: "TWIN SENTINELS", barrels: 7, fire_rate: 13.5, damage: 48.0, pierce: 3, ricochet: 2, homing_missiles: 2, chain_arcs: 3, orbital_drones: 2 },
            19 => GunTierSpec { level: 19, name: "TESLA STORM", barrels: 8, fire_rate: 14.0, damage: 50.0, pierce: 3, ricochet: 2, homing_missiles: 2, chain_arcs: 4, orbital_drones: 2 },
            20 => GunTierSpec { level: 20, name: "HYPER RAILCANNON", barrels: 8, fire_rate: 14.5, damage: 56.0, pierce: 5, ricochet: 2, homing_missiles: 2, chain_arcs: 4, orbital_drones: 2 },
            21 => GunTierSpec { level: 21, name: "OMEGA SWARM", barrels: 8, fire_rate: 15.0, damage: 60.0, pierce: 5, ricochet: 2, homing_missiles: 3, chain_arcs: 4, orbital_drones: 2 },
            22 => GunTierSpec { level: 22, name: "SINGULARITY CORE", barrels: 9, fire_rate: 15.4, damage: 64.0, pierce: 5, ricochet: 2, homing_missiles: 3, chain_arcs: 5, orbital_drones: 2 },
            23 => GunTierSpec { level: 23, name: "TRI-SENTINEL MATRIX", barrels: 9, fire_rate: 16.0, damage: 68.0, pierce: 5, ricochet: 3, homing_missiles: 3, chain_arcs: 5, orbital_drones: 3 },
            24 => GunTierSpec { level: 24, name: "PHOTON ANNIHILATOR", barrels: 10, fire_rate: 16.6, damage: 74.0, pierce: 6, ricochet: 3, homing_missiles: 4, chain_arcs: 6, orbital_drones: 3 },
            _ => GunTierSpec { level: 25, name: "APEX SURVIVOR", barrels: 11, fire_rate: 17.5, damage: 82.0, pierce: 7, ricochet: 3, homing_missiles: 4, chain_arcs: 6, orbital_drones: 4 },
        }
    } else {
        let overdrive = lv - BASE_TIER_COUNT;
        let base = gun_tier_for_level(BASE_TIER_COUNT);
        GunTierSpec {
            level: lv,
            name: "APEX OVERDRIVE",
            barrels: base.barrels.saturating_add((overdrive / 4).min(6) as u8),
            fire_rate: base.fire_rate * (1.0 + overdrive as f32 * 0.05).min(2.4),
            damage: base.damage * (1.0 + overdrive as f32 * 0.14),
            pierce: base.pierce.saturating_add((overdrive / 3).min(8) as u8),
            ricochet: base.ricochet.saturating_add((overdrive / 5).min(4) as u8),
            homing_missiles: base.homing_missiles.saturating_add((overdrive / 3).min(6) as u8),
            chain_arcs: base.chain_arcs.saturating_add((overdrive / 2).min(8) as u8),
            orbital_drones: (base.orbital_drones + (overdrive / 6) as u8).min(6),
        }
    }
}

/// Computes endless sector threat multiplier (no upper bound, exponential late-game surge).
pub fn endless_threat_scale(elapsed_seconds: f32) -> f32 {
    let mins = (elapsed_seconds.max(0.0)) / 60.0;
    let late = (mins - 2.2).max(0.0);
    1.0 + mins * 0.65 + (mins * mins) * 0.22 + late.powf(2.5) * 0.35
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn xp_curve_is_strictly_increasing() {
        let mut prev = 0;
        for lv in 1..=100 {
            let xp = xp_required_for_level(lv);
            assert!(xp > prev, "XP must increase at level {lv}");
            prev = xp;
        }
    }

    #[test]
    fn overdrive_scales_without_cap() {
        let lv25 = gun_tier_for_level(25);
        let lv30 = gun_tier_for_level(30);
        let lv50 = gun_tier_for_level(50);
        assert!(lv30.damage > lv25.damage);
        assert!(lv50.damage > lv30.damage);
        assert!(lv50.orbital_drones >= lv25.orbital_drones);
    }

    #[test]
    fn threat_scales_endlessly() {
        let t0 = endless_threat_scale(0.0);
        let t5 = endless_threat_scale(300.0);
        let t15 = endless_threat_scale(900.0);
        assert!((t0 - 1.0).abs() < 1e-5);
        assert!(t5 > t0);
        assert!(t15 > t5);
    }
}
