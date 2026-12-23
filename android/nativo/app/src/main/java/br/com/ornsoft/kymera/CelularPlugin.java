package br.com.ornsoft.kymera;

import android.content.ActivityNotFoundException;
import android.content.Context;
import android.content.Intent;
import android.content.SharedPreferences;
import android.net.Uri;
import android.security.keystore.KeyGenParameterSpec;
import android.security.keystore.KeyProperties;
import android.util.Base64;
import android.util.Log;
import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;
import java.nio.charset.StandardCharsets;
import java.security.GeneralSecurityException;
import java.security.KeyStore;
import javax.crypto.Cipher;
import javax.crypto.KeyGenerator;
import javax.crypto.SecretKey;
import javax.crypto.spec.GCMParameterSpec;
import org.json.JSONObject;

/** O que só o Android faz. A interface está em src/motor/celular.ts. */
@CapacitorPlugin(name = "Celular")
public class CelularPlugin extends Plugin {

    private static final String COFRE = "AndroidKeyStore";
    private static final String CHAVE = "sessao";
    private static final String CIFRA = "AES/GCM/NoPadding";

    @PluginMethod
    public void lerSessao(PluginCall chamada) {
        String guardada = preferencias().getString(CHAVE, null);
        String sessao = null;
        if (guardada != null) {
            try {
                sessao = decifrar(guardada);
            } catch (Exception erro) {
                // A chave some se o aparelho for restaurado. Basta entrar de novo.
                Log.w("Kymera", "Sessão ilegível", erro);
                preferencias().edit().remove(CHAVE).apply();
            }
        }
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
            preferencias().edit().putString(CHAVE, cifrar(sessao)).apply();
            chamada.resolve();
        } catch (Exception erro) {
            chamada.reject("Não foi possível guardar a sessão.", erro);
        }
    }

    @PluginMethod
    public void apagarSessao(PluginCall chamada) {
        preferencias().edit().remove(CHAVE).apply();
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

    private SharedPreferences preferencias() {
        return getContext().getSharedPreferences("conta", Context.MODE_PRIVATE);
    }

    private String cifrar(String texto) throws Exception {
        Cipher cifra = Cipher.getInstance(CIFRA);
        cifra.init(Cipher.ENCRYPT_MODE, chave());
        byte[] cifrado = cifra.doFinal(texto.getBytes(StandardCharsets.UTF_8));
        return base64(cifra.getIV()) + "." + base64(cifrado);
    }

    private String decifrar(String guardada) throws Exception {
        String[] partes = guardada.split("\\.");
        if (partes.length != 2) throw new GeneralSecurityException("Formato inesperado");
        Cipher cifra = Cipher.getInstance(CIFRA);
        cifra.init(Cipher.DECRYPT_MODE, chave(), new GCMParameterSpec(128, Base64.decode(partes[0], Base64.NO_WRAP)));
        return new String(cifra.doFinal(Base64.decode(partes[1], Base64.NO_WRAP)), StandardCharsets.UTF_8);
    }

    private static String base64(byte[] dados) {
        return Base64.encodeToString(dados, Base64.NO_WRAP);
    }

    /** Criada na primeira vez. Ela nunca sai do cofre do aparelho. */
    private static SecretKey chave() throws Exception {
        KeyStore cofre = KeyStore.getInstance(COFRE);
        cofre.load(null);
        if (cofre.getKey(CHAVE, null) instanceof SecretKey existente) return existente;
        KeyGenerator gerador = KeyGenerator.getInstance(KeyProperties.KEY_ALGORITHM_AES, COFRE);
        gerador.init(
            new KeyGenParameterSpec.Builder(CHAVE, KeyProperties.PURPOSE_ENCRYPT | KeyProperties.PURPOSE_DECRYPT)
                .setBlockModes(KeyProperties.BLOCK_MODE_GCM)
                .setEncryptionPaddings(KeyProperties.ENCRYPTION_PADDING_NONE)
                .build()
        );
        return gerador.generateKey();
    }
}
