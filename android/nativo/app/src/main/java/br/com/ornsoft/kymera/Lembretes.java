package br.com.ornsoft.kymera;

import android.app.AlarmManager;
import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.app.PendingIntent;
import android.content.Context;
import android.content.Intent;
import android.content.SharedPreferences;
import android.net.Uri;
import android.text.format.DateFormat;
import android.util.Log;
import androidx.core.app.NotificationCompat;
import androidx.core.app.NotificationManagerCompat;
import java.util.Date;
import org.json.JSONArray;
import org.json.JSONException;
import org.json.JSONObject;

/** Lembretes das partidas, que tocam 10 minutos antes mesmo com o Kymera fechado. */
final class Lembretes {

    private static final String CANAL = "partidas";
    private static final String LISTA = "lista";
    private static final int NOTIFICACAO = 5;
    private static final long ANTES_MS = 10 * 60_000;

    private final Context contexto;
    private final SharedPreferences preferencias;

    Lembretes(Context contexto) {
        this.contexto = contexto;
        preferencias = contexto.getSharedPreferences("lembretes", Context.MODE_PRIVATE);
    }

    /** Troca todos os lembretes. A lista fica guardada, porque reiniciar o celular apaga os alarmes. */
    void trocar(JSONArray novos) throws JSONException {
        AlarmManager alarmes = contexto.getSystemService(AlarmManager.class);
        JSONArray antigos = lista();
        for (int i = 0; i < antigos.length(); i++) {
            alarmes.cancel(alarme(antigos.getJSONObject(i).getString("codigo")));
        }
        preferencias.edit().putString(LISTA, novos.toString()).apply();
        marcar(novos);
    }

    void marcarDeNovo() {
        try {
            marcar(lista());
        } catch (JSONException erro) {
            Log.w("Kymera", "Lembretes", erro);
        }
    }

    private void marcar(JSONArray lembretes) throws JSONException {
        AlarmManager alarmes = contexto.getSystemService(AlarmManager.class);
        for (int i = 0; i < lembretes.length(); i++) {
            JSONObject lembrete = lembretes.getJSONObject(i);
            long hora = lembrete.getLong("quando") - ANTES_MS;
            // Quem marca uma partida para daqui a 5 minutos não precisa do lembrete.
            if (hora <= System.currentTimeMillis()) continue;
            // Um alarme na hora exata pede uma permissão a mais. Este pode atrasar alguns minutos com o celular parado.
            alarmes.setAndAllowWhileIdle(AlarmManager.RTC_WAKEUP, hora, alarme(lembrete.getString("codigo")));
        }
    }

    /** Chamado pelo alarme, fora da linha de execução principal. */
    void tocar(String codigo) {
        try {
            JSONArray lembretes = lista();
            for (int i = 0; i < lembretes.length(); i++) {
                JSONObject lembrete = lembretes.getJSONObject(i);
                if (!lembrete.getString("codigo").equals(codigo)) continue;
                if (lembrete.getLong("quando") > System.currentTimeMillis() && new Avisos(contexto).vaiAPartida(codigo)) {
                    mostrar(lembrete);
                }
            }
        } catch (JSONException erro) {
            Log.w("Kymera", "Lembrete", erro);
        }
    }

    void mostrar(JSONObject lembrete) throws JSONException {
        NotificationManager notificacoes = contexto.getSystemService(NotificationManager.class);
        notificacoes.createNotificationChannel(
            new NotificationChannel(CANAL, Idioma.texto(contexto, R.string.canal_das_partidas), NotificationManager.IMPORTANCE_HIGH)
        );
        if (!NotificationManagerCompat.from(contexto).areNotificationsEnabled()) return;
        String codigo = lembrete.getString("codigo");
        String hora = DateFormat.getTimeFormat(contexto).format(new Date(lembrete.getLong("quando")));
        PendingIntent abrir = PendingIntent.getActivity(
            contexto,
            0,
            new Intent(Intent.ACTION_VIEW, Uri.parse("kymera://partida/" + codigo), contexto, MainActivity.class),
            PendingIntent.FLAG_IMMUTABLE
        );
        notificacoes.notify(
            codigo,
            NOTIFICACAO,
            new NotificationCompat.Builder(contexto, CANAL)
                .setSmallIcon(R.drawable.logo)
                .setContentTitle(Idioma.texto(contexto, R.string.partida_comeca, lembrete.getString("titulo"), hora))
                .setContentText(lembrete.getString("jogo"))
                .setCategory(NotificationCompat.CATEGORY_REMINDER)
                .setPriority(NotificationCompat.PRIORITY_HIGH)
                .setContentIntent(abrir)
                .setAutoCancel(true)
                .build()
        );
    }

    private JSONArray lista() throws JSONException {
        return new JSONArray(preferencias.getString(LISTA, "[]"));
    }

    /** O endereço separa um alarme do outro. */
    private PendingIntent alarme(String codigo) {
        Intent aviso = new Intent(contexto, LembreteReceiver.class).setData(Uri.parse("kymera://partida/" + codigo));
        return PendingIntent.getBroadcast(contexto, 0, aviso, PendingIntent.FLAG_IMMUTABLE);
    }
}
