package br.com.ornsoft.kymera;

import android.content.res.Configuration;
import android.os.Bundle;
import androidx.annotation.NonNull;
import androidx.core.splashscreen.SplashScreen;
import com.getcapacitor.BridgeActivity;
import com.getcapacitor.PluginHandle;

public class MainActivity extends BridgeActivity {

    /** Com as telas na frente, quem mostra as mensagens novas são elas. */
    static volatile boolean naFrente;

    @Override
    public void onCreate(Bundle estado) {
        SplashScreen.installSplashScreen(this);
        registerPlugin(CelularPlugin.class);
        super.onCreate(estado);
        bridge.getWebView().setWebChromeClient(new TelaCheia(bridge));
    }

    @Override
    public void onPictureInPictureModeChanged(boolean pequena, @NonNull Configuration configuracao) {
        super.onPictureInPictureModeChanged(pequena, configuracao);
        PluginHandle celular = bridge.getPlugin("Celular");
        if (!pequena && celular != null) ((CelularPlugin) celular.getInstance()).janelinhaFechou();
    }

    @Override
    public void onResume() {
        super.onResume();
        naFrente = true;
        new Avisos(this).limpar();
        JogoService.comecar(this);
        MusicaService.comecar(this);
    }

    @Override
    public void onPause() {
        naFrente = false;
        super.onPause();
    }
}
