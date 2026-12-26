package br.com.ornsoft.kymera;

import android.content.BroadcastReceiver;
import android.content.Context;
import android.content.Intent;

/** A pessoa tocou em "Recusar" na notificação de uma ligação. */
public class RecusarReceiver extends BroadcastReceiver {

    static final String AMIGO = "amigo";

    @Override
    public void onReceive(Context contexto, Intent aviso) {
        String amigo = aviso.getStringExtra(AMIGO);
        if (amigo == null) return;
        PendingResult espera = goAsync();
        new Thread(() -> {
            try {
                new Avisos(contexto).recusar(amigo);
            } finally {
                espera.finish();
            }
        }).start();
    }
}
