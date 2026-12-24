package br.com.ornsoft.kymera;

import android.os.Bundle;
import androidx.core.splashscreen.SplashScreen;
import com.getcapacitor.BridgeActivity;

public class MainActivity extends BridgeActivity {

    @Override
    public void onCreate(Bundle estado) {
        SplashScreen.installSplashScreen(this);
        registerPlugin(CelularPlugin.class);
        super.onCreate(estado);
    }

    @Override
    public void onResume() {
        super.onResume();
        JogoService.comecar(this);
    }
}
