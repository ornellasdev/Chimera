package br.com.ornsoft.kymera;

import android.Manifest;
import android.app.Activity;
import android.app.Notification;
import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.app.PendingIntent;
import android.app.Service;
import android.content.Context;
import android.content.Intent;
import android.content.pm.PackageManager;
import android.content.pm.ServiceInfo;
import android.media.projection.MediaProjection;
import android.media.projection.MediaProjectionManager;
import android.os.Build;
import android.os.IBinder;
import android.util.Log;
import androidx.core.app.NotificationCompat;
import androidx.core.app.ServiceCompat;
import androidx.core.content.ContextCompat;
import androidx.core.content.IntentCompat;

/**
 * Segura a chamada enquanto a pessoa usa outro aplicativo. Sem ele, o Android corta o microfone em segundo
 * plano. A chamada em si acontece nas telas do Kymera, e daqui sai só a imagem da tela transmitida.
 */
public class ChamadaService extends Service {

    /** O que as telas precisam saber daqui. */
    interface Ouvinte {
        void sair();
        void telaParou();
    }

    static volatile Ouvinte ouvinte;
    static volatile TelaCapturada tela;

    private static final String CANAL = "chamada";
    private static final int NOTIFICACAO = 3;
    private static final String SAIR = "sair";
    private static final String PARAR_TELA = "parar-tela";
    private static final String LADO_MENOR = "lado-menor";
    private static final String IMAGENS = "imagens-por-segundo";
    private static final String SALA = "sala";
    private static final String CAPTURA = "captura";

    private String sala = "";

    static void comecar(Context contexto, String sala) {
        ContextCompat.startForegroundService(contexto, new Intent(contexto, ChamadaService.class).putExtra(SALA, sala));
    }

    static void terminar(Context contexto) {
        contexto.stopService(new Intent(contexto, ChamadaService.class));
    }

    /** `permissao` é o que o Android devolve quando a pessoa aceita transmitir a tela. */
    static void capturar(Context contexto, Intent permissao, int ladoMenor, int imagensPorSegundo) {
        try {
            contexto.startService(
                new Intent(contexto, ChamadaService.class)
                    .putExtra(CAPTURA, permissao)
                    .putExtra(LADO_MENOR, ladoMenor)
                    .putExtra(IMAGENS, imagensPorSegundo)
            );
        } catch (IllegalStateException erro) {
            Log.w("Kymera", "Chamada", erro);
            if (ouvinte != null) ouvinte.telaParou();
        }
    }

    static void pararTela(Context contexto) {
        if (tela == null) return;
        try {
            contexto.startService(new Intent(contexto, ChamadaService.class).setAction(PARAR_TELA));
        } catch (IllegalStateException erro) {
            Log.w("Kymera", "Chamada", erro);
        }
    }

    @Override
    public int onStartCommand(Intent pedido, int opcoes, int id) {
        if (SAIR.equals(pedido.getAction())) {
            if (ouvinte != null) ouvinte.sair();
            else stopSelf();
            return START_NOT_STICKY;
        }
        if (PARAR_TELA.equals(pedido.getAction())) {
            soltarTela();
            segurar(false);
            return START_NOT_STICKY;
        }
        if (pedido.hasExtra(SALA)) sala = pedido.getStringExtra(SALA);
        Intent permissao = IntentCompat.getParcelableExtra(pedido, CAPTURA, Intent.class);
        if (permissao != null) {
            if (segurar(true)) comecarTela(permissao, pedido.getIntExtra(LADO_MENOR, 720), pedido.getIntExtra(IMAGENS, 30));
            else {
                segurar(false);
                if (ouvinte != null) ouvinte.telaParou();
            }
        } else {
            segurar(tela != null);
        }
        // Se o Android fechar o Kymera, a chamada também acabou.
        return START_NOT_STICKY;
    }

    @Override
    public void onDestroy() {
        soltarTela();
        super.onDestroy();
    }

    /** A pessoa tirou o Kymera da lista de aplicativos abertos, e a chamada foi junto. */
    @Override
    public void onTaskRemoved(Intent pedido) {
        stopSelf();
    }

    @Override
    public IBinder onBind(Intent pedido) {
        return null;
    }

    private void comecarTela(Intent permissao, int ladoMenor, int imagensPorSegundo) {
        soltarTela();
        MediaProjection captura = null;
        try {
            captura = getSystemService(MediaProjectionManager.class).getMediaProjection(Activity.RESULT_OK, permissao);
            if (captura == null) throw new IllegalStateException("sem_captura");
            tela = new TelaCapturada(this, captura, ladoMenor, imagensPorSegundo, () -> {
                soltarTela();
                segurar(false);
                if (ouvinte != null) ouvinte.telaParou();
            });
        } catch (Exception erro) {
            Log.w("Kymera", "Tela", erro);
            if (captura != null) captura.stop();
            segurar(false);
            if (ouvinte != null) ouvinte.telaParou();
        }
    }

    private void soltarTela() {
        TelaCapturada antiga = tela;
        tela = null;
        if (antiga != null) antiga.parar();
    }

    /** O Android exige dizer o que o serviço usa, e recusa o microfone sem a permissão dele. */
    private boolean segurar(boolean comTela) {
        int tipos = 0;
        if (Build.VERSION.SDK_INT >= 30) {
            boolean microfone = checkSelfPermission(Manifest.permission.RECORD_AUDIO) == PackageManager.PERMISSION_GRANTED;
            tipos = microfone ? ServiceInfo.FOREGROUND_SERVICE_TYPE_MICROPHONE : ServiceInfo.FOREGROUND_SERVICE_TYPE_MEDIA_PLAYBACK;
        }
        if (comTela && Build.VERSION.SDK_INT >= 29) tipos |= ServiceInfo.FOREGROUND_SERVICE_TYPE_MEDIA_PROJECTION;
        try {
            ServiceCompat.startForeground(this, NOTIFICACAO, notificacao(), tipos);
            return true;
        } catch (IllegalStateException | SecurityException erro) {
            // Com o Kymera na frente, a chamada funciona mesmo assim.
            Log.w("Kymera", "Chamada em segundo plano", erro);
            return false;
        }
    }

    private Notification notificacao() {
        NotificationChannel canal = new NotificationChannel(
            CANAL,
            Idioma.texto(this, R.string.canal_da_chamada),
            NotificationManager.IMPORTANCE_LOW
        );
        getSystemService(NotificationManager.class).createNotificationChannel(canal);
        PendingIntent abrir = PendingIntent.getActivity(
            this,
            0,
            new Intent(this, MainActivity.class),
            PendingIntent.FLAG_IMMUTABLE
        );
        PendingIntent sair = PendingIntent.getService(
            this,
            0,
            new Intent(this, ChamadaService.class).setAction(SAIR),
            PendingIntent.FLAG_IMMUTABLE
        );
        return new NotificationCompat.Builder(this, CANAL)
            .setSmallIcon(R.drawable.logo)
            .setContentTitle(Idioma.texto(this, R.string.em_chamada))
            .setContentText(sala)
            .setContentIntent(abrir)
            .addAction(0, Idioma.texto(this, R.string.sair_da_chamada), sair)
            .setCategory(NotificationCompat.CATEGORY_CALL)
            .setForegroundServiceBehavior(NotificationCompat.FOREGROUND_SERVICE_IMMEDIATE)
            .setUsesChronometer(true)
            .setOngoing(true)
            .setSilent(true)
            .build();
    }
}
