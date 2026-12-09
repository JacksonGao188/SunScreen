//! Screen content statistics used by smart brightness.
//!
//! The adapter captures a downscaled screenshot into an 8-bit BGRA buffer and
//! hands it to [`analyze_bgra8`]. Only aggregate ratios leave this module; no
//! pixel data is persisted or sent anywhere.
//!
//! Ratios are not a hard "near white vs near black" pixel count. Every pixel
//! contributes continuously:
//!
//! * whiteness = luminance²
//! * blackness = (1 - luminance)²
//!
//! A pure white pixel adds 1.0 to the white side, a pure black pixel adds 1.0
//! to the black side, and every tone in between (including 50% gray, which
//! adds 0.25 to both) participates proportionally instead of being discarded.
//!
//! The sample also exposes mean luminance, the specular-highlight fraction and
//! normalized RMS contrast; the frontend combines them into the comfort score
//! `S = 0.4L + 0.3W + 0.2H + 0.1C` and derives the brightness target from it.

use crate::models::ScreenSample;

/// Luminance at or above which a pixel counts as a specular highlight.
pub const HIGHLIGHT_LUMINANCE: f64 = 0.90;

/// Perceptual luminance of an sRGB pixel (0..1), BT.709 weights.
#[inline]
fn luminance(r: u8, g: u8, b: u8) -> f64 {
    (0.2126 * f64::from(r) + 0.7152 * f64::from(g) + 0.0722 * f64::from(b)) / 255.0
}

/// Continuous weight of one luminance value towards each side.
#[inline]
fn weights(value: f64) -> (f64, f64) {
    let dark = 1.0 - value;
    (value * value, dark * dark)
}

