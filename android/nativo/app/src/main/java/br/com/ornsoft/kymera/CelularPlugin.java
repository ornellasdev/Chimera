package br.com.ornsoft.kymera;

import android.Manifest;
import android.app.Activity;
import android.app.PictureInPictureParams;
import android.content.ActivityNotFoundException;
import android.content.Intent;
import android.media.AudioManager;
import android.media.projection.MediaProjectionManager;
import android.net.Uri;
import android.os.Build;
import android.provider.Settings;
import android.util.Log;
import android.util.Rational;
import androidx.activity.result.ActivityResult;
import androidx.webkit.WebViewCompat;
import androidx.webkit.WebViewFeature;
import com.getcapacitor.JSObject;
import com.getcapacitor.PermissionState;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.ActivityCallback;
import com.getcapacitor.annotation.CapacitorPlugin;
import com.getcapacitor.annotation.Permission;
import com.getcapacitor.annotation.PermissionCallback;
import java.io.IOException;
import java.util.ArrayList;
import java.util.List;
import java.util.Set;
import org.json.JSONArray;
import org.json.JSONException;
import org.json.JSONObject;

/** O que só o Android faz. A interface está em src/motor/celular.ts. */
@CapacitorPlugin(
    name = "Celular",
    permissions = {
        @Permission(alias = "avisos", strings = Manifest.permission.POST_NOTIFICATIONS),
        @Permission(alias = "microfone", strings = Manifest.permission.RECORD_AUDIO),
        // Sem ela, a voz não sai em um fone sem fio.
        @Permission(alias = "fone", strings = Manifest.permission.BLUETOOTH_CONNECT)
    }
)
public class CelularPlugin extends Plugin {

    private static final String VERSOES = "https://github.com/ornellasdev/KymeraLauncher/releases/download/";

    /** Por aqui chegam às telas as imagens da transmissão. O Android antigo demais para isso não transmite. */
    @Override
    public void load() {
        MusicaService.ouvinte = () -> notifyListeners("musicaMudou", new JSObject());
        ChamadaService.ouvinte = new ChamadaService.Ouvinte() {
            @Override
            public void sair() {
                notifyListeners("sairDaChamada", new JSObject());
            }

            @Override
            public void telaParou() {
                notifyListeners("telaParou", new JSObject());
            }
        };
        if (
            !WebViewFeature.isFeatureSupported(WebViewFeature.WEB_MESSAGE_LISTENER) ||
            !WebViewFeature.isFeatureSupported(WebViewFeature.WEB_MESSAGE_ARRAY_BUFFER)
        ) return;
        WebViewCompat.addWebMessageListener(
            bridge.getWebView(),
            "telaDoCelular",
            Set.of(bridge.getLocalUrl()),
            (telas, mensagem, origem, principal, resposta) -> {
                TelaCapturada.destino = resposta;
                TelaCapturada tela = ChamadaService.tela;
                if (tela != null) tela.pedirChave();
            }
        );
    }

    @Override
    protected void handleOnDestroy() {
        // As telas fecharam, e a chamada estava nelas.
        TelaCapturada.destino = null;
        ChamadaService.ouvinte = null;
        MusicaService.ouvinte = null;
        ChamadaService.terminar(getContext());
    }

    /** Pede o microfone e o fone sem fio. A chamada começa mesmo com uma recusa, só para ouvir. */
    @PluginMethod
    public void comecarChamada(PluginCall chamada) {
        List<String> faltam = new ArrayList<>();
        if (getPermissionState("microfone") != PermissionState.GRANTED) faltam.add("microfone");
        if (Build.VERSION.SDK_INT >= 31 && getPermissionState("fone") != PermissionState.GRANTED) faltam.add("fone");
        if (faltam.isEmpty()) chamadaPermitida(chamada);
        else requestPermissionForAliases(faltam.toArray(new String[0]), chamada, "chamadaPermitida");
    }

