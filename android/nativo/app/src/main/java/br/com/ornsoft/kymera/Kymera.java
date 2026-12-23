package br.com.ornsoft.kymera;

import android.app.Application;

public class Kymera extends Application {

    @Override
    public void onCreate() {
        super.onCreate();
        new Avisos(this).iniciar();
    }
}
