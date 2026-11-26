package io.ionic.starter;

import android.content.BroadcastReceiver;
import android.content.Context;
import android.content.Intent;

/**
 * Despierta para cambiar el ícono del zorrito: con las alarmas del plan, un minuto
 * después de salir de la app, al reiniciar el celular (las alarmas se borran al
 * apagarlo) y después de actualizar la app. Ver IconoZorro.
 */
public class CambioIconoReceiver extends BroadcastReceiver {
    @Override
    public void onReceive(Context contexto, Intent intent) {
        IconoZorro.aplicarSiCorresponde(contexto);
        IconoZorro.reprogramar(contexto);
    }
}
