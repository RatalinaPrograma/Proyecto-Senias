# Ícono del Zorrito Signy que cambia según tu racha

En Android, el ícono de la app cambia con el ánimo del zorrito, como el búho de Duolingo:

| Situación | Cara del ícono |
|---|---|
| Ya hiciste tu lección de hoy | feliz |
| Tienes racha y todavía no practicas hoy | serio |
| Son más de las 21:00 y la racha se puede perder | enojado (por ahora usa la cara seria) |
| Se cortó la racha | triste |
| Un congelador salvó tu racha | congelado |
| Te quedaste sin vidas | cansado (por ahora usa la cara triste) |

El ícono cambia **aunque no abras la app**: la app deja programado un plan para los
próximos 3 días (por ejemplo: serio mañana, triste pasado mañana si no practicas) y
Android lo va aplicando con alarmas.

## Cómo funciona

- `src/app/shared/animo-zorro.ts`: decide el ánimo (`calcularAnimoZorro`) y arma el plan (`planAnimoZorro`).
- `src/app/services/icono-app.ts`: manda el plan a Android desde el Home y al terminar una lección.
- `android/.../IconoZorro.java`, `IconoZorroPlugin.java`, `CambioIconoReceiver.java`: guardan el plan,
  programan las alarmas y cambian el ícono.
- `AndroidManifest.xml`: un `<activity-alias>` por cara (`IconoFeliz`, `IconoSerio`...). Solo uno está activo.

**El ícono nunca cambia con la app abierta** (Android podría cerrarla). Cambia más o menos
**un minuto después de salir de la app**, o cuando llega la hora del siguiente cambio.

## Probarlo en un celular

1. `npm run build && npx cap sync android`, y abre `android/` en Android Studio.
2. Instala la app y entra al Home (eso manda el plan).
3. Sal de la app, espera un minuto y mira el ícono:
   - si no has practicado hoy y tienes racha, debería estar **serio**;
   - haz una lección, sal, espera un minuto: vuelve a **feliz**.

### Ojo con el botón "Run" de Android Studio

Cuando el ícono no es el feliz, el alias `IconoFeliz` queda apagado y Android Studio puede
fallar al abrir la app con el error *"Activity class ... IconoFeliz does not exist"*. La app
está instalada igual; ábrela tocando su ícono. Para que "Run" funcione siempre:
**Run → Edit Configurations → app → Launch: Specified Activity → `io.ionic.starter.MainActivity`**.

Además, el launcher puede tardar unos segundos en mostrar el ícono nuevo, y en algunos
celulares el acceso directo del escritorio se mueve o hay que volver a ponerlo.

## Agregar una cara nueva (ej. enojado)

1. Deja la imagen en `resources/zorro/enojado.webp` (fondo azul o transparente, mismo estilo).
2. Agrega `"enojado"` a `ESTADOS` en `resources/generar_estados_zorro.py`.
3. Corre (desde `signy/`): `python resources/generar_estados_zorro.py` y `python resources/generar_iconos.py`.
4. En `AndroidManifest.xml` copia un bloque `<activity-alias>` y cámbialo a `.IconoEnojado` con
   `@mipmap/ic_zorro_enojado` y `@mipmap/ic_zorro_enojado_round` (deja `android:enabled="false"`).
5. En `src/app/shared/animo-zorro.ts`, en `CARA`, cambia `enojado: 'serio'` por `enojado: 'enojado'`.
