"""OpenCV/NumPy Lemo-inspired visual style shaders driven by BiRefNet foreground/background masks.
In:  BGR frame, float32 foreground mask [0..1], style_slug, optional reference palette
Out: styled BGR frame (uint8)
"""
import cv2
import numpy as np


def apply_lemo_style(frame_bgr, mask_f, style_slug: str, ref_palette=None):
    h, w = frame_bgr.shape[:2]
    m = np.clip(mask_f, 0.0, 1.0)[..., None]

    if style_slug == "blueprint":
        gray = cv2.cvtColor(frame_bgr, cv2.COLOR_BGR2GRAY)
        edges = cv2.Canny(cv2.GaussianBlur(gray, (3, 3), 0), 50, 140)
        bg = np.full_like(frame_bgr, (108, 52, 16))
        bg[::40, :] = np.clip(bg[::40, :].astype(np.int16) + 28, 0, 255).astype(np.uint8)
        bg[:, ::40] = np.clip(bg[:, ::40].astype(np.int16) + 28, 0, 255).astype(np.uint8)
        fg = np.zeros_like(frame_bgr)
        fg[..., 0] = np.clip(gray.astype(np.float32) * 1.15 + 45, 0, 255)
        fg[..., 1] = np.clip(gray.astype(np.float32) * 0.92 + 25, 0, 255)
        fg[..., 2] = np.clip(gray.astype(np.float32) * 0.55 + 10, 0, 255)
        fg[edges > 0] = (250, 248, 240)
        bg[cv2.dilate(edges, np.ones((2, 2), np.uint8)) > 0] = (220, 210, 180)
        return (fg * m + bg * (1.0 - m)).astype(np.uint8)

    if style_slug == "chalkboard":
        gray = cv2.cvtColor(frame_bgr, cv2.COLOR_BGR2GRAY)
        edges = cv2.Canny(cv2.GaussianBlur(gray, (3, 3), 0), 45, 130)
        bg = np.full_like(frame_bgr, (34, 40, 30))
        chalk = np.stack([gray, gray, gray], axis=-1).astype(np.float32) * 0.72 + 22
        chalk[edges > 0] = (223, 244, 101)
        bg[edges > 0] = (210, 215, 205)
        return np.clip(chalk * m + bg * (1.0 - m), 0, 255).astype(np.uint8)

    if style_slug == "ascii-crt":
        small = cv2.resize(frame_bgr, (max(48, w // 6), max(48, h // 6)), interpolation=cv2.INTER_LINEAR)
        pix = cv2.resize(small, (w, h), interpolation=cv2.INTER_NEAREST)
        gray = cv2.cvtColor(pix, cv2.COLOR_BGR2GRAY).astype(np.float32)
        crt = np.zeros_like(frame_bgr, dtype=np.float32)
        crt[..., 0] = np.clip(gray * 0.92, 0, 255)
        crt[..., 1] = np.clip(gray * 1.15, 0, 255)
        crt[..., 2] = np.clip(gray * 0.42, 0, 255)
        crt[::3, :, :] *= 0.62
        return np.clip(crt * m + (crt * 0.35) * (1.0 - m), 0, 255).astype(np.uint8)

    if style_slug in ("comic-history", "engraving"):
        smooth = cv2.bilateralFilter(frame_bgr, 7, 60, 60)
        quant = (smooth // 42) * 42 + 21
        gray = cv2.cvtColor(frame_bgr, cv2.COLOR_BGR2GRAY)
        edges = cv2.adaptiveThreshold(cv2.medianBlur(gray, 5), 255, cv2.ADAPTIVE_THRESH_MEAN_C, cv2.THRESH_BINARY, 9, 6)
        ink = cv2.bitwise_and(quant, quant, mask=edges)
        if style_slug == "engraving":
            g = cv2.cvtColor(ink, cv2.COLOR_BGR2GRAY)
            return np.clip(np.stack([g * 0.85 + 28, g * 0.93 + 26, g * 0.98 + 24], axis=-1), 0, 255).astype(np.uint8)
        bg = cv2.GaussianBlur(ink, (15, 15), 0)
        return np.clip(ink * m + (bg * 0.68) * (1.0 - m), 0, 255).astype(np.uint8)

    if style_slug == "dark-documentary":
        lab = cv2.cvtColor(frame_bgr, cv2.COLOR_BGR2LAB).astype(np.float32)
        lab[..., 0] = np.clip((lab[..., 0] - 128) * 1.22 + 118, 0, 255)
        graded = cv2.cvtColor(lab.astype(np.uint8), cv2.COLOR_LAB2BGR).astype(np.float32)
        bg = graded.copy()
        bg[..., 0] = np.clip(bg[..., 0] * 0.95 + 14, 0, 255)
        bg[..., 1] = np.clip(bg[..., 1] * 0.78 + 6, 0, 255)
        bg[..., 2] = np.clip(bg[..., 2] * 0.52, 0, 255)
        bg = cv2.GaussianBlur(bg.astype(np.uint8), (21, 21), 0).astype(np.float32) * 0.62
        return np.clip(graded * m + bg * (1.0 - m), 0, 255).astype(np.uint8)

    # Cel-anime / palette-guided fallback using BiRefNet backlit silhouette rim
    smooth = cv2.bilateralFilter(frame_bgr, 7, 55, 55)
    cel_fg = ((smooth // 28) * 28 + 14).astype(np.float32)
    edges = cv2.Canny(cv2.cvtColor(smooth, cv2.COLOR_BGR2GRAY), 55, 150)
    cel_fg[edges > 0] *= 0.35
    m_u8 = (np.clip(mask_f, 0.0, 1.0) * 255).astype(np.uint8)
    rim = np.clip(cv2.dilate(m_u8, np.ones((9, 9), np.uint8)).astype(np.float32) - m_u8.astype(np.float32), 0, 255) / 255.0
    bg = cv2.GaussianBlur(frame_bgr, (25, 25), 0).astype(np.float32) * 0.45
    if ref_palette is not None:
        bg = bg * 0.45 + np.array(ref_palette, dtype=np.float32).reshape(1, 1, 3) * 0.55
    else:
        bg[..., 0] = np.clip(bg[..., 0] * 1.15 + 32, 0, 255)
        bg[..., 1] = np.clip(bg[..., 1] * 0.90 + 18, 0, 255)
        bg[..., 2] = np.clip(bg[..., 2] * 0.65 + 10, 0, 255)
    out = np.clip(cel_fg * m + bg * (1.0 - m) + rim[..., None] * np.array([223.0, 244.0, 101.0]).reshape(1, 1, 3) * 0.55, 0, 255)
    if style_slug == "cel-anime-80s":
        out[::4, :, :] *= 0.92
    return out.astype(np.uint8)
