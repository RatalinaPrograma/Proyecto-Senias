package io.ionic.starter;

import android.app.AlarmManager;
import android.app.PendingIntent;
import android.content.ComponentName;
import android.content.Context;
import android.content.Intent;
import android.content.SharedPreferences;
import android.content.pm.ActivityInfo;
import android.content.pm.PackageInfo;
import android.content.pm.PackageManager;
import android.util.Log;

import org.json.JSONArray;
import org.json.JSONException;
import org.json.JSONObject;

/**
 * Cambia el ícono de la app según el ánimo del Zorrito Signy (feliz, serio, triste...).
 *
 * Cómo funciona:
 * - Cada cara es un {@code <activity-alias>} de MainActivity en AndroidManifest.xml
 *   (IconoFeliz, IconoSerio...) con su propio ícono. Solo uno está activo a la vez:
 *   ese es el que el celular muestra en el escritorio.
 * - La app (src/app/services/icono-app.ts) calcula un "plan" para los próximos días:
 *   desde qué momento va cada cara (por ejemplo: serio ahora, enojado a las 21:00,
 *   triste a medianoche si no practicas). Se guarda aquí y se programa una alarma
 *   para el siguiente cambio, así el ícono cambia aunque no abras la app.
 * - El ícono NUNCA se cambia mientras la app está en pantalla: en varios celulares
 *   Android cierra la app al cambiar el alias activo. Se cambia un minuto después de
 *   salir de la app, o en la siguiente alarma.
 */
final class IconoZorro {

    private static final String TAG = "IconoZorro";
    private static final String PREFS = "signy_icono_zorro";
    private static final String CLAVE_PLAN = "plan";
    private static final int CODIGO_ALARMA_PLAN = 7301;
    private static final int CODIGO_ALARMA_SALIDA = 7302;
    private static final long ESPERA_TRAS_SALIR_MS = 60_000L;

    /** true mientras alguna pantalla de la app está visible (lo mantiene MainActivity). */
    static volatile boolean appVisible = false;

    private IconoZorro() {}

    /** Guarda el plan que manda la app: [{ "desde": epochMillis, "icono": "serio" }, ...]. */
    static void guardarPlan(Context contexto, String planJson) {
        prefs(contexto).edit().putString(CLAVE_PLAN, planJson).apply();
    }

    /** Programa la alarma del siguiente cambio de cara según el plan guardado. */
    static void reprogramar(Context contexto) {
        AlarmManager alarmas = (AlarmManager) contexto.getSystemService(Context.ALARM_SERVICE);
        if (alarmas == null) return;
        PendingIntent accion = accionAlarma(contexto, CODIGO_ALARMA_PLAN);
        long siguiente = siguienteCambio(contexto, System.currentTimeMillis());
        if (siguiente < 0) {
            alarmas.cancel(accion);
        } else {
            // Alarma no exacta (no necesita permisos especiales). Puede llegar unos
            // minutos tarde, lo que para un ícono da igual.
            alarmas.setAndAllowWhileIdle(AlarmManager.RTC, siguiente, accion);
        }
    }

    /** Al salir de la app: revisa el ícono un minuto después (si no volviste antes). */
    static void revisarAlSalir(Context contexto) {
        AlarmManager alarmas = (AlarmManager) contexto.getSystemService(Context.ALARM_SERVICE);
        if (alarmas == null) return;
        alarmas.setAndAllowWhileIdle(
            AlarmManager.RTC,
            System.currentTimeMillis() + ESPERA_TRAS_SALIR_MS,
            accionAlarma(contexto, CODIGO_ALARMA_SALIDA)
        );
    }

    /** Pone la cara que corresponde a este momento, salvo que la app esté en pantalla. */
    static void aplicarSiCorresponde(Context contexto) {
        if (appVisible) return;
        String icono = iconoPara(contexto, System.currentTimeMillis());
        if (icono != null) aplicar(contexto, icono);
    }

