package br.com.ornsoft.kymera;

import android.app.Activity;
import android.app.Instrumentation;
import android.os.Bundle;
import org.json.JSONArray;
import org.json.JSONObject;

/** Mostra a notificação de uma conversa, de uma ligação e de um pedido de amizade de mentira, com um projeto do Firebase que não existe. */
public class TesteDeAvisos extends Instrumentation {

    private long id;

    @Override
    public void onCreate(Bundle opcoes) {
        super.onCreate(opcoes);
        id = Long.parseLong(opcoes.getString("id", "1"));
        start();
    }

    @Override
    public void onStart() {
        // Esta linha de execução começa antes do `Kymera.onCreate`, e as duas ligariam o Firebase ao mesmo tempo.
        waitForIdleSync();
        try {
            JSONObject firebase = new JSONObject()
                .put("projeto", "exemplo")
                .put("remetente", "1")
                .put("app", "1:1:android:1")
                .put("chave", "exemplo");
            JSONObject ultima = new JSONObject().put("id", id).put("minha", false).put("texto", "Hoje às 21h?");
            JSONObject conversa = new JSONObject()
                .put("amigo", "bia")
                .put("nome", "Bia")
                .put("novas", 1)
                .put("ultima", ultima);
            Avisos avisos = new Avisos(getTargetContext());
            avisos.ligar("https://exemplo.invalid", firebase);
            avisos.mostrar(new JSONArray().put(conversa));
            JSONObject bia = new JSONObject().put("id", "bia").put("nome", "Bia ligando");
            JSONObject chamada = new JSONObject().put("amigo", "bia").put("pessoas", new JSONArray().put(bia));
            avisos.tocar("ana", new JSONArray().put(chamada));
            avisos.mostrarPedidos(new JSONArray().put(new JSONObject().put("id", "eva").put("nome", "Eva")));
            // Dá tempo de o Android gravar que esta mensagem já apareceu.
            Thread.sleep(1_000);
            finish(Activity.RESULT_OK, new Bundle());
        } catch (Exception erro) {
            throw new IllegalStateException(erro);
        }
    }
}
