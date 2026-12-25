package br.com.ornsoft.kymera;

import android.content.Context;
import android.content.SharedPreferences;
import android.content.res.Configuration;
import java.util.Locale;

/** O idioma escolhido no Kymera, que pode ser diferente do idioma do celular. */
final class Idioma {

    private static final String ESCOLHIDO = "escolhido";

    private Idioma() {}

    static void mudar(Context contexto, String idioma) {
        preferencias(contexto).edit().putString(ESCOLHIDO, idioma).apply();
    }

    static String texto(Context contexto, int texto, Object... valores) {
        Configuration configuracao = new Configuration(contexto.getResources().getConfiguration());
        configuracao.setLocale(Locale.forLanguageTag(preferencias(contexto).getString(ESCOLHIDO, "pt")));
        return contexto.createConfigurationContext(configuracao).getString(texto, valores);
    }

    private static SharedPreferences preferencias(Context contexto) {
        return contexto.getSharedPreferences("idioma", Context.MODE_PRIVATE);
    }
}
