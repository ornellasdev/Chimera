package br.com.ornsoft.kymera;

import android.app.AppOpsManager;
import android.app.Notification;
import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.app.PendingIntent;
import android.app.Service;
import android.app.usage.UsageEvents;
import android.app.usage.UsageStatsManager;
import android.content.BroadcastReceiver;
import android.content.Context;
import android.content.Intent;
import android.content.IntentFilter;
import android.content.SharedPreferences;
import android.content.pm.ApplicationInfo;
import android.content.pm.PackageManager;
import android.content.pm.ServiceInfo;
import android.os.Build;
import android.os.Handler;
import android.os.HandlerThread;
import android.os.IBinder;
import android.os.PowerManager;
import android.os.Process;
import android.util.Log;
import androidx.core.app.NotificationCompat;
import androidx.core.app.ServiceCompat;
import androidx.core.content.ContextCompat;
import java.io.IOException;
import java.io.InputStream;
import java.io.OutputStream;
import java.net.HttpURLConnection;
import java.net.URL;
import java.nio.charset.StandardCharsets;
import java.util.Scanner;
import org.json.JSONException;
import org.json.JSONObject;

/**
 * Diz aos amigos qual jogo está aberto no celular. Só existe depois que a pessoa liga a opção.
 * É um serviço nativo porque o Android congela as telas do Kymera durante o jogo.
 */
public class JogoService extends Service {

    private static final String CANAL = "jogo";
    private static final String LIGADO = "ligado";
    private static final String SERVIDOR = "servidor";
    private static final String INVISIVEL = "invisivel";
    private static final int NOTIFICACAO = 1;
    private static final int NOME_MAXIMO = 120;
    private static final long OLHAR_MS = 20_000;
    /** O servidor esquece o jogo depois de 7 minutos sem aviso. */
    private static final long REPETIR_MS = 180_000;
    /** Responder uma mensagem no meio do jogo não conta como sair dele. */
    private static final long TOLERANCIA_MS = 120_000;
    /** Na primeira vez, o jogo pode ter sido aberto há bastante tempo. */
    private static final long HISTORICO_MS = 6 * 3_600_000;

    private HandlerThread linha;
    private Handler tarefas;
    private Cofre cofre;
    private long desde;
    private String naFrente;
    private String jogo;
    private long vistoEm;
    private String avisado;
    private long avisadoEm;

    private final Runnable olhar = this::olhar;
    private final BroadcastReceiver tela = new BroadcastReceiver() {
        @Override
        public void onReceive(Context contexto, Intent aviso) {
            tarefas.removeCallbacks(olhar);
            // Com a tela apagada nada roda, e o servidor esquece o jogo sozinho.
            if (Intent.ACTION_SCREEN_ON.equals(aviso.getAction())) tarefas.post(olhar);
        }
    };

    static boolean ligado(Context contexto) {
        return preferencias(contexto).getBoolean(LIGADO, false);
    }

    static boolean invisivel(Context contexto) {
        return preferencias(contexto).getBoolean(INVISIVEL, false);
    }

    /** O "Acesso ao uso", que só a pessoa pode dar, nas configurações do Android. */
    static boolean permitido(Context contexto) {
        AppOpsManager permissoes = contexto.getSystemService(AppOpsManager.class);
        int modo = permissoes.checkOpNoThrow(
            AppOpsManager.OPSTR_GET_USAGE_STATS,
            Process.myUid(),
            contexto.getPackageName()
        );
        return modo == AppOpsManager.MODE_ALLOWED;
    }

    static void ligar(Context contexto, String servidor) {
        preferencias(contexto).edit().putBoolean(LIGADO, true).putString(SERVIDOR, servidor).apply();
        comecar(contexto);
    }

    static void desligar(Context contexto) {
        preferencias(contexto).edit().clear().apply();
        contexto.stopService(new Intent(contexto, JogoService.class));
    }

    /** Volta a olhar depois de reiniciar o celular ou de o sistema fechar o Kymera. */
    static void comecar(Context contexto) {
        if (!ligado(contexto) || !permitido(contexto)) return;
        try {
            ContextCompat.startForegroundService(contexto, new Intent(contexto, JogoService.class));
        } catch (IllegalStateException erro) {
            // O sistema recusou agora. A próxima abertura do Kymera tenta de novo.
            Log.w("Kymera", "Jogo aberto", erro);
        }
    }

    private static SharedPreferences preferencias(Context contexto) {
        return contexto.getSharedPreferences("jogo", Context.MODE_PRIVATE);
    }

    @Override
    public void onCreate() {
        super.onCreate();
        cofre = new Cofre(this);
        desde = System.currentTimeMillis() - HISTORICO_MS;
        linha = new HandlerThread("jogo", Process.THREAD_PRIORITY_BACKGROUND);
        linha.start();
        tarefas = new Handler(linha.getLooper());
        IntentFilter avisos = new IntentFilter(Intent.ACTION_SCREEN_ON);
        avisos.addAction(Intent.ACTION_SCREEN_OFF);
        ContextCompat.registerReceiver(this, tela, avisos, ContextCompat.RECEIVER_NOT_EXPORTED);
    }

