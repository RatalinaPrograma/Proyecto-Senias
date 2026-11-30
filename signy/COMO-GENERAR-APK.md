# Cómo generar la APK oficial de Signy

La APK de *release* sale firmada con la llave del equipo y con el ID `cl.signy.app`
(antes era `io.ionic.starter`, el de la plantilla de Ionic). Como el ID cambió, en un
celular que tenía la versión vieja se instala como otra app: desinstala la vieja.

## 1. Crear la llave de firma (una sola vez)

Desde `signy/android`:

```bash
keytool -genkeypair -v -keystore signy-release.jks -alias signy -keyalg RSA -keysize 2048 -validity 10000
```

Pide una contraseña y unos datos (nombre, organización...). **Guarden el archivo
`signy-release.jks` y la contraseña en un lugar seguro y compartido del equipo**: sin
esa llave no se puede publicar una actualización que se instale encima de esta APK.

Después crea `signy/android/keystore.properties` con:

```properties
storeFile=signy-release.jks
storePassword=LA_CONTRASEÑA
keyAlias=signy
keyPassword=LA_CONTRASEÑA
```

Los dos archivos están en `.gitignore`: nunca se suben al repo.

## 2. Compilar

```bash
cd signy
npm ci
npm run build
npx cap sync android
cd android
./gradlew assembleRelease
```

(En Windows: `gradlew.bat assembleRelease`. También sirve Android Studio:
*Build → Generate Signed App Bundle / APK → APK → release*.)

La APK queda en `signy/android/app/build/outputs/apk/release/app-release.apk`.
Si no existe `keystore.properties`, sale `app-release-unsigned.apk`, que Android
no deja instalar.

## 3. Probarla antes de repartirla

- Instálala en un celular limpio (sin la versión de desarrollo) y prueba: registro,
  inicio de sesión, una lección completa con la cámara y el ícono del zorrito.
- La cámara ya no descarga MediaPipe de internet: el WASM y el modelo de manos van
  dentro de la APK (`assets/mediapipe/wasm` y `assets/modelos/hand_landmarker.task`).
  La app igual necesita internet para iniciar sesión y cargar las lecciones.

## 4. Cambios en Supabase que acompañan esta versión

- Correr `supabase/migrations/20261130120000_proteger_inserts.sql` en el SQL Editor.
- Volver a publicar la función de recuperación de contraseña:
  `supabase functions deploy password-reset`.

## Para la siguiente versión

Sube `versionCode` (y `versionName`) en `android/app/build.gradle` y firma con la
misma llave: así se instala encima de la anterior sin perder nada.
