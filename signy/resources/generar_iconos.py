"""
Genera el ícono de Android (adaptativo + clásico + redondo), las pantallas de
carga (splash) y el favicon a partir de estas imágenes fuente:

  resources/zorro/<estado>.webp  una cara del Zorrito Signy por estado (feliz, serio...).
                                 "feliz" es el ícono normal; el resto son los íconos que la
                                 app pone cuando cambia el ánimo del zorrito (IconoZorro.java)
  resources/zorro/monocromo.png  silueta blanca del zorrito (ícono temático de Android 13+)

y deja también resources/icon.png: el ícono completo de 1024 px (Play Store, redes, etc.).

Uso (desde signy/):
  python resources/generar_estados_zorro.py   # solo si cambiaron las imágenes de resources/zorro/
  python resources/generar_iconos.py
Requiere: pip install pillow numpy scipy

Reglas del ícono adaptativo de Android (lienzo de 108 dp):
  - solo se ven los 72 dp del centro, recortados con la forma del celular
    (círculo, squircle, gota...), y lo seguro para todas las formas es un
    círculo de 66 dp. El zorrito se escala para caber completo en ese círculo.
"""
from __future__ import annotations

from pathlib import Path

import numpy as np
from PIL import Image, ImageDraw
from scipy.spatial import ConvexHull

from generar_estados_zorro import ESTADOS, cargar_recorte

RAIZ = Path(__file__).resolve().parents[1]
RES = RAIZ / "android/app/src/main/res"
FUENTE_MONOCROMO = RAIZ / "resources/zorro/monocromo.png"
SALIDA_ICONO = RAIZ / "resources/icon.png"

DENSIDADES = {"mdpi": 1.0, "hdpi": 1.5, "xhdpi": 2.0, "xxhdpi": 3.0, "xxxhdpi": 4.0}
DP_LIENZO = 108
DP_VISIBLE = 72
DP_SEGURO = 66          # diámetro del círculo seguro
ESCALA_MAESTRA = 16     # px por dp del dibujo maestro (1728 px), luego se reduce

# Degradado del fondo: medido sobre el fondo de las caras de resources/zorro/
# (distancia al centro de la cara, como fracción del alto del zorro → color).
# Azul un poco más claro detrás de la cabeza y azul marino en los bordes.
PERFIL = [(0.00, (20, 56, 108)), (0.30, (17, 49, 97)), (0.44, (15, 42, 85)),
          (0.53, (12, 35, 76)), (0.61, (10, 30, 68)), (0.70, (9, 28, 64)),
          (0.80, (8, 28, 63)), (0.90, (8, 28, 63)), (1.00, (8, 28, 63))]
NAVY_APP = (0x12, 0x21, 0x3B)  # --signy-ink, fondo de la app


def limpiar_frente(im: Image.Image) -> Image.Image:
    """Quita el halo casi invisible que deja el recorte y vuelve 100 % opaco el cuerpo."""
    a = np.array(im.convert("RGBA")).astype(np.float32)
    alfa = np.clip((a[..., 3] - 40.0) / (235.0 - 40.0), 0, 1)
    a[..., 3] = alfa * 255
    a[alfa == 0, :3] = 0
    return Image.fromarray(a.round().astype(np.uint8), "RGBA")


def circulo_envolvente(alfa: np.ndarray) -> tuple[float, float, float]:
    """Centro y radio del menor círculo que contiene todo lo visible (búsqueda sobre el casco convexo)."""
    ys, xs = np.where(alfa > 24)
    puntos = np.stack([xs, ys], 1).astype(np.float64)
    casco = puntos[ConvexHull(puntos).vertices]
    cx, cy = casco.mean(0)
    paso = max(alfa.shape) / 8
    radio = np.hypot(casco[:, 0] - cx, casco[:, 1] - cy).max()
    while paso > 0.25:
        mejor = (radio, cx, cy)
        for dx in (-paso, 0, paso):
            for dy in (-paso, 0, paso):
                r = np.hypot(casco[:, 0] - (cx + dx), casco[:, 1] - (cy + dy)).max()
                if r < mejor[0]:
                    mejor = (r, cx + dx, cy + dy)
        if mejor[0] < radio:
            radio, cx, cy = mejor
        else:
            paso /= 2
    return cx, cy, radio