    @Override
    public int onStartCommand(Intent pedido, int opcoes, int id) {
        int tipo = Build.VERSION.SDK_INT >= 34 ? ServiceInfo.FOREGROUND_SERVICE_TYPE_SPECIAL_USE : 0;
        ServiceCompat.startForeground(this, NOTIFICACAO, notificacao(), tipo);
        tarefas.removeCallbacks(olhar);
        tarefas.post(olhar);
        return START_STICKY;
    }

    @Override
    public void onDestroy() {
        unregisterReceiver(tela);
        linha.quit();
        super.onDestroy();
    }

    @Override
    public IBinder onBind(Intent pedido) {
        return null;
    }

    private void olhar() {
        if (!ligado(this) || !permitido(this)) {
            stopSelf();
            return;
        }
        long agora = System.currentTimeMillis();
        String aberto = jogoNaFrente(agora);
        if (aberto != null) {
            jogo = aberto;
            vistoEm = agora;
        } else if (agora - vistoEm > TOLERANCIA_MS) {
            jogo = null;
        }
        boolean mudou = jogo == null ? avisado != null : !jogo.equals(avisado);
        if (mudou || (jogo != null && agora - avisadoEm >= REPETIR_MS)) avisar(agora);
        if (getSystemService(PowerManager.class).isInteractive()) tarefas.postDelayed(olhar, OLHAR_MS);
    }

    private String jogoNaFrente(long agora) {
        UsageEvents eventos = getSystemService(UsageStatsManager.class).queryEvents(desde, agora);
        // Nulo com o celular ainda bloqueado depois de ligar.
        if (eventos == null) return null;
        UsageEvents.Event evento = new UsageEvents.Event();
        while (eventos.getNextEvent(evento)) {
            // É o mesmo número de ACTIVITY_RESUMED, que só tem esse nome no Android 10 e mais novos.
            if (evento.getEventType() != UsageEvents.Event.MOVE_TO_FOREGROUND) continue;
            naFrente = evento.getPackageName();
            desde = evento.getTimeStamp();
        }
        return naFrente == null ? null : nomeDoJogo(naFrente);
    }

    /** Vale o que a loja ou o próprio jogo declara. Os outros aplicativos nunca são informados. */
    private String nomeDoJogo(String pacote) {
        PackageManager pacotes = getPackageManager();
        try {
            ApplicationInfo dados = pacotes.getApplicationInfo(pacote, 0);
            boolean eJogo =
                dados.category == ApplicationInfo.CATEGORY_GAME || (dados.flags & ApplicationInfo.FLAG_IS_GAME) != 0;
            if (!eJogo) return null;
            String nome = dados.loadLabel(pacotes).toString().trim();
            return nome.length() > NOME_MAXIMO ? nome.substring(0, NOME_MAXIMO) : nome;
        } catch (PackageManager.NameNotFoundException erro) {
            return null;
        }
    }

    private void avisar(long agora) {
        String sessao = cofre.ler();
        String servidor = preferencias(this).getString(SERVIDOR, null);
        if (sessao == null || servidor == null) {
            desligar(this);
            return;
        }
        try {
            HttpURLConnection pedido = (HttpURLConnection) new URL(servidor + "/eu/celular").openConnection();
            try {
                pedido.setConnectTimeout(10_000);
                pedido.setReadTimeout(10_000);
                pedido.setRequestMethod("POST");
                pedido.setDoOutput(true);
                pedido.setRequestProperty("Authorization", "Bearer " + sessao);
                pedido.setRequestProperty("Content-Type", "application/json");
                String corpo = new JSONObject().put("jogo", jogo == null ? JSONObject.NULL : jogo).toString();
                try (OutputStream saida = pedido.getOutputStream()) {
                    saida.write(corpo.getBytes(StandardCharsets.UTF_8));
                }
                int resposta = pedido.getResponseCode();
                if (resposta == 401) {
                    desligar(this);
                    return;
                }
                if (resposta != 200) throw new IOException("Resposta " + resposta);
                try (InputStream entrada = pedido.getInputStream(); Scanner texto = new Scanner(entrada, "UTF-8")) {
                    boolean invisivel = new JSONObject(texto.useDelimiter("\\A").next()).optBoolean(INVISIVEL);
                    preferencias(this).edit().putBoolean(INVISIVEL, invisivel).apply();
                }
                avisado = jogo;
                avisadoEm = agora;
            } finally {
                pedido.disconnect();
            }
        } catch (IOException | JSONException erro) {
            // Sem internet, o próximo olhar tenta de novo.
            Log.w("Kymera", "Jogo aberto", erro);
        }
    }

    private Notification notificacao() {
        NotificationChannel canal = new NotificationChannel(
            CANAL,
            getString(R.string.canal_do_jogo),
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
            .setContentTitle(getString(R.string.aviso_do_jogo))
            .setContentIntent(abrir)
            .setOngoing(true)
            .setSilent(true)
            .build();
    }
}
