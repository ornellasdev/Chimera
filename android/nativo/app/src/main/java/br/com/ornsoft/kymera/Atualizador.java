package br.com.ornsoft.kymera;

import android.app.PendingIntent;
import android.content.BroadcastReceiver;
import android.content.Context;
import android.content.Intent;
import android.content.IntentFilter;
import android.content.pm.PackageInstaller;
import android.os.Build;
import androidx.core.content.ContextCompat;
import androidx.core.content.IntentCompat;
import java.io.File;
import java.io.FileInputStream;
import java.io.FileOutputStream;
import java.io.IOException;
import java.io.InputStream;
import java.io.OutputStream;
import java.net.HttpURLConnection;
import java.net.URL;
import java.util.function.Consumer;
import java.util.function.IntConsumer;

/**
 * Baixa e instala a versão nova. O Android só aceita um APK assinado com a mesma chave deste, então
 * um arquivo trocado no caminho é recusado.
 */
final class Atualizador {

    private static final String RESULTADO = "br.com.ornsoft.kymera.INSTALACAO";

    private final Context contexto;
    private final File arquivo;

    Atualizador(Context contexto) {
        this.contexto = contexto;
        arquivo = new File(contexto.getCacheDir(), "atualizacao.apk");
    }

    void baixar(String endereco, IntConsumer aoProgredir) throws IOException {
        HttpURLConnection pedido = (HttpURLConnection) new URL(endereco).openConnection();
        try {
            pedido.setConnectTimeout(20_000);
            pedido.setReadTimeout(20_000);
            if (pedido.getResponseCode() != 200) throw new IOException("Resposta " + pedido.getResponseCode());
            long total = pedido.getContentLengthLong();
            long lidos = 0;
            int ultimo = -1;
            try (InputStream entrada = pedido.getInputStream(); OutputStream saida = new FileOutputStream(arquivo)) {
                byte[] parte = new byte[64 * 1024];
                for (int n; (n = entrada.read(parte)) != -1; ) {
                    saida.write(parte, 0, n);
                    lidos += n;
                    int porcento = total > 0 ? (int) ((lidos * 100) / total) : 0;
                    if (porcento != ultimo) aoProgredir.accept(ultimo = porcento);
                }
            }
            if (total > 0 && lidos != total) throw new IOException("O download parou no meio");
        } finally {
            pedido.disconnect();
        }
    }

    /**
     * Entrega o arquivo ao Android, que pede a confirmação da pessoa. Quando dá certo, o sistema
     * fecha o Kymera, então `aoFalhar` só é chamado se a versão continuar a mesma.
     */
    void instalar(Consumer<String> aoFalhar) throws IOException {
        PackageInstaller instalador = contexto.getPackageManager().getPackageInstaller();
        PackageInstaller.SessionParams dados = new PackageInstaller.SessionParams(
            PackageInstaller.SessionParams.MODE_FULL_INSTALL
        );
        dados.setAppPackageName(contexto.getPackageName());
        int id = instalador.createSession(dados);
        boolean enviado = false;
        try (PackageInstaller.Session sessao = instalador.openSession(id)) {
            try (InputStream entrada = new FileInputStream(arquivo);
                OutputStream saida = sessao.openWrite("kymera", 0, arquivo.length())) {
                byte[] parte = new byte[64 * 1024];
                for (int n; (n = entrada.read(parte)) != -1; ) saida.write(parte, 0, n);
                sessao.fsync(saida);
            }
            ouvirResultado(aoFalhar);
            // O instalador escreve o resultado no aviso, por isso ele precisa ser mutável.
            int opcoes = PendingIntent.FLAG_UPDATE_CURRENT | (Build.VERSION.SDK_INT >= 31 ? PendingIntent.FLAG_MUTABLE : 0);
            Intent aviso = new Intent(RESULTADO).setPackage(contexto.getPackageName());
            sessao.commit(PendingIntent.getBroadcast(contexto, id, aviso, opcoes).getIntentSender());
            enviado = true;
        } finally {
            if (!enviado) {
                try {
                    instalador.abandonSession(id);
                } catch (SecurityException ignored) {
                    // A sessão já pode ter sido descartada pelo sistema.
                }
            }
        }
    }

    private void ouvirResultado(Consumer<String> aoFalhar) {
        BroadcastReceiver ouvinte = new BroadcastReceiver() {
            @Override
            public void onReceive(Context c, Intent aviso) {
                int situacao = aviso.getIntExtra(PackageInstaller.EXTRA_STATUS, PackageInstaller.STATUS_FAILURE);
                if (situacao == PackageInstaller.STATUS_PENDING_USER_ACTION) {
                    Intent confirmar = IntentCompat.getParcelableExtra(aviso, Intent.EXTRA_INTENT, Intent.class);
                    if (confirmar != null) contexto.startActivity(confirmar.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK));
                    return;
                }
                contexto.unregisterReceiver(this);
                if (situacao == PackageInstaller.STATUS_SUCCESS) return;
                aoFalhar.accept(
                    situacao == PackageInstaller.STATUS_FAILURE_ABORTED
                        ? "A instalação foi cancelada."
                        : "O Android não aceitou a atualização. Tente de novo."
                );
            }
        };
        ContextCompat.registerReceiver(
            contexto,
            ouvinte,
            new IntentFilter(RESULTADO),
            ContextCompat.RECEIVER_NOT_EXPORTED
        );
    }
}
