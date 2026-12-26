package br.com.ornsoft.kymera;

import android.app.Notification;
import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.app.PendingIntent;
import android.app.Service;
import android.content.BroadcastReceiver;
import android.content.Context;
import android.content.Intent;
import android.content.IntentFilter;
import android.content.SharedPreferences;
import android.content.pm.ServiceInfo;
import android.os.Build;
import android.os.Handler;
import android.os.HandlerThread;
import android.os.IBinder;
import android.os.Process;
import android.util.Log;
import androidx.core.app.NotificationCompat;
import androidx.core.app.ServiceCompat;
import androidx.core.content.ContextCompat;
import java.io.IOException;
import org.json.JSONException;
import org.json.JSONObject;

/**
 * Diz aos amigos qual música toca no Spotify do celular. Só existe depois que a pessoa liga a opção. Usa os avisos que
 * o próprio Spotify manda a outros aplicativos, se a pessoa deixar:
 * https://developer.spotify.com/documentation/android/tutorials/android-media-notifications
 */
public class MusicaService extends Service {

    private static final String CANAL = "musica";
    private static final String LIGADO = "ligado";
    private static final String SERVIDOR = "servidor";
    private static final String INVISIVEL = "invisivel";
    private static final String OUVIU = "ouviu";
    private static final int NOTIFICACAO = 6;
    private static final String MUSICA_MUDOU = "com.spotify.music.metadatachanged";
    private static final String SITUACAO_MUDOU = "com.spotify.music.playbackstatechanged";
    private static final String FAIXA = "spotify:track:";
    /** Quem pula várias músicas seguidas só conta a última. */
    private static final long CALMA_MS = 4_000;
    private static final long TENTAR_DE_NOVO_MS = 30_000;
    /** Entre uma música e outra, para o nome não sumir e voltar. */
    private static final int FOLGA_SEGUNDOS = 30;

    /** As telas abertas querem saber quando a música muda. */
    static volatile Runnable ouvinte;
    /** A música de agora, com nome, artista e faixa, ou nulo. */
    static volatile JSONObject tocando;

    private HandlerThread linha;
    private Handler tarefas;
    private String faixa;
    private String nome;
    private String artista;
    private int duracaoMs;
    private int posicaoMs;
    private long posicaoEm;
    private boolean tocaAgora;
    /** O servidor está mostrando uma música daqui. */
    private boolean avisada;

    private final Runnable avisar = this::avisar;
    private final BroadcastReceiver spotify = new BroadcastReceiver() {
        @Override
        public void onReceive(Context contexto, Intent aviso) {
            ler(aviso);
        }
    };

    static boolean ligado(Context contexto) {
        return preferencias(contexto).getBoolean(LIGADO, false);
    }

    static boolean invisivel(Context contexto) {
        return preferencias(contexto).getBoolean(INVISIVEL, false);
    }

    /** O Spotify já mandou algum aviso. Sem nenhum, falta ligar a opção dentro dele. */
    static boolean ouviu(Context contexto) {
        return preferencias(contexto).getBoolean(OUVIU, false);
    }

    static void ligar(Context contexto, String servidor) {
        preferencias(contexto).edit().putBoolean(LIGADO, true).putString(SERVIDOR, servidor).apply();
        comecar(contexto);
    }

    static void desligar(Context contexto) {
        preferencias(contexto).edit().remove(LIGADO).remove(SERVIDOR).apply();
        contexto.stopService(new Intent(contexto, MusicaService.class));
        tocando = null;
    }

    /** Volta a ouvir depois de reiniciar o celular ou de o sistema fechar o Kymera. */
    static void comecar(Context contexto) {
        if (!ligado(contexto)) return;
        try {
            ContextCompat.startForegroundService(contexto, new Intent(contexto, MusicaService.class));
        } catch (IllegalStateException erro) {
            // O sistema recusou agora. A próxima abertura do Kymera tenta de novo.
            Log.w("Kymera", "Música", erro);
        }
    }

    private static SharedPreferences preferencias(Context contexto) {
        return contexto.getSharedPreferences("musica", Context.MODE_PRIVATE);
    }

    @Override
    public void onCreate() {
        super.onCreate();
        linha = new HandlerThread("musica", Process.THREAD_PRIORITY_BACKGROUND);
        linha.start();
        tarefas = new Handler(linha.getLooper());
        IntentFilter avisos = new IntentFilter(MUSICA_MUDOU);
        avisos.addAction(SITUACAO_MUDOU);
        // Os avisos vêm de outro aplicativo. O Android não os entrega a quem só os declara no manifesto.
        ContextCompat.registerReceiver(this, spotify, avisos, null, tarefas, ContextCompat.RECEIVER_EXPORTED);
    }

