import os
import cv2
import numpy as np
from PIL import Image, ImageEnhance, ImageOps

SRC_DIR = r"C:\Users\Kekel\.gemini\antigravity\brain\bcd14fb6-5d53-4178-ae11-02ab9542ce83\browser_sandbox\screenshots"
OUT_DIR = r"c:\Users\Kekel\Documents\5k dia 20\cleo-modas\public\assets\real"
os.makedirs(OUT_DIR, exist_ok=True)


def save_clean_photo(src_name, crop_box, out_jpg, target_size=(640, 860), centering=(0.5, 0.2)):
    im = Image.open(os.path.join(SRC_DIR, src_name)).convert("RGB")
    cropped = im.crop(crop_box)
    cropped = ImageOps.fit(cropped, target_size, method=Image.Resampling.LANCZOS, centering=centering)
    cropped = ImageEnhance.Contrast(cropped).enhance(1.05)
    cropped = ImageEnhance.Color(cropped).enhance(1.03)
    cropped = ImageEnhance.Sharpness(cropped).enhance(1.08)
    cropped.save(os.path.join(OUT_DIR, out_jpg), "JPEG", quality=92, optimize=True)


def extract_clean_silhouette(
    src_name,
    crop_box,
    fg_rect_rel,
    out_webp,
    spine_boxes=None,
    bg_boxes=None,
    size=(640, 1138),
):
    im = Image.open(os.path.join(SRC_DIR, src_name)).convert("RGB")
    cropped = im.crop(crop_box)
    cw, ch = cropped.size

    bgr = cv2.cvtColor(np.array(cropped), cv2.COLOR_RGB2BGR)
    mask = np.zeros((ch, cw), np.uint8)
    bgd_model = np.zeros((1, 65), np.float64)
    fgd_model = np.zeros((1, 65), np.float64)

    x, y, rw, rh = fg_rect_rel
    cv2.grabCut(bgr, mask, (x, y, rw, rh), bgd_model, fgd_model, 6, cv2.GC_INIT_WITH_RECT)

    # Borda externa como fundo definitivo
    mask[0:4, :] = cv2.GC_BGD
    mask[:, 0:4] = cv2.GC_BGD
    mask[:, cw - 4:cw] = cv2.GC_BGD

    for (bx0, by0, bx1, by1) in (bg_boxes or []):
        mask[max(0, by0):min(ch, by1), max(0, bx0):min(cw, bx1)] = cv2.GC_BGD

    # Apenas espinha estreita dentro do corpo como FGD definitivo, jamais regioes largas!
    for (fx0, fy0, fx1, fy1) in (spine_boxes or []):
        mask[max(0, fy0):min(ch, fy1), max(0, fx0):min(cw, fx1)] = cv2.GC_FGD

    cv2.grabCut(bgr, mask, None, bgd_model, fgd_model, 5, cv2.GC_INIT_WITH_MASK)

    fg_mask = np.where((mask == cv2.GC_FGD) | (mask == cv2.GC_PR_FGD), 255, 0).astype(np.uint8)

    # Mantem apenas o maior componente conectado
    num_labels, labels, stats, _ = cv2.connectedComponentsWithStats(fg_mask, connectivity=8)
    if num_labels > 1:
        largest = 1 + int(np.argmax(stats[1:, cv2.CC_STAT_AREA]))
        fg_mask = np.where(labels == largest, 255, 0).astype(np.uint8)

    # Fecha buracos internos somente pequenos/medios via contorno
    contours, _ = cv2.findContours(fg_mask, cv2.RETR_EXTERNAL, cv2.CHAIN_APPROX_SIMPLE)
    cv2.drawContours(fg_mask, contours, -1, 255, thickness=cv2.FILLED)

    # Erode 1px para tirar halo creme e suaviza borda
    erode_k = cv2.getStructuringElement(cv2.MORPH_ELLIPSE, (3, 3))
    fg_mask = cv2.erode(fg_mask, erode_k, iterations=1)
    alpha = cv2.GaussianBlur(fg_mask, (5, 5), 0)

    rgba_arr = np.dstack([np.array(cropped), alpha])
    rgba_im = Image.fromarray(rgba_arr, "RGBA")

    tw, th = size
    scale = min((tw * 0.86) / cw, (th * 0.94) / ch)
    nw = max(1, int(cw * scale))
    nh = max(1, int(ch * scale))
    resized = rgba_im.resize((nw, nh), Image.Resampling.LANCZOS)

    canvas = Image.new("RGBA", (tw, th), (0, 0, 0, 0))
    px = (tw - nw) // 2
    py = th - nh
    canvas.paste(resized, (px, py), resized)
    canvas.save(os.path.join(OUT_DIR, out_webp), "WEBP", quality=92, method=6)