/// Computes weighted white / black ratios of a BGRA8 bitmap.
///
/// `bytes_per_row` may be larger than `width * 4` (the capture buffer can be
/// padded); rows are read at the given stride.
pub fn analyze_bgra8(
    data: &[u8],
    width: usize,
    height: usize,
    bytes_per_row: usize,
) -> ScreenSample {
    let total = width.saturating_mul(height);
    if width == 0 || height == 0 || bytes_per_row < width * 4 || total == 0 {
        return ScreenSample::default();
    }

    let mut white = 0.0f64;
    let mut black = 0.0f64;
    let mut luminance_sum = 0.0f64;
    let mut luminance_sq_sum = 0.0f64;
    let mut highlights = 0u64;

    for y in 0..height {
        let row_start = y * bytes_per_row;
        for x in 0..width {
            let idx = row_start + x * 4;
            // BGRA, little-endian byte order as produced by ScreenCaptureKit.
            let Some(pixel) = data.get(idx..idx + 4) else {
                continue;
            };
            let value = luminance(pixel[2], pixel[1], pixel[0]);
            let (white_weight, black_weight) = weights(value);
            white += white_weight;
            black += black_weight;
            luminance_sum += value;
            luminance_sq_sum += value * value;
            if value >= HIGHLIGHT_LUMINANCE {
                highlights += 1;
            }
        }
    }

    let total = total as f64;
    let mean = luminance_sum / total;
    // RMS contrast: standard deviation of luminance, scaled so a pure
    // black/white 50/50 image reaches 1.0.
    let variance = (luminance_sq_sum / total - mean * mean).max(0.0);
    let contrast = (variance.sqrt() * 2.0).clamp(0.0, 1.0);

    ScreenSample {
        white_ratio: (white / total).clamp(0.0, 1.0),
        black_ratio: (black / total).clamp(0.0, 1.0),
        mean_luminance: mean.clamp(0.0, 1.0),
        highlight_ratio: (highlights as f64 / total).clamp(0.0, 1.0),
        contrast,
        sample_count: total as u32,
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    fn bitmap(pixels: &[[u8; 3]]) -> Vec<u8> {
        let mut data = Vec::with_capacity(pixels.len() * 4);
        for [r, g, b] in pixels {
            data.extend_from_slice(&[*b, *g, *r, 255]);
        }
        data
    }

    fn gray(value: u8) -> [u8; 3] {
        [value, value, value]
    }

    #[test]
    fn all_white_counts_as_white() {
        let data = bitmap(&[[255, 255, 255]; 4]);
        let sample = analyze_bgra8(&data, 2, 2, 8);
        assert_eq!(sample.sample_count, 4);
        assert!((sample.white_ratio - 1.0).abs() < 1e-9);
        assert!(sample.black_ratio < 1e-9);
        assert!((sample.mean_luminance - 1.0).abs() < 1e-9);
        assert!((sample.highlight_ratio - 1.0).abs() < 1e-9);
        assert!(sample.contrast < 1e-9);
    }

    #[test]
    fn all_black_counts_as_black() {
        let data = bitmap(&[[0, 0, 0]; 4]);
        let sample = analyze_bgra8(&data, 2, 2, 8);
        assert_eq!(sample.white_ratio, 0.0);
        assert!((sample.black_ratio - 1.0).abs() < 1e-9);
        assert_eq!(sample.mean_luminance, 0.0);
        assert_eq!(sample.highlight_ratio, 0.0);
        assert!(sample.contrast < 1e-9);
    }

    #[test]
    fn mid_gray_contributes_to_both_sides() {
        let data = bitmap(&[gray(128); 4]);
        let sample = analyze_bgra8(&data, 2, 2, 8);
        // Luminance ~0.502, so each side receives ~0.25.
        assert!((sample.white_ratio - 0.252).abs() < 0.01);
        assert!((sample.black_ratio - 0.248).abs() < 0.01);
        assert!((sample.mean_luminance - 0.502).abs() < 0.01);
        assert_eq!(sample.highlight_ratio, 0.0);
        assert!(sample.contrast < 1e-9);
    }

    #[test]
    fn dark_gray_leaves_brightness_alone() {
        let data = bitmap(&[gray(60); 4]);
        let sample = analyze_bgra8(&data, 2, 2, 8);
        assert!(sample.black_ratio > sample.white_ratio * 4.0);
    }

    #[test]
    fn light_gray_counts_mostly_as_white() {
        let data = bitmap(&[gray(210); 4]);
        let sample = analyze_bgra8(&data, 2, 2, 8);
        assert!(sample.white_ratio > 0.6);
        assert!(sample.black_ratio < 0.05);
    }

    #[test]
    fn mixes_weighted_ratios() {
        let data = bitmap(&[gray(255), gray(0), gray(128), gray(250)]);
        let sample = analyze_bgra8(&data, 2, 2, 8);
        // (1 + 0 + 0.252 + 0.961) / 4
        assert!((sample.white_ratio - 0.553).abs() < 0.005);
        // (0 + 1 + 0.248 + 0.0004) / 4
        assert!((sample.black_ratio - 0.312).abs() < 0.005);
        assert!((sample.highlight_ratio - 0.5).abs() < 1e-9);
        assert!((sample.contrast - 0.82).abs() < 0.01);
    }

    #[test]
    fn respects_padded_rows() {
        // Two pixels per row plus four bytes of padding.
        let mut data = Vec::new();
        for _ in 0..2 {
            data.extend_from_slice(&[255, 255, 255, 255]); // white
            data.extend_from_slice(&[0, 0, 0, 255]); // black
            data.extend_from_slice(&[9, 9, 9, 9]); // padding
        }
        let sample = analyze_bgra8(&data, 2, 2, 12);
        assert_eq!(sample.sample_count, 4);
        assert!((sample.white_ratio - 0.5).abs() < 1e-9);
        assert!((sample.black_ratio - 0.5).abs() < 1e-9);
        assert!((sample.highlight_ratio - 0.5).abs() < 1e-9);
        assert!((sample.contrast - 1.0).abs() < 1e-9);
    }

    #[test]
    fn rejects_invalid_dimensions() {
        assert_eq!(analyze_bgra8(&[], 0, 0, 0).sample_count, 0);
        assert_eq!(analyze_bgra8(&[0; 4], 2, 2, 4).sample_count, 0);
    }
}