    @PermissionCallback
    private void chamadaPermitida(PluginCall chamada) {
        try {
            ChamadaService.comecar(getContext(), chamada.getString("sala", ""));
        } catch (IllegalStateException erro) {
            // Com o Kymera na frente, a chamada funciona mesmo assim.
            Log.w("Kymera", "Chamada em segundo plano", erro);
        }
        chamada.resolve();
    }

    @PluginMethod
    public void terminarChamada(PluginCall chamada) {
        ChamadaService.terminar(getContext());
        chamada.resolve();
    }

    /** O volume de mídia, que as telas usam, não muda com o modo silencioso. */
    @PluginMethod
    public void verSilencioso(PluginCall chamada) {
        int modo = getContext().getSystemService(AudioManager.class).getRingerMode();
        chamada.resolve(new JSObject().put("silencioso", modo != AudioManager.RINGER_MODE_NORMAL));
    }

    @PluginMethod
    public void capturarTela(PluginCall chamada) {
        MediaProjectionManager capturas = getContext().getSystemService(MediaProjectionManager.class);
        startActivityForResult(chamada, capturas.createScreenCaptureIntent(), "telaRespondida");
    }

    @ActivityCallback
    private void telaRespondida(PluginCall chamada, ActivityResult resposta) {
        if (chamada == null) return;
        boolean aceitou = resposta.getResultCode() == Activity.RESULT_OK && resposta.getData() != null;
        if (aceitou) {
            ChamadaService.capturar(getContext(), resposta.getData(), chamada.getInt("altura", 720), chamada.getInt("quadros", 30));
        }
        chamada.resolve(new JSObject().put("aceitou", aceitou));
    }

    /** Muda a qualidade no meio da transmissão, sem o Android perguntar de novo. */
    @PluginMethod
    public void mudarTela(PluginCall chamada) {
        TelaCapturada tela = ChamadaService.tela;
        if (tela != null) tela.mudarQualidade(chamada.getInt("altura", 720), chamada.getInt("quadros", 30));
        chamada.resolve();
    }

    @PluginMethod
    public void pararTela(PluginCall chamada) {
        ChamadaService.pararTela(getContext());
        chamada.resolve();
    }

    /** Encolhe o Kymera para uma janela pequena, com a forma do vídeo que ela vai mostrar. */
    @PluginMethod
    public void abrirJanelinha(PluginCall chamada) {
        float forma = (float) chamada.getInt("largura", 16) / Math.max(1, chamada.getInt("altura", 9));
        // O Android recusa uma janela mais comprida do que isto.
        Rational proporcao = new Rational(Math.round(Math.max(0.42f, Math.min(2.38f, forma)) * 1000), 1000);
        getActivity().runOnUiThread(() -> {
            try {
                if (getActivity().enterPictureInPictureMode(new PictureInPictureParams.Builder().setAspectRatio(proporcao).build())) {
                    chamada.resolve();
                    return;
                }
            } catch (IllegalStateException erro) {
                Log.w("Kymera", "Janela pequena", erro);
            }
            // O aparelho não tem, ou a pessoa a desligou nas configurações do Android.
            chamada.reject("O Android não deixou abrir a janela pequena.");
        });
    }

    void janelinhaFechou() {
        notifyListeners("janelinhaFechou", new JSObject());
    }

    /** As notificações seguem o idioma do Kymera. As que já estão na tela só mudam na próxima vez. */
    @PluginMethod
    public void mudarIdioma(PluginCall chamada) {
        Idioma.mudar(getContext(), chamada.getString("idioma", "pt"));
        chamada.resolve();
    }

    @PluginMethod
    public void lerSessao(PluginCall chamada) {
        String sessao = cofre().ler();
        chamada.resolve(new JSObject().put("sessao", sessao == null ? JSONObject.NULL : sessao));
    }

    @PluginMethod
    public void gravarSessao(PluginCall chamada) {
        String sessao = chamada.getString("sessao");
        if (sessao == null) {
            chamada.reject("Falta a sessão.");
            return;
        }
        try {
            cofre().gravar(sessao);
            chamada.resolve();
        } catch (Exception erro) {
            chamada.reject("Não foi possível guardar a sessão.", erro);
        }
    }