def degradado(ancho: int, alto: int, centro: tuple[float, float], alto_zorro: float,
              borde: tuple[int, int, int] | None = None) -> Image.Image:
    yy, xx = np.mgrid[0:alto, 0:ancho].astype(np.float32)
    t = np.hypot(xx - centro[0], yy - centro[1]) / alto_zorro
    pos = np.array([p for p, _ in PERFIL], np.float32)
    cols = np.array([c for _, c in PERFIL], np.float32)
    if borde is not None:  # termina en el azul de la app en vez del azul del ícono, sin anillo
        w = np.clip((pos - 0.45) / (0.85 - 0.45), 0, 1)[:, None]
        cols = cols * (1 - w) + np.array(borde, np.float32) * w
    canal = [np.interp(t, pos, cols[:, k]) for k in range(3)]
    rgb = np.stack(canal, -1)
    return Image.fromarray(np.clip(rgb, 0, 255).round().astype(np.uint8), "RGB")


def mascara_redondeada(lado: int, radio: float) -> Image.Image:
    m = Image.new("L", (lado * 4, lado * 4), 0)
    ImageDraw.Draw(m).rounded_rectangle([0, 0, lado * 4 - 1, lado * 4 - 1], radius=radio * 4, fill=255)
    return m.resize((lado, lado), Image.LANCZOS)


def mascara_circulo(lado: int) -> Image.Image:
    m = Image.new("L", (lado * 4, lado * 4), 0)
    ImageDraw.Draw(m).ellipse([0, 0, lado * 4 - 1, lado * 4 - 1], fill=255)
    return m.resize((lado, lado), Image.LANCZOS)


def guardar(im: Image.Image, ruta: Path) -> None:
    ruta.parent.mkdir(parents=True, exist_ok=True)
    im.save(ruta, optimize=True)


ADAPTATIVO = """<?xml version="1.0" encoding="utf-8"?>
<adaptive-icon xmlns:android="http://schemas.android.com/apk/res/android">
    <background android:drawable="@mipmap/ic_launcher_background"/>
    <foreground android:drawable="@mipmap/{frente}"/>
    <monochrome android:drawable="@mipmap/ic_launcher_monochrome"/>
</adaptive-icon>
"""