if __name__ == "__main__":
    # Cards limpos 100% originais
    save_clean_photo("step_36_shot_1.png", (166, 218, 342, 554), "look-colete-marrom.jpg")
    save_clean_photo("step_75_shot_2.png", (376, 56, 556, 684), "look-wideleg-preta.jpg")
    save_clean_photo("step_83.png", (98, 44, 314, 684), "look-polo-sarja.jpg")
    save_clean_photo("step_83.png", (102, 44, 314, 420), "look-polo-algodao.jpg")
    save_clean_photo("step_36_shot_3.png", (96, 44, 378, 690), "look-jaqueta-diametro.jpg")

    # 1. Plush Preto (espinha fina no rosto + torso + bracos estreitos)
    extract_clean_silhouette(
        "step_63_shot_3.png",
        (280, 44, 486, 694),
        (22, 6, 174, 636),
        "runway-plush-preto.webp",
        spine_boxes=[(92, 24, 114, 100), (80, 120, 125, 360), (42, 165, 56, 245)],
        bg_boxes=[(0, 180, 22, 650), (186, 540, 206, 650), (0, 0, 58, 120), (145, 0, 206, 120)],
    )

    # Card Plush Preto com recorte limpo no estudio bege
    im_plush_fg = Image.open(os.path.join(OUT_DIR, "runway-plush-preto.webp")).convert("RGBA")
    bg_studio = Image.new("RGBA", (640, 860), (233, 213, 190, 255))
    fg_fit = ImageOps.contain(im_plush_fg.crop((20, 40, 620, 1138)), (640, 850), method=Image.Resampling.LANCZOS)
    bg_studio.paste(fg_fit, ((640 - fg_fit.width) // 2, 860 - fg_fit.height), fg_fit)
    bg_studio.convert("RGB").save(os.path.join(OUT_DIR, "look-plush-preto.jpg"), "JPEG", quality=92, optimize=True)

    # 2. Wide Leg + Blusa Branca (espinha fina na blusa branca e calca, sem pegar o fundo cinza!)
    extract_clean_silhouette(
        "step_75_shot_2.png",
        (372, 46, 558, 686),
        (20, 8, 154, 624),
        "runway-wideleg-preta.webp",
        spine_boxes=[(82, 20, 102, 80), (74, 96, 114, 240), (38, 150, 52, 220), (138, 130, 152, 220)],
        bg_boxes=[(0, 0, 32, 180), (156, 0, 186, 200), (0, 280, 26, 640), (162, 340, 186, 640)],
    )

    # 3. Polo Manga Longa + Calca Sarja (step_83)
    extract_clean_silhouette(
        "step_83.png",
        (100, 42, 316, 686),
        (22, 4, 184, 636),
        "runway-polo-sarja.webp",
        spine_boxes=[(96, 16, 122, 95), (78, 125, 148, 360)],
        bg_boxes=[(0, 0, 48, 120), (168, 0, 216, 120), (195, 420, 216, 644)],
    )

    # 4. Jaqueta Diametro Preta (step_36_shot_3)
    extract_clean_silhouette(
        "step_36_shot_3.png",
        (94, 42, 378, 692),
        (14, 6, 250, 640),
        "runway-jaqueta-diametro.webp",
        spine_boxes=[(124, 28, 156, 110), (105, 130, 180, 420)],
        bg_boxes=[(0, 0, 60, 130), (220, 0, 284, 130)],
    )

    # 5. Colete Marrom (step_36_shot_1)
    extract_clean_silhouette(
        "step_36_shot_1.png",
        (166, 218, 342, 554),
        (16, 4, 144, 330),
        "runway-colete-marrom.webp",
        spine_boxes=[(80, 12, 102, 70), (66, 92, 116, 220)],
        bg_boxes=[(0, 0, 48, 85), (132, 0, 176, 85), (0, 326, 40, 336), (136, 326, 176, 336)],
    )

    # 6. Polo Algodao Marrom (step_38 - tem os dois bracos inteiros!)
    extract_clean_silhouette(
        "step_38.png",
        (292, 44, 540, 616),
        (28, 4, 206, 566),
        "runway-polo-algodao.webp",
        spine_boxes=[(96, 14, 124, 115), (84, 145, 152, 410)],
        bg_boxes=[(0, 0, 44, 230), (185, 0, 248, 180), (0, 485, 26, 572)],
    )

    print("SILHOUETTES_OK")
