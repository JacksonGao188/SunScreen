//! Color math shared by every platform adapter.
//!
//! Everything here is pure: it converts a [`ColorConfig`] into 8-bit display
//! transfer tables (or CSS-ready values) so the same look is reproduced on
//! macOS, Windows and inside the app preview.

use crate::models::ColorConfig;

pub const LUT_SIZE: usize = 256;
/// The temperature at which the transform is a no-op.
pub const NEUTRAL_KELVIN: f64 = 6500.0;
/// Reference display gamma used to define the user-facing gamma control.
pub const REFERENCE_GAMMA: f64 = 2.2;

/// Approximate black-body RGB for a given Kelvin temperature (0..1 per channel).
/// Based on Tanner Helland's widely used approximation.
pub fn kelvin_to_rgb(kelvin: f64) -> (f64, f64, f64) {
    let t = (kelvin.clamp(1000.0, 40000.0)) / 100.0;

    let red = if t <= 66.0 {
        255.0
    } else {
        329.698_727_446 * (t - 60.0).powf(-0.133_204_759_2)
    };

    let green = if t <= 66.0 {
        99.470_802_586_1 * t.ln() - 161.119_568_166_1
    } else {
        288.122_169_528_3 * (t - 60.0).powf(-0.075_514_849_2)
    };

    let blue = if t >= 66.0 {
        255.0
    } else if t <= 19.0 {
        0.0
    } else {
        138.517_731_223_1 * (t - 10.0).ln() - 305.044_792_730_7
    };

    (
        (red / 255.0).clamp(0.0, 1.0),
        (green / 255.0).clamp(0.0, 1.0),
        (blue / 255.0).clamp(0.0, 1.0),
    )
}

/// Per-channel multipliers relative to 6500K, so 6500K leaves the screen
/// completely untouched while warmer/cooler values shift the white point.
pub fn temperature_gains(kelvin: f64) -> (f64, f64, f64) {
    let (nr, ng, nb) = kelvin_to_rgb(kelvin);
    let (wr, wg, wb) = kelvin_to_rgb(NEUTRAL_KELVIN);
    (
        (nr / wr).clamp(0.0, 1.0),
        (ng / wg).clamp(0.0, 1.0),
        (nb / wb).clamp(0.0, 1.0),
    )
}

/// Combined channel gains from white point, manual RGB mix and the
/// saturation approximation.
pub fn channel_gains(config: &ColorConfig) -> (f64, f64, f64) {
    let (tr, tg, tb) = temperature_gains(config.color_temperature as f64);
    let sat = (config.saturation / 100.0).max(0.0);
    // The display transfer table is per-channel, so true cross-channel
    // saturation is impossible. We approximate it by pulling gains toward or
    // away from neutral; the UI labels this as a software approximation.
    let apply_sat = |gain: f64| -> f64 {
        let g = gain.clamp(0.0, 1.0);
        1.0 - (1.0 - g) * sat
    };
    (
        apply_sat(tr) * (config.red / 100.0),
        apply_sat(tg) * (config.green / 100.0),
        apply_sat(tb) * (config.blue / 100.0),
    )
}

fn channel_lut(gain: f64, gamma: f64, contrast: f64, brightness: f64) -> Vec<f32> {
    let brightness = (brightness / 100.0).clamp(0.0, 1.0);
    let gamma = gamma.max(0.1);
    let contrast = contrast.max(0.0);
    let exponent = REFERENCE_GAMMA / gamma;
    let gain = gain.max(0.0);

    (0..LUT_SIZE)
        .map(|i| {
            let x = i as f64 / (LUT_SIZE - 1) as f64;
            let mut y = x.powf(exponent);
            y = (y - 0.5) * contrast + 0.5;
            y *= gain * brightness;
            y.clamp(0.0, 1.0) as f32
        })
        .collect()
}

/// Builds the three per-channel transfer tables for a display.
pub fn build_transfer_tables(config: &ColorConfig) -> (Vec<f32>, Vec<f32>, Vec<f32>) {
    let c = config.clamped();
    let (gr, gg, gb) = channel_gains(&c);
    (
        channel_lut(gr, c.gamma, c.contrast, c.brightness),
        channel_lut(gg, c.gamma, c.contrast, c.brightness),
        channel_lut(gb, c.gamma, c.contrast, c.brightness),
    )
}

/// Identity transfer table, used when restoring without a captured original.
#[allow(dead_code)]
pub fn identity_table() -> Vec<f32> {
    (0..LUT_SIZE)
        .map(|i| i as f32 / (LUT_SIZE - 1) as f32)
        .collect()
}


#[cfg(test)]
mod tests {
    use super::*;

    fn approx(a: f64, b: f64, eps: f64) -> bool {
        (a - b).abs() < eps
    }

    #[test]
    fn neutral_temperature_is_white() {
        let (r, g, b) = temperature_gains(6500.0);
        assert!(approx(r, 1.0, 1e-6), "r = {r}");
        assert!(approx(g, 1.0, 1e-6), "g = {g}");
        assert!(approx(b, 1.0, 1e-6), "b = {b}");
    }

    #[test]
    fn warm_temperature_reduces_blue() {
        let (r, g, b) = temperature_gains(2500.0);
        assert!(r > g && g > b, "r={r} g={g} b={b}");
        assert!(r >= 0.99);
        assert!(b < 0.6);
    }

    #[test]
    fn cool_temperature_reduces_red() {
        let (r, _, b) = temperature_gains(9000.0);
        assert!(r < b);
        assert!(r < 1.0);
        assert!(b > 0.95);
    }

    #[test]
    fn identity_config_produces_identity_lut() {
        let config = ColorConfig::default();
        let (r, g, b) = build_transfer_tables(&config);
        for i in [0usize, 1, 32, 128, 200, 255] {
            let x = i as f32 / 255.0;
            assert!((r[i] - x).abs() < 1e-5, "r[{i}] = {}", r[i]);
            assert!((g[i] - x).abs() < 1e-5);
            assert!((b[i] - x).abs() < 1e-5);
        }
    }

    #[test]
    fn brightness_scales_lut_towards_zero() {
        let config = ColorConfig {
            brightness: 50.0,
            ..Default::default()
        };
        let (r, _, _) = build_transfer_tables(&config);
        assert!((r[128] - 0.5 * (128.0 / 255.0)).abs() < 1e-4);
        assert!((r[255] - 0.5).abs() < 1e-4);
    }

    #[test]
    fn luts_are_always_clamped() {
        let config = ColorConfig {
            brightness: 100.0,
            red: 100.0,
            gamma: 0.5,
            contrast: 2.0,
            ..Default::default()
        };
        let (r, g, b) = build_transfer_tables(&config);
        for table in [&r, &g, &b] {
            assert!(table.iter().all(|v| (0.0..=1.0).contains(v)));
        }
    }

    #[test]
    fn clamped_limits_are_enforced() {
        let config = ColorConfig {
            brightness: 500.0,
            color_temperature: 100,
            gamma: 99.0,
            ..Default::default()
        }
        .clamped();
        assert_eq!(config.brightness, 100.0);
        assert_eq!(config.color_temperature, 1800);
        assert_eq!(config.gamma, 3.0);
    }
}
