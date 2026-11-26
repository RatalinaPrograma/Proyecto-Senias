"""
Recorta las caras del Zorrito Signy (una por estado de ánimo) y deja listas:

  src/assets/img/zorro/<estado>.webp                        512 px, fondo transparente (dentro de la app)
  android/app/src/main/res/drawable-nodpi/zorro_<estado>.png 256 px (ícono grande de las notificaciones)
  resources/icon-foreground.png                              el estado "feliz" a resolución completa
                                                             (lo usa generar_iconos.py para el ícono de la app)

Fuentes: resources/zorro/<estado>.webp|png, generadas con IA. Pueden venir con fondo
transparente o con el fondo azul marino liso de los íconos; en ese caso se quita
el fondo con un recorte suave (sin halo azul en los bordes).

Para agregar un estado nuevo (ej. "enojado"): deja la imagen en resources/zorro/,
agrégalo a ESTADOS y corre:

    python resources/generar_estados_zorro.py
    python resources/generar_iconos.py

Requiere: pip install pillow numpy scipy
"""
from __future__ import annotations

from pathlib import Path

import numpy as np
from PIL import Image
from scipy import ndimage

RAIZ = Path(__file__).resolve().parents[1]
FUENTES = RAIZ / "resources/zorro"
SALIDA_APP = RAIZ / "src/assets/img/zorro"
SALIDA_NOTIF = RAIZ / "android/app/src/main/res/drawable-nodpi"
FRENTE_ICONO = RAIZ / "resources/icon-foreground.png"

# Estados con imagen propia. Los que todavía no tienen (enojado, cansado...) usan
# otra imagen; ese reemplazo vive en src/app/shared/animo-zorro.ts.
ESTADOS = ["feliz", "serio", "triste", "congelado"]

LADO_APP = 512
LADO_NOTIF = 256
BANDA_BORDE = 3  # px alrededor del recorte donde se calcula la transparencia parcial


def buscar_fuente(estado: str) -> Path:
    for ext in ("webp", "png"):
        ruta = FUENTES / f"{estado}.{ext}"
        if ruta.exists():
            return ruta
    raise FileNotFoundError(f"Falta la imagen de '{estado}' en {FUENTES}")


def quitar_fondo_azul(rgb: np.ndarray) -> np.ndarray:
    """RGB (float 0..255) con fondo azul marino -> RGBA con fondo transparente."""
    r, g, b = rgb[..., 0], rgb[..., 1], rgb[..., 2]
    # Azul marino del fondo (≈ #0A1E42, con un brillo más claro detrás de la
    # cabeza y alrededor de los copos de nieve). El pañuelo también es azul,
    # pero mucho más saturado: su azul es 3-4 veces su verde, el del fondo ≈ 2.
    parecido_fondo = (r < 60) & (b > r + 25) & (b < 170) & (b < 2.5 * g + 15)
    # Solo cuenta como fondo lo que está conectado con los bordes de la imagen:
    # así no se agujerea nada oscuro dentro de la cara.
    etiquetas, _ = ndimage.label(parecido_fondo)
    borde = np.unique(np.concatenate([etiquetas[0], etiquetas[-1], etiquetas[:, 0], etiquetas[:, -1]]))
    fondo = np.isin(etiquetas, borde[borde > 0])
    fondo = ndimage.binary_opening(fondo, iterations=1)

    # Color del fondo en cada punto (el degradado), estimado solo con píxeles de fondo.
    peso = ndimage.gaussian_filter(fondo.astype(np.float32), 20)
    color_fondo = np.stack(
        [ndimage.gaussian_filter(rgb[..., k] * fondo, 20) for k in range(3)], -1
    ) / np.maximum(peso, 1e-3)[..., None]
    lejos = peso < 0.02
    color_fondo[lejos] = rgb[fondo].mean(0)

    # Color "puro" del zorro cerca del borde: el del píxel interior más cercano.
    interior = ndimage.binary_erosion(~fondo, iterations=BANDA_BORDE)
    _, (iy, ix) = ndimage.distance_transform_edt(~interior, return_indices=True)
    color_frente = rgb[iy, ix]

    # Transparencia parcial en la banda del borde: cuánto del píxel es zorro
    # y cuánto es fondo (proyección sobre la recta fondo -> zorro).
    d = color_frente - color_fondo
    alfa = ((rgb - color_fondo) * d).sum(-1) / np.maximum((d * d).sum(-1), 1.0)
    alfa = np.clip(alfa, 0.0, 1.0)
    alfa[interior] = 1.0
    alfa[fondo] = 0.0

    # Quitar el azul que quedó mezclado en los píxeles del borde.
    color = color_fondo + (rgb - color_fondo) / np.maximum(alfa, 1e-3)[..., None]
    color = np.where((alfa < 0.25)[..., None], color_frente, color)
    return np.dstack([np.clip(color, 0, 255), alfa * 255])


def cargar_recorte(estado: str) -> Image.Image:
    im = Image.open(buscar_fuente(estado))
    if im.mode == "RGBA" and np.array(im)[0, 0, 3] == 0:
        return im  # ya viene con fondo transparente
    rgba = quitar_fondo_azul(np.array(im.convert("RGB")).astype(np.float32))
    return Image.fromarray(rgba.round().astype(np.uint8), "RGBA")


def caja_visible(im: Image.Image) -> tuple[int, int, int, int]:
    ys, xs = np.where(np.array(im)[..., 3] > 128)
    return xs.min(), ys.min(), xs.max() + 1, ys.max() + 1


def main() -> None:
    recortes = {e: cargar_recorte(e) for e in ESTADOS}

    # Mismo encuadre para todos: un cuadrado que contiene a todos los zorros,
    # para que al cambiar de estado la cara no "salte" de tamaño ni de lugar.
    cajas = np.array([caja_visible(im) for im in recortes.values()])
    x0, y0 = cajas[:, 0].min(), cajas[:, 1].min()
    x1, y1 = cajas[:, 2].max(), cajas[:, 3].max()
    lado = max(x1 - x0, y1 - y0) * 1.04
    cx, cy = (x0 + x1) / 2, (y0 + y1) / 2
    cuadro = tuple(round(v) for v in (cx - lado / 2, cy - lado / 2, cx + lado / 2, cy + lado / 2))

    SALIDA_APP.mkdir(parents=True, exist_ok=True)
    SALIDA_NOTIF.mkdir(parents=True, exist_ok=True)
    for estado, im in recortes.items():
        encuadrado = im.crop(cuadro)
        encuadrado.resize((LADO_APP, LADO_APP), Image.LANCZOS).save(
            SALIDA_APP / f"{estado}.webp", quality=90, method=6
        )
        encuadrado.resize((LADO_NOTIF, LADO_NOTIF), Image.LANCZOS).save(
            SALIDA_NOTIF / f"zorro_{estado}.png", optimize=True
        )
        if estado == "feliz":
            im.save(FRENTE_ICONO, optimize=True)
        print(f"{estado}: listo")


if __name__ == "__main__":
    main()
