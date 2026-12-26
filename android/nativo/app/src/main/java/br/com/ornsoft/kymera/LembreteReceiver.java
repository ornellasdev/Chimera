package br.com.ornsoft.kymera;

import android.content.BroadcastReceiver;
import android.content.Context;
import android.content.Intent;

/** Uma partida começa em 10 minutos. */
public class LembreteReceiver extends BroadcastReceiver {

    @Override
    public void onReceive(Context contexto, Intent aviso) {
        if (aviso.getData() == null) return;
        String codigo = aviso.getData().getLastPathSegment();
        if (codigo == null) return;
        PendingResult espera = goAsync();
        new Thread(() -> {
            try {
                new Lembretes(contexto).tocar(codigo);
            } finally {
                espera.finish();
            }
        }).start();
    }
}
