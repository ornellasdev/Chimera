package br.com.ornsoft.kymera;

import java.io.IOException;
import java.io.InputStream;
import java.io.OutputStream;
import java.net.HttpURLConnection;
import java.net.URL;
import java.nio.charset.StandardCharsets;
import java.util.Scanner;
import org.json.JSONException;
import org.json.JSONObject;

/** Pedidos ao servidor do Kymera feitos sem as telas abertas. */
final class Servidor {

    private static final int ESPERA_MS = 10_000;

    /** A pessoa saiu da conta, ou a sessão deixou de valer. */
    static final class SessaoVencida extends IOException {}

    /** O que foi pedido não existe mais. */
    static final class NaoExiste extends IOException {}

    private Servidor() {}

    static JSONObject pedir(String servidor, String sessao, String metodo, String caminho, JSONObject corpo)
        throws IOException, JSONException {
        HttpURLConnection pedido = (HttpURLConnection) new URL(servidor + caminho).openConnection();
        try {
            pedido.setConnectTimeout(ESPERA_MS);
            pedido.setReadTimeout(ESPERA_MS);
            pedido.setRequestMethod(metodo);
            pedido.setRequestProperty("Authorization", "Bearer " + sessao);
            if (corpo != null) {
                pedido.setDoOutput(true);
                pedido.setRequestProperty("Content-Type", "application/json");
                try (OutputStream saida = pedido.getOutputStream()) {
                    saida.write(corpo.toString().getBytes(StandardCharsets.UTF_8));
                }
            }
            int resposta = pedido.getResponseCode();
            if (resposta == 401) throw new SessaoVencida();
            if (resposta == 404) throw new NaoExiste();
            if (resposta != 200) throw new IOException("Resposta " + resposta);
            try (InputStream entrada = pedido.getInputStream(); Scanner texto = new Scanner(entrada, "UTF-8")) {
                String conteudo = texto.useDelimiter("\\A").hasNext() ? texto.next() : "{}";
                return new JSONObject(conteudo);
            }
        } finally {
            pedido.disconnect();
        }
    }
}