    private static void aplicar(Context contexto, String icono) {
        PackageManager pm = contexto.getPackageManager();
        String objetivo = nombreAlias(icono);
        ActivityInfo[] alias = aliasDeIconos(contexto);
        boolean existe = false;
        for (ActivityInfo info : alias) {
            if (info.name.equals(objetivo)) existe = true;
        }
        if (!existe) {
            Log.w(TAG, "No hay ícono para '" + icono + "' en AndroidManifest.xml");
            return;
        }
        // Primero se activa el nuevo y después se apagan los demás: si fuera al
        // revés, por un instante la app quedaría sin ícono y algunos launchers
        // borran el acceso directo del escritorio.
        for (ActivityInfo info : alias) {
            if (info.name.equals(objetivo)) cambiarEstado(pm, info, true);
        }
        for (ActivityInfo info : alias) {
            if (!info.name.equals(objetivo)) cambiarEstado(pm, info, false);
        }
    }

    private static void cambiarEstado(PackageManager pm, ActivityInfo info, boolean activar) {
        ComponentName componente = new ComponentName(info.packageName, info.name);
        int actual = pm.getComponentEnabledSetting(componente);
        boolean activo = actual == PackageManager.COMPONENT_ENABLED_STATE_ENABLED
            || (actual == PackageManager.COMPONENT_ENABLED_STATE_DEFAULT && info.enabled);
        if (activo == activar) return; // ya está como corresponde: no tocar nada
        pm.setComponentEnabledSetting(
            componente,
            activar ? PackageManager.COMPONENT_ENABLED_STATE_ENABLED : PackageManager.COMPONENT_ENABLED_STATE_DISABLED,
            PackageManager.DONT_KILL_APP
        );
    }

    /** "serio" -> "io.ionic.starter.IconoSerio" (el nombre del alias en el manifest). */
    private static String nombreAlias(String icono) {
        String paquete = IconoZorro.class.getPackage().getName();
        return paquete + ".Icono" + Character.toUpperCase(icono.charAt(0)) + icono.substring(1);
    }

    /** Todos los alias "Icono*" del manifest, estén activos o no. */
    private static ActivityInfo[] aliasDeIconos(Context contexto) {
        try {
            PackageInfo info = contexto.getPackageManager().getPackageInfo(
                contexto.getPackageName(),
                PackageManager.GET_ACTIVITIES | PackageManager.MATCH_DISABLED_COMPONENTS
            );
            String prefijo = IconoZorro.class.getPackage().getName() + ".Icono";
            java.util.List<ActivityInfo> alias = new java.util.ArrayList<>();
            if (info.activities != null) {
                for (ActivityInfo actividad : info.activities) {
                    if (actividad.targetActivity != null && actividad.name.startsWith(prefijo)) alias.add(actividad);
                }
            }
            return alias.toArray(new ActivityInfo[0]);
        } catch (PackageManager.NameNotFoundException e) {
            return new ActivityInfo[0];
        }
    }

    /** La cara del último tramo del plan que ya empezó (o null si no hay plan). */
    static String iconoPara(Context contexto, long ahora) {
        JSONArray plan = leerPlan(contexto);
        String icono = null;
        long mejor = Long.MIN_VALUE;
        for (int i = 0; i < plan.length(); i++) {
            JSONObject tramo = plan.optJSONObject(i);
            if (tramo == null) continue;
            long desde = tramo.optLong("desde", Long.MAX_VALUE);
            String cara = tramo.optString("icono", "");
            if (desde <= ahora && desde >= mejor && !cara.isEmpty()) {
                mejor = desde;
                icono = cara;
            }
        }
        return icono;
    }

    private static long siguienteCambio(Context contexto, long ahora) {
        JSONArray plan = leerPlan(contexto);
        long siguiente = -1;
        for (int i = 0; i < plan.length(); i++) {
            JSONObject tramo = plan.optJSONObject(i);
            if (tramo == null) continue;
            long desde = tramo.optLong("desde", -1);
            if (desde > ahora && (siguiente < 0 || desde < siguiente)) siguiente = desde;
        }
        return siguiente;
    }

    private static JSONArray leerPlan(Context contexto) {
        try {
            return new JSONArray(prefs(contexto).getString(CLAVE_PLAN, "[]"));
        } catch (JSONException e) {
            return new JSONArray();
        }
    }

    private static PendingIntent accionAlarma(Context contexto, int codigo) {
        Intent intent = new Intent(contexto, CambioIconoReceiver.class);
        return PendingIntent.getBroadcast(
            contexto, codigo, intent, PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE
        );
    }

    private static SharedPreferences prefs(Context contexto) {
        return contexto.getSharedPreferences(PREFS, Context.MODE_PRIVATE);
    }
}