    @Override
    public int onStartCommand(Intent pedido, int opcoes, int id) {
        int tipo = Build.VERSION.SDK_INT >= 34 ? ServiceInfo.FOREGROUND_SERVICE_TYPE_SPECIAL_USE : 0;
        try {
            ServiceCompat.startForeground(this, NOTIFICACAO, notificacao(), tipo);
        } catch (IllegalStateException | SecurityException erro) {
            Log.w("Kymera", "Música", erro);
            stopSelf();
            return START_NOT_STICKY;
        }
        return START_STICKY;
    }

    @Override
    public void onDestroy() {
        unregisterReceiver(spotify);
        linha.quit();
        tocando = null;
        super.onDestroy();
    }

    @Override
    public IBinder onBind(Intent pedido) {
        return null;
    }

    private void ler(Intent aviso) {
        if (!ouviu(this)) preferencias(this).edit().putBoolean(OUVIU, true).apply();
        if (aviso.hasExtra("id")) faixa = aviso.getStringExtra("id");
        if (aviso.hasExtra("track")) nome = aviso.getStringExtra("track");
        if (aviso.hasExtra("artist")) artista = aviso.getStringExtra("artist");
        if (aviso.hasExtra("length")) duracaoMs = aviso.getIntExtra("length", 0);
        if (aviso.hasExtra("playbackPosition")) posicaoMs = aviso.getIntExtra("playbackPosition", 0);
        else if (MUSICA_MUDOU.equals(aviso.getAction())) posicaoMs = 0;
        posicaoEm = aviso.getLongExtra("timeSent", System.currentTimeMillis());
        // Uma música nova sem dizer a situação está começando.
        tocaAgora = aviso.getBooleanExtra("playing", MUSICA_MUDOU.equals(aviso.getAction()) || tocaAgora);
        tarefas.removeCallbacks(avisar);
        tarefas.postDelayed(avisar, CALMA_MS);
        mudar();
    }

    /** Podcasts, anúncios e arquivos do próprio celular não têm o número de uma faixa. */
    private void mudar() {
        boolean musica = tocaAgora && faixa != null && faixa.startsWith(FAIXA) && nome != null && artista != null;
        try {
            tocando = musica
                ? new JSONObject().put("nome", nome).put("artista", artista).put("faixa", faixa.substring(FAIXA.length()))
                : null;
        } catch (JSONException erro) {
            tocando = null;
        }
        Runnable telas = ouvinte;
        if (telas != null) telas.run();
    }

    /** Quanto falta para a música acabar. Depois disso, o servidor a esquece, mesmo sem outro aviso. */
    private int segundosQueFaltam() {
        // A página do Spotify fala em segundos, mas ele manda milissegundos.
        int duracao = duracaoMs < 10_000 ? duracaoMs * 1000 : duracaoMs;
        long passou = posicaoMs + Math.max(0, System.currentTimeMillis() - posicaoEm);
        return (int) Math.max(0, (duracao - passou) / 1000) + FOLGA_SEGUNDOS;
    }

    private void avisar() {
        JSONObject musica = tocando;
        // Sem música, basta dizer uma vez.
        if (musica == null && !avisada) return;
        String sessao = new Cofre(this).ler();
        String servidor = preferencias(this).getString(SERVIDOR, null);
        if (sessao == null || servidor == null) {
            desligar(this);
            return;
        }
        try {
            JSONObject corpo = new JSONObject()
                .put("musica", musica == null ? JSONObject.NULL : musica)
                .put("segundos", segundosQueFaltam());
            JSONObject resposta = Servidor.pedir(servidor, sessao, "POST", "/eu/musica", corpo);
            // A pessoa pode ter desligado durante o pedido.
            if (ligado(this)) preferencias(this).edit().putBoolean(INVISIVEL, resposta.optBoolean(INVISIVEL)).apply();
            avisada = musica != null;
        } catch (Servidor.SessaoVencida erro) {
            desligar(this);
        } catch (IOException | JSONException erro) {
            Log.w("Kymera", "Música", erro);
            tarefas.removeCallbacks(avisar);
            tarefas.postDelayed(avisar, TENTAR_DE_NOVO_MS);
        }
    }

    private Notification notificacao() {
        NotificationChannel canal = new NotificationChannel(
            CANAL,
            Idioma.texto(this, R.string.canal_da_musica),
            NotificationManager.IMPORTANCE_MIN
        );
        getSystemService(NotificationManager.class).createNotificationChannel(canal);
        PendingIntent abrir = PendingIntent.getActivity(
            this,
            0,
            new Intent(this, MainActivity.class),
            PendingIntent.FLAG_IMMUTABLE
        );
        return new NotificationCompat.Builder(this, CANAL)
            .setSmallIcon(R.drawable.logo)
            .setContentTitle(Idioma.texto(this, R.string.aviso_da_musica))
            .setContentIntent(abrir)
            .setOngoing(true)
            .setSilent(true)
            .build();
    }
}
