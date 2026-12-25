package br.com.ornsoft.kymera;

import android.content.BroadcastReceiver;
import android.content.Context;
import android.content.Intent;

/** Depois de reiniciar o celular ou atualizar o Kymera, volta a mostrar o jogo aberto, se a opção estiver ligada, e a marcar os lembretes. */
public class InicioReceiver extends BroadcastReceiver {

    @Override
    public void onReceive(Context contexto, Intent aviso) {
        String acao = aviso.getAction();
        if (Intent.ACTION_BOOT_COMPLETED.equals(acao) || Intent.ACTION_MY_PACKAGE_REPLACED.equals(acao)) {
            JogoService.comecar(contexto);
            new Lembretes(contexto).marcarDeNovo();
        }
    }
}
