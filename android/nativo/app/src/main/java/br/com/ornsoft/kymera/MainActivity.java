package br.com.ornsoft.kymera;

import android.os.Bundle;
import androidx.core.splashscreen.SplashScreen;
import com.getcapacitor.BridgeActivity;

public class MainActivity extends BridgeActivity {

    /** Com as telas na frente, quem mostra as mensagens novas são elas. */
    static volatile boolean naFrente;

    @Override
    public void onCreate(Bundle estado) {
        SplashScreen.installSplashScreen(this);
        registerPlugin(CelularPlugin.class);
        super.onCreate(estado);
    }

    @Override
    public void onResume() {
        super.onResume();
        naFrente = true;
        new Avisos(this).limpar();
        JogoService.comecar(this);
    }

    @Override
    public void onPause() {
        naFrente = false;
        super.onPause();
    }
}