def iconos_clasicos(visible: Image.Image, nombre_base: str) -> None:
    """Íconos para Android 7 y launchers antiguos: cuadrado redondeado y círculo, con el fondo incluido."""
    for nombre, f in DENSIDADES.items():
        px = round(48 * f)
        interior = round(46 * f)  # 1 dp de margen, como los íconos de Material
        for sufijo, mascara in (("", mascara_redondeada(interior, interior * 0.2)), ("_round", mascara_circulo(interior))):
            icono = visible.resize((interior, interior), Image.LANCZOS)
            icono.putalpha(mascara)
            lienzo = Image.new("RGBA", (px, px), (0, 0, 0, 0))
            lienzo.alpha_composite(icono, ((px - interior) // 2, (px - interior) // 2))
            guardar(lienzo, RES / f"mipmap-{nombre}/{nombre_base}{sufijo}.png")


def main() -> None:
    caras = {c: limpiar_frente(cargar_recorte(c)) for c in ESTADOS}
    frente = caras["feliz"]

    # Mismo encuadre para todas las caras (el círculo que las envuelve a todas),
    # así el zorrito no cambia de tamaño ni de lugar cuando el ícono cambia de estado.
    alfa_todas = np.maximum.reduce([np.array(im)[..., 3] for im in caras.values()])
    cx, cy, radio = circulo_envolvente(alfa_todas)
    ys, xs = np.where(np.array(frente)[..., 3] > 128)
    alto_zorro_src = ys.max() - ys.min()

    # ---------- dibujo maestro del ícono adaptativo (108 dp a 16 px/dp) ----------
    lado = DP_LIENZO * ESCALA_MAESTRA
    escala = (DP_SEGURO / 2 * ESCALA_MAESTRA) / radio
    m = (DP_LIENZO - DP_VISIBLE) // 2 * ESCALA_MAESTRA  # margen fuera de los 72 dp visibles

    def colocar(im: Image.Image) -> Image.Image:
        zorro = im.resize((round(im.width * escala), round(im.height * escala)), Image.LANCZOS)
        capa = Image.new("RGBA", (lado, lado), (0, 0, 0, 0))
        capa.alpha_composite(zorro, (round(lado / 2 - cx * escala), round(lado / 2 - cy * escala)))
        return capa

    capa_frente = colocar(frente)

    # Brillo detrás de la cara (centroide de la mitad de arriba del zorro feliz);
    # el mismo fondo sirve para todas las caras.
    a_f = np.array(capa_frente)[..., 3]
    ys_f, xs_f = np.where(a_f > 128)
    cara = (xs_f.mean(), ys_f.min() + (ys_f.max() - ys_f.min()) * 0.45)
    alto_zorro = alto_zorro_src * escala
    capa_fondo = degradado(lado, lado, cara, alto_zorro)

    for nombre, f in DENSIDADES.items():
        px = round(DP_LIENZO * f)
        guardar(capa_fondo.resize((px, px), Image.LANCZOS), RES / f"mipmap-{nombre}/ic_launcher_background.png")

    # ---------- capa monocromática (íconos temáticos de Android 13+) ----------
    # Android la tiñe con el color del tema, así que solo importa su forma (el
    # canal alfa). Se encaja en el mismo círculo seguro que el zorro a color.
    # Es la misma para todos los estados.
    mono = limpiar_frente(Image.open(FUENTE_MONOCROMO))
    mcx, mcy, mradio = circulo_envolvente(np.array(mono)[..., 3])
    e_mono = (DP_SEGURO / 2 * ESCALA_MAESTRA) / mradio * 0.92
    mono = mono.resize((round(mono.width * e_mono), round(mono.height * e_mono)), Image.LANCZOS)
    capa_mono = Image.new("RGBA", (lado, lado), (0, 0, 0, 0))
    capa_mono.alpha_composite(mono, (round(lado / 2 - mcx * e_mono), round(lado / 2 - mcy * e_mono)))
    for nombre, f in DENSIDADES.items():
        px = round(DP_LIENZO * f)
        guardar(capa_mono.resize((px, px), Image.LANCZOS), RES / f"mipmap-{nombre}/ic_launcher_monochrome.png")

    # ---------- un ícono por cada cara ----------
    # "feliz" es el ícono normal (ic_launcher); el resto se llama ic_zorro_<cara>
    # y lo usan los <activity-alias> de AndroidManifest.xml para cambiar el
    # ícono según la racha (ver IconoZorro.java).
    visible_feliz = None
    for estado, im in caras.items():
        base = "ic_launcher" if estado == "feliz" else f"ic_zorro_{estado}"
        capa = capa_frente if estado == "feliz" else colocar(im)
        for nombre, f in DENSIDADES.items():
            px = round(DP_LIENZO * f)
            guardar(capa.resize((px, px), Image.LANCZOS), RES / f"mipmap-{nombre}/{base}_foreground.png")
        for sufijo in ("", "_round"):
            ruta = RES / f"mipmap-anydpi-v26/{base}{sufijo}.xml"
            ruta.parent.mkdir(parents=True, exist_ok=True)
            ruta.write_text(ADAPTATIVO.format(frente=f"{base}_foreground"), encoding="utf-8")
        compuesto = capa_fondo.convert("RGBA")
        compuesto.alpha_composite(capa)
        visible = compuesto.crop((m, m, lado - m, lado - m))  # los 72 dp que se ven
        iconos_clasicos(visible, base)
        if estado == "feliz":
            visible_feliz = visible

    # ---------- pantallas de carga (splash) ----------
    for ruta in sorted(RES.glob("drawable*/splash.png")):
        ancho, alto = Image.open(ruta).size
        alto_obj = min(ancho, alto) * 0.34
        e = alto_obj / alto_zorro_src
        z = frente.resize((round(frente.width * e), round(frente.height * e)), Image.LANCZOS)
        centro = (ancho / 2, alto / 2)
        x0 = round(centro[0] - cx * e)
        y0 = round(centro[1] - cy * e)
        caja = np.where(np.array(z)[..., 3] > 128)
        cara_s = (x0 + caja[1].mean(), y0 + caja[0].min() + (caja[0].max() - caja[0].min()) * 0.45)
        fondo = degradado(ancho, alto, cara_s, alto_obj, borde=NAVY_APP).convert("RGBA")
        fondo.alpha_composite(z, (x0, y0))
        guardar(fondo.convert("RGB"), ruta)

    # ---------- ícono completo (Play Store, presentaciones, redes) ----------
    guardar(visible_feliz.convert("RGB").resize((1024, 1024), Image.LANCZOS), SALIDA_ICONO)

    # ---------- favicon de la versión web ----------
    fav = visible_feliz.resize((64, 64), Image.LANCZOS)
    fav.putalpha(mascara_redondeada(64, 14))
    guardar(fav, RAIZ / "src/assets/icon/favicon.png")

    print(f"Listo: {len(caras)} caras, círculo envolvente r={radio:.0f}px, escala {escala:.3f}")


if __name__ == "__main__":
    main()