    @PluginMethod
    public void apagarSessao(PluginCall chamada) {
        // Quem entrar depois decide de novo se quer mostrar o jogo e a música.
        JogoService.desligar(getContext());
        MusicaService.desligar(getContext());
        new Avisos(getContext()).desligar();
        cofre().apagar();
        try {
            new Lembretes(getContext()).trocar(new JSONArray());
        } catch (JSONException erro) {
            Log.w("Kymera", "Lembretes", erro);
        }
        chamada.resolve();
    }

    @PluginMethod
    public void marcarLembretes(PluginCall chamada) {
        try {
            new Lembretes(getContext()).trocar(chamada.getArray("lembretes"));
            chamada.resolve();
        } catch (JSONException erro) {
            chamada.reject("Lembretes inválidos.", erro);
        }
    }

    @PluginMethod
    public void abrirFora(PluginCall chamada) {
        String endereco = chamada.getString("endereco", "");
        if (!endereco.startsWith("https://")) {
            chamada.reject("Endereço inválido.");
            return;
        }
        try {
            getActivity().startActivity(new Intent(Intent.ACTION_VIEW, Uri.parse(endereco)));
            chamada.resolve();
        } catch (ActivityNotFoundException erro) {
            chamada.reject("Nenhum aplicativo abre este endereço.", erro);
        }
    }

    @PluginMethod
    public void listarJogos(PluginCall chamada) {
        chamada.resolve(new JSObject().put("jogos", new JogosDaPlayStore(getContext()).listar()));
    }

    @PluginMethod
    public void abrirJogo(PluginCall chamada) {
        Intent jogo = new JogosDaPlayStore(getContext()).abertura(chamada.getString("pacote", ""));
        if (jogo == null) {
            chamada.reject("Esse jogo não está mais no celular.");
            return;
        }
        getActivity().startActivity(jogo);
        chamada.resolve();
    }

    @PluginMethod
    public void baixarVersao(PluginCall chamada) {
        String endereco = chamada.getString("endereco", "");
        if (!endereco.startsWith(VERSOES)) {
            chamada.reject("Endereço inválido.");
            return;
        }
        // Fora da linha das telas, que continuam respondendo durante o download.
        new Thread(() -> {
            try {
                new Atualizador(getContext()).baixar(endereco, (porcento) ->
                    notifyListeners("progresso", new JSObject().put("porcento", porcento))
                );
                chamada.resolve();
            } catch (IOException erro) {
                chamada.reject("O download falhou.", erro);
            }
        }).start();
    }

    @PluginMethod
    public void podeInstalar(PluginCall chamada) {
        boolean pode = getContext().getPackageManager().canRequestPackageInstalls();
        chamada.resolve(new JSObject().put("pode", pode));
    }

    /** Abre a tela em que a pessoa deixa o Kymera instalar aplicativos. */
    @PluginMethod
    public void pedirParaInstalar(PluginCall chamada) {
        Uri kymera = Uri.fromParts("package", getContext().getPackageName(), null);
        getActivity().startActivity(new Intent(Settings.ACTION_MANAGE_UNKNOWN_APP_SOURCES, kymera));
        chamada.resolve();
    }

    /** Só responde se a instalação falhar, porque o Android fecha o Kymera quando ela dá certo. */
    @PluginMethod
    public void instalarVersao(PluginCall chamada) {
        try {
            new Atualizador(getContext()).instalar(chamada::reject);
        } catch (IOException erro) {
            chamada.reject("Não foi possível abrir a atualização. Tente de novo.", erro);
        }
    }

    /** Como está a opção de mostrar o jogo aberto no celular. */
    @PluginMethod
    public void verJogoAberto(PluginCall chamada) {
        chamada.resolve(
            new JSObject()
                .put("ligado", JogoService.ligado(getContext()))
                .put("permitido", JogoService.permitido(getContext()))
                .put("invisivel", JogoService.invisivel(getContext()))
        );
    }

