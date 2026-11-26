package io.ionic.starter;

import android.os.Bundle;

import com.getcapacitor.BridgeActivity;

public class MainActivity extends BridgeActivity {

    @Override
    public void onCreate(Bundle savedInstanceState) {
        // Plugin propio: cambia el ícono de la app según el ánimo del zorrito.
        registerPlugin(IconoZorroPlugin.class);
        super.onCreate(savedInstanceState);
    }

    @Override
    public void onStart() {
        super.onStart();
        IconoZorro.appVisible = true;
    }

    @Override
    public void onStop() {
        super.onStop();
        // El ícono no se cambia con la app en pantalla (Android podría cerrarla):
        // se revisa un minuto después de salir.
        IconoZorro.appVisible = false;
        IconoZorro.revisarAlSalir(this);
    }
}
