package br.com.ornsoft.kymera;

import android.view.View;
import android.view.ViewGroup;
import android.view.Window;
import android.view.WindowManager;
import androidx.core.view.WindowCompat;
import androidx.core.view.WindowInsetsCompat;
import androidx.core.view.WindowInsetsControllerCompat;
import com.getcapacitor.Bridge;
import com.getcapacitor.BridgeWebChromeClient;

/** Deixa uma transmissão ocupar a tela toda, o que o Capacitor sozinho recusa. */
class TelaCheia extends BridgeWebChromeClient {

    private final Window janela;
    private View aberta;
    private CustomViewCallback aoFechar;

    TelaCheia(Bridge bridge) {
        super(bridge);
        janela = bridge.getActivity().getWindow();
    }

    @Override
    public void onShowCustomView(View tela, CustomViewCallback avisar) {
        if (aberta != null) {
            avisar.onCustomViewHidden();
            return;
        }
        aberta = tela;
        aoFechar = avisar;
        int tudo = ViewGroup.LayoutParams.MATCH_PARENT;
        ((ViewGroup) janela.getDecorView()).addView(tela, new ViewGroup.LayoutParams(tudo, tudo));
        janela.addFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON);
        WindowInsetsControllerCompat barras = barras();
        barras.setSystemBarsBehavior(WindowInsetsControllerCompat.BEHAVIOR_SHOW_TRANSIENT_BARS_BY_SWIPE);
        barras.hide(WindowInsetsCompat.Type.systemBars());
    }

    @Override
    public void onHideCustomView() {
        if (aberta == null) return;
        ((ViewGroup) janela.getDecorView()).removeView(aberta);
        aberta = null;
        janela.clearFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON);
        barras().show(WindowInsetsCompat.Type.systemBars());
        aoFechar.onCustomViewHidden();
    }

    private WindowInsetsControllerCompat barras() {
        return WindowCompat.getInsetsController(janela, janela.getDecorView());
    }
}
