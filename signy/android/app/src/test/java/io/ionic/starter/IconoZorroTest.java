package io.ionic.starter;

import static org.junit.Assert.assertEquals;
import static org.junit.Assert.assertNull;

import android.app.AlarmManager;
import android.content.ComponentName;
import android.content.Context;
import android.content.Intent;
import android.content.pm.PackageManager;

import androidx.test.core.app.ApplicationProvider;

import org.junit.After;
import org.junit.Before;
import org.junit.Test;
import org.junit.runner.RunWith;
import org.robolectric.RobolectricTestRunner;
import org.robolectric.Shadows;
import org.robolectric.annotation.Config;
import org.robolectric.shadows.ShadowAlarmManager;

/** Pruebas del ícono que cambia con el ánimo del Zorrito Signy (IconoZorro + CambioIconoReceiver). */
@RunWith(RobolectricTestRunner.class)
@Config(sdk = 34)
public class IconoZorroTest {

    private Context contexto;
    private PackageManager pm;

    @Before
    public void preparar() {
        contexto = ApplicationProvider.getApplicationContext();
        pm = contexto.getPackageManager();
        IconoZorro.appVisible = false;
    }

    @After
    public void limpiar() {
        IconoZorro.appVisible = false;
    }

    private ComponentName alias(String nombre) {
        return new ComponentName(contexto.getPackageName(), "io.ionic.starter.Icono" + nombre);
    }

    private int estado(String nombre) {
        return pm.getComponentEnabledSetting(alias(nombre));
    }

    private void plan(String json) {
        IconoZorro.guardarPlan(contexto, json);
    }

    @Test
    public void cambiaAlIconoQueCorrespondeAhoraYApagaLosDemas() {
        long ahora = System.currentTimeMillis();
        plan("[{\"desde\":" + (ahora - 60000) + ",\"icono\":\"serio\"},{\"desde\":" + (ahora + 3600000) + ",\"icono\":\"triste\"}]");

        IconoZorro.aplicarSiCorresponde(contexto);

        assertEquals(PackageManager.COMPONENT_ENABLED_STATE_ENABLED, estado("Serio"));
        assertEquals(PackageManager.COMPONENT_ENABLED_STATE_DISABLED, estado("Feliz"));
        // Los que ya estaban apagados en el manifest no se tocan.
        assertEquals(PackageManager.COMPONENT_ENABLED_STATE_DEFAULT, estado("Triste"));
        assertEquals(PackageManager.COMPONENT_ENABLED_STATE_DEFAULT, estado("Congelado"));
    }

    @Test
    public void noCambiaNadaConLaAppEnPantalla() {
        plan("[{\"desde\":0,\"icono\":\"triste\"}]");
        IconoZorro.appVisible = true;

        IconoZorro.aplicarSiCorresponde(contexto);

        assertEquals(PackageManager.COMPONENT_ENABLED_STATE_DEFAULT, estado("Triste"));
        assertEquals(PackageManager.COMPONENT_ENABLED_STATE_DEFAULT, estado("Feliz"));
    }

    @Test
    public void ignoraUnaCaraQueNoExisteEnElManifest() {
        plan("[{\"desde\":0,\"icono\":\"dinosaurio\"}]");

        IconoZorro.aplicarSiCorresponde(contexto);

        assertEquals(PackageManager.COMPONENT_ENABLED_STATE_DEFAULT, estado("Feliz"));
    }

    @Test
    public void volverAFelizReactivaElIconoNormal() {
        plan("[{\"desde\":0,\"icono\":\"congelado\"}]");
        IconoZorro.aplicarSiCorresponde(contexto);
        plan("[{\"desde\":0,\"icono\":\"feliz\"}]");

        IconoZorro.aplicarSiCorresponde(contexto);

        assertEquals(PackageManager.COMPONENT_ENABLED_STATE_ENABLED, estado("Feliz"));
        assertEquals(PackageManager.COMPONENT_ENABLED_STATE_DISABLED, estado("Congelado"));
    }

    @Test
    public void eligeElUltimoTramoQueYaEmpezo() {
        long ahora = System.currentTimeMillis();
        plan("[{\"desde\":" + (ahora - 7200000) + ",\"icono\":\"feliz\"},"
            + "{\"desde\":" + (ahora - 60000) + ",\"icono\":\"serio\"},"
            + "{\"desde\":" + (ahora + 60000) + ",\"icono\":\"triste\"}]");

        assertEquals("serio", IconoZorro.iconoPara(contexto, ahora));
        assertNull(IconoZorro.iconoPara(contexto, ahora - 9000000));
    }

    @Test
    public void programaUnaAlarmaParaElSiguienteCambio() {
        long ahora = System.currentTimeMillis();
        long siguiente = ahora + 3600000;
        plan("[{\"desde\":" + (ahora - 1000) + ",\"icono\":\"serio\"},{\"desde\":" + siguiente + ",\"icono\":\"triste\"}]");

        IconoZorro.reprogramar(contexto);

        ShadowAlarmManager alarmas = Shadows.shadowOf((AlarmManager) contexto.getSystemService(Context.ALARM_SERVICE));
        ShadowAlarmManager.ScheduledAlarm alarma = alarmas.getNextScheduledAlarm();
        assertEquals(siguiente, alarma.triggerAtTime);
    }

    @Test
    public void laAlarmaCambiaElIconoAunqueLaAppEsteCerrada() {
        plan("[{\"desde\":0,\"icono\":\"triste\"}]");

        new CambioIconoReceiver().onReceive(contexto, new Intent(Intent.ACTION_BOOT_COMPLETED));

        assertEquals(PackageManager.COMPONENT_ENABLED_STATE_ENABLED, estado("Triste"));
        assertEquals(PackageManager.COMPONENT_ENABLED_STATE_DISABLED, estado("Feliz"));
    }
}
