package br.com.ornsoft.kymera;

import android.os.SystemClock;
import com.google.firebase.messaging.FirebaseMessagingService;
import com.google.firebase.messaging.RemoteMessage;

/** Recebe os avisos do Firebase, fora da linha das telas e com cerca de 20 segundos para terminar. */
public class AvisosService extends FirebaseMessagingService {

    /** Tempo para quem está com a conversa aberta no computador ler antes de o celular tocar. */
    private static final long CORTESIA_MS = 2_000;

    @Override
    public void onRegistered(String fid) {
        new Avisos(this).registrar(fid);
    }

    @Override
    public void onMessageReceived(RemoteMessage aviso) {
        if (MainActivity.naFrente) return;
        if ("chamada".equals(aviso.getData().get("tipo"))) {
            new Avisos(this).buscarChamadas();
            return;
        }
        if ("amizade".equals(aviso.getData().get("tipo"))) {
            new Avisos(this).buscarPedidos();
            return;
        }
        SystemClock.sleep(CORTESIA_MS);
        new Avisos(this).buscar();
    }
}