    @PluginMethod
    public void ligarJogoAberto(PluginCall chamada) {
        String servidor = chamada.getString("servidor", "");
        if (!servidor.startsWith("https://")) {
            chamada.reject("Endereço inválido.");
            return;
        }
        JogoService.ligar(getContext(), servidor);
        chamada.resolve();
    }

    @PluginMethod
    public void desligarJogoAberto(PluginCall chamada) {
        JogoService.desligar(getContext());
        chamada.resolve();
    }

    /** Como está a opção de mostrar a música do Spotify, e o que toca agora. */
    @PluginMethod
    public void verMusica(PluginCall chamada) {
        JSONObject tocando = MusicaService.tocando;
        chamada.resolve(
            new JSObject()
                .put("ligado", MusicaService.ligado(getContext()))
                .put("ouviu", MusicaService.ouviu(getContext()))
                .put("invisivel", MusicaService.invisivel(getContext()))
                .put("tocando", tocando == null ? JSONObject.NULL : tocando)
        );
    }

    @PluginMethod
    public void ligarMusica(PluginCall chamada) {
        String servidor = chamada.getString("servidor", "");
        if (!servidor.startsWith("https://")) {
            chamada.reject("Endereço inválido.");
            return;
        }
        MusicaService.ligar(getContext(), servidor);
        chamada.resolve();
    }

    @PluginMethod
    public void desligarMusica(PluginCall chamada) {
        MusicaService.desligar(getContext());
        chamada.resolve();
    }

    /** Abre a lista do "Acesso ao uso", de preferência já no Kymera. */
    @PluginMethod
    public void pedirAcessoAoUso(PluginCall chamada) {
        Intent lista = new Intent(Settings.ACTION_USAGE_ACCESS_SETTINGS);
        Intent doKymera = new Intent(lista).setData(Uri.fromParts("package", getContext().getPackageName(), null));
        for (Intent tela : new Intent[] { doKymera, lista }) {
            try {
                getActivity().startActivity(tela);
                chamada.resolve();
                return;
            } catch (ActivityNotFoundException erro) {
                // Nem todo aparelho abre direto no aplicativo.
            }
        }
        chamada.reject("Este aparelho não tem a tela de acesso ao uso.");
    }

    /** Passa a receber mensagens com o Kymera fechado. Sem a permissão, elas só não aparecem. */
    @PluginMethod
    public void ligarAvisos(PluginCall chamada) {
        String servidor = chamada.getString("servidor", "");
        JSObject firebase = chamada.getObject("firebase");
        if (!servidor.startsWith("https://") || firebase == null) {
            chamada.reject("Endereço inválido.");
            return;
        }
        try {
            new Avisos(getContext()).ligar(servidor, firebase);
            chamada.resolve();
        } catch (JSONException erro) {
            chamada.reject("Dados do Firebase incompletos.", erro);
        }
    }

    @PluginMethod
    public void verAvisos(PluginCall chamada) {
        chamada.resolve(new JSObject().put("permitidos", new Avisos(getContext()).permitidos()));
    }

    /** Pergunta uma vez. Depois de a pessoa recusar, o Android não mostra mais a pergunta. */
    @PluginMethod
    public void pedirAvisos(PluginCall chamada) {
        if (Build.VERSION.SDK_INT < 33 || getPermissionState("avisos") == PermissionState.GRANTED) verAvisos(chamada);
        else requestPermissionForAlias("avisos", chamada, "avisosRespondidos");
    }

    @PermissionCallback
    private void avisosRespondidos(PluginCall chamada) {
        verAvisos(chamada);
    }

    /** Abre as notificações do Kymera nas configurações do Android. */
    @PluginMethod
    public void configurarAvisos(PluginCall chamada) {
        Intent tela = new Intent(Settings.ACTION_APP_NOTIFICATION_SETTINGS)
            .putExtra(Settings.EXTRA_APP_PACKAGE, getContext().getPackageName());
        getActivity().startActivity(tela);
        chamada.resolve();
    }

    private Cofre cofre() {
        return new Cofre(getContext());
    }
}
