package br.com.ornsoft.kymera;

import android.content.Context;
import android.content.Intent;
import android.content.pm.ApplicationInfo;
import android.content.pm.PackageManager;
import android.content.pm.ResolveInfo;
import android.graphics.Bitmap;
import android.graphics.Canvas;
import android.graphics.drawable.Drawable;
import android.os.Build;
import android.util.Base64;
import com.getcapacitor.JSArray;
import com.getcapacitor.JSObject;
import java.io.ByteArrayOutputStream;
import java.util.HashSet;
import java.util.Set;

/** Jogos que a pessoa instalou pela Play Store. Os outros aplicativos nunca saem daqui. */
final class JogosDaPlayStore {

    static final String LOJA = "com.android.vending";
    private static final int NOME_MAXIMO = 120;
    private static final int ICONE_PX = 144;

    private final PackageManager pacotes;

    JogosDaPlayStore(Context contexto) {
        pacotes = contexto.getPackageManager();
    }

    /** Nome do jogo, ou nulo se o pacote não for um jogo da Play Store. */
    String nome(String pacote) {
        try {
            ApplicationInfo dados = pacotes.getApplicationInfo(pacote, 0);
            // Vale o que a loja ou o próprio aplicativo declara.
            boolean eJogo =
                dados.category == ApplicationInfo.CATEGORY_GAME || (dados.flags & ApplicationInfo.FLAG_IS_GAME) != 0;
            if (!eJogo || !LOJA.equals(instalador(pacote))) return null;
            String nome = dados.loadLabel(pacotes).toString().trim();
            return nome.length() > NOME_MAXIMO ? nome.substring(0, NOME_MAXIMO) : nome;
        } catch (PackageManager.NameNotFoundException erro) {
            return null;
        }
    }

    JSArray listar() {
        JSArray jogos = new JSArray();
        Set<String> vistos = new HashSet<>();
        Intent inicio = new Intent(Intent.ACTION_MAIN).addCategory(Intent.CATEGORY_LAUNCHER);
        for (ResolveInfo aplicativo : pacotes.queryIntentActivities(inicio, 0)) {
            String pacote = aplicativo.activityInfo.packageName;
            String nome = vistos.add(pacote) ? nome(pacote) : null;
            if (nome == null) continue;
            String icone = icone(aplicativo.activityInfo.applicationInfo.loadIcon(pacotes));
            jogos.put(new JSObject().put("pacote", pacote).put("nome", nome).put("icone", icone));
        }
        return jogos;
    }

    /** Nulo se o jogo tiver sido desinstalado. */
    Intent abertura(String pacote) {
        return nome(pacote) == null ? null : pacotes.getLaunchIntentForPackage(pacote);
    }

    @SuppressWarnings("deprecation") // O jeito novo só existe a partir do Android 11.
    private String instalador(String pacote) throws PackageManager.NameNotFoundException {
        if (Build.VERSION.SDK_INT >= 30) return pacotes.getInstallSourceInfo(pacote).getInstallingPackageName();
        return pacotes.getInstallerPackageName(pacote);
    }

    private static String icone(Drawable desenho) {
        Bitmap imagem = Bitmap.createBitmap(ICONE_PX, ICONE_PX, Bitmap.Config.ARGB_8888);
        desenho.setBounds(0, 0, ICONE_PX, ICONE_PX);
        desenho.draw(new Canvas(imagem));
        ByteArrayOutputStream saida = new ByteArrayOutputStream();
        imagem.compress(Bitmap.CompressFormat.PNG, 100, saida);
        imagem.recycle();
        return "data:image/png;base64," + Base64.encodeToString(saida.toByteArray(), Base64.NO_WRAP);
    }
}
