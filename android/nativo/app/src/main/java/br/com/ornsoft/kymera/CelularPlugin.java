package br.com.ornsoft.kymera;

import android.content.ActivityNotFoundException;
import android.content.Intent;
import android.net.Uri;
import android.provider.Settings;
import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;
import java.io.IOException;
import org.json.JSONObject;

/** O que só o Android faz. A interface está em src/motor/celular.ts. */
@CapacitorPlugin(name = "Celular")
public class CelularPlugin extends Plugin {

    private static final String VERSOES = "https://github.com/ornellasdev/KymeraLauncher/releases/download/";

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
        // Quem entrar depois decide de novo se quer mostrar o jogo.
        JogoService.desligar(getContext());
        cofre().apagar();
        chamada.resolve();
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

    private Cofre cofre() {
        return new Cofre(getContext());
    }
}
