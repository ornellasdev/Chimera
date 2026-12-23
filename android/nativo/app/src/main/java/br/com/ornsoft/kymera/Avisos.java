package br.com.ornsoft.kymera;

import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.app.PendingIntent;
import android.content.Context;
import android.content.Intent;
import android.content.SharedPreferences;
import android.net.Uri;
import android.util.Log;
import androidx.core.app.NotificationCompat;
import androidx.core.app.NotificationManagerCompat;
import com.google.firebase.FirebaseApp;
import com.google.firebase.FirebaseOptions;
import com.google.firebase.messaging.FirebaseMessaging;
import java.io.IOException;
import org.json.JSONArray;
import org.json.JSONException;
import org.json.JSONObject;

/**
 * Notificação de mensagem nova com o Kymera fechado. O Firebase só acorda o aplicativo. O texto vem
 * do servidor do Kymera, com a sessão, e não passa pelo Google.
 */
final class Avisos {

    static final String CANAL = "mensagens";

    private static final String SERVIDOR = "servidor";
    private static final String[] FIREBASE = { "projeto", "remetente", "app", "chave" };
    /** Antes do número da última mensagem já mostrada de cada conversa. */
    private static final String MOSTRADA = "mostrada:";
    private static final int NOTIFICACAO = 2;

    private final Context contexto;
    private final SharedPreferences preferencias;

    Avisos(Context contexto) {
        this.contexto = contexto;
        preferencias = contexto.getSharedPreferences("avisos", Context.MODE_PRIVATE);
    }

    /** O Firebase pode acordar o aplicativo sem nenhuma tela, então isto roda sempre que ele começa. */
    void iniciar() {
        if (preferencias.getString(FIREBASE[0], null) == null || !FirebaseApp.getApps(contexto).isEmpty()) return;
        FirebaseOptions dados = new FirebaseOptions.Builder()
            .setProjectId(preferencias.getString("projeto", ""))
            .setGcmSenderId(preferencias.getString("remetente", ""))
            .setApplicationId(preferencias.getString("app", ""))
            .setApiKey(preferencias.getString("chave", ""))
            .build();
        FirebaseApp.initializeApp(contexto, dados);
    }

    /** Registra este celular. O número dele chega em `AvisosService.onRegistered`. */
    void ligar(String servidor, JSONObject firebase) throws JSONException {
        SharedPreferences.Editor novas = preferencias.edit().putString(SERVIDOR, servidor);
        for (String campo : FIREBASE) novas.putString(campo, firebase.getString(campo));
        novas.apply();
        NotificationChannel canal = new NotificationChannel(
            CANAL,
            contexto.getString(R.string.canal_das_mensagens),
            NotificationManager.IMPORTANCE_HIGH
        );
        contexto.getSystemService(NotificationManager.class).createNotificationChannel(canal);
        iniciar();
        FirebaseMessaging.getInstance()
            .register()
            .addOnFailureListener((erro) -> Log.w("Kymera", "Registro no Firebase", erro));
    }

    /** Ao sair da conta. O servidor esquece o celular quando o Firebase diz que ele não existe mais. */
    void desligar() {
        limpar();
        if (!FirebaseApp.getApps(contexto).isEmpty()) {
            FirebaseMessaging.getInstance()
                .unregister()
                .addOnFailureListener((erro) -> Log.w("Kymera", "Saída do Firebase", erro));
        }
        preferencias.edit().clear().apply();
    }

    boolean permitidos() {
        NotificationManagerCompat notificacoes = NotificationManagerCompat.from(contexto);
        if (!notificacoes.areNotificationsEnabled()) return false;
        NotificationChannel canal = notificacoes.getNotificationChannel(CANAL);
        return canal == null || canal.getImportance() != NotificationManager.IMPORTANCE_NONE;
    }

    /** Quem abriu o Kymera já vê as mensagens nele. */
    void limpar() {
        NotificationManager notificacoes = contexto.getSystemService(NotificationManager.class);
        for (var notificacao : notificacoes.getActiveNotifications()) {
            if (notificacao.getId() == NOTIFICACAO) notificacoes.cancel(notificacao.getTag(), NOTIFICACAO);
        }
    }

    void registrar(String fid) {
        try {
            pedir("PUT", "/eu/aparelho", new JSONObject().put("fid", fid));
        } catch (IOException | JSONException erro) {
            // A próxima abertura do Kymera registra de novo.
            Log.w("Kymera", "Registro do celular", erro);
        }
    }

    /** Busca as conversas e mostra as que têm algo ainda não mostrado. */
    void buscar() {
        try {
            JSONObject resposta = pedir("GET", "/eu/conversas", null);
            if (resposta != null) mostrar(resposta.getJSONArray("conversas"));
        } catch (IOException | JSONException erro) {
            // A mensagem continua no servidor e aparece quando a pessoa abrir o Kymera.
            Log.w("Kymera", "Mensagem nova", erro);
        }
    }

    /** `null` para quem não está em uma conta. */
    private JSONObject pedir(String metodo, String caminho, JSONObject corpo) throws IOException, JSONException {
        String sessao = new Cofre(contexto).ler();
        String servidor = preferencias.getString(SERVIDOR, null);
        if (sessao == null || servidor == null) return null;
        return Servidor.pedir(servidor, sessao, metodo, caminho, corpo);
    }

    void mostrar(JSONArray conversas) throws JSONException {
        if (!permitidos()) return;
        NotificationManager notificacoes = contexto.getSystemService(NotificationManager.class);
        SharedPreferences.Editor mostradas = preferencias.edit();
        for (int i = 0; i < conversas.length(); i++) {
            JSONObject conversa = conversas.getJSONObject(i);
            String amigo = conversa.getString("amigo");
            JSONObject ultima = conversa.getJSONObject("ultima");
            // Lida em outro aparelho.
            if (conversa.getInt("novas") == 0) {
                notificacoes.cancel(amigo, NOTIFICACAO);
                continue;
            }
            long id = ultima.getLong("id");
            if (ultima.getBoolean("minha") || id <= preferencias.getLong(MOSTRADA + amigo, 0)) continue;
            mostradas.putLong(MOSTRADA + amigo, id);
            notificacoes.notify(amigo, NOTIFICACAO, notificacao(conversa, amigo, ultima.getString("texto")));
        }
        mostradas.apply();
    }

    private android.app.Notification notificacao(JSONObject conversa, String amigo, String texto) throws JSONException {
        // A tela recebe este endereço em `appUrlOpen`, como a volta do login.
        Uri lugar = Uri.parse("br.com.ornsoft.kymera:/conversa").buildUpon().appendQueryParameter("amigo", amigo).build();
        PendingIntent abrir = PendingIntent.getActivity(
            contexto,
            0,
            new Intent(Intent.ACTION_VIEW, lugar, contexto, MainActivity.class),
            PendingIntent.FLAG_IMMUTABLE
        );
        return new NotificationCompat.Builder(contexto, CANAL)
            .setSmallIcon(R.drawable.logo)
            .setContentTitle(conversa.getString("nome"))
            .setContentText(texto)
            .setStyle(new NotificationCompat.BigTextStyle().bigText(texto))
            .setNumber(conversa.getInt("novas"))
            .setCategory(NotificationCompat.CATEGORY_MESSAGE)
            .setPriority(NotificationCompat.PRIORITY_HIGH)
            .setContentIntent(abrir)
            .setAutoCancel(true)
            .build();
    }
}
