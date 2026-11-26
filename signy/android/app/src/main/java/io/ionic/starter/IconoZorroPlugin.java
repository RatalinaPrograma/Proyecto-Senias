package io.ionic.starter;

import com.getcapacitor.JSArray;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;

/**
 * Puente con la app web (src/app/services/capacitor-plugins.ts, IconoZorroAdapter).
 * La app manda el plan de caras y aquí solo se guarda y se programa: el ícono
 * se cambia cuando sales de la app (ver IconoZorro).
 */
@CapacitorPlugin(name = "IconoZorro")
public class IconoZorroPlugin extends Plugin {

    @PluginMethod
    public void programar(PluginCall call) {
        JSArray plan = call.getArray("plan");
        if (plan == null) {
            call.reject("Falta el plan de íconos");
            return;
        }
        IconoZorro.guardarPlan(getContext(), plan.toString());
        IconoZorro.reprogramar(getContext());
        call.resolve();
    }
}
