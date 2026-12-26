package br.com.ornsoft.kymera;

import android.content.Context;
import android.hardware.display.DisplayManager;
import android.hardware.display.VirtualDisplay;
import android.media.MediaCodec;
import android.media.MediaCodecInfo;
import android.media.MediaFormat;
import android.media.projection.MediaProjection;
import android.os.Build;
import android.os.Bundle;
import android.os.Handler;
import android.os.HandlerThread;
import android.util.DisplayMetrics;
import android.util.Log;
import android.view.Display;
import android.view.Surface;
import androidx.webkit.JavaScriptReplyProxy;
import java.io.IOException;
import java.nio.ByteBuffer;

/**
 * Transforma a tela do celular em H.264 e entrega cada imagem às telas do Kymera, que as transmitem. O
 * formato dos pacotes está em `src/tela.ts`.
 */
final class TelaCapturada {

    /** Por onde as telas do Kymera recebem as imagens. */
    static volatile JavaScriptReplyProxy destino;

    private static final byte RECOMECO = 2;
    private static final byte CHAVE = 1;
    private static final byte COMUM = 0;
    /** O lado menor e as imagens por segundo que todo celular consegue. */
    private static final int LADO_SEGURO = 720;
    private static final int IMAGENS_SEGURAS = 30;
    /** Folgado, porque a chamada ainda comprime de novo o que sai daqui. */
    private static final double BITS_POR_PONTO = 0.2;
    private static final int MENOS_BITS = 2_000_000;
    private static final int MAIS_BITS = 16_000_000;
    /** Com a tela parada, a última imagem se repete, porque a chamada desiste de uma transmissão muda. */
    private static final long REPETIR_US = 200_000;

    private final Context contexto;
    private final MediaProjection captura;
    private final HandlerThread linha = new HandlerThread("tela");
    private final Handler tarefas;
    private final Handler telas;
    private final VirtualDisplay espelho;
    private final DisplayManager.DisplayListener giro;
    private MediaCodec codificador;
    private Surface entrada;
    private byte[] cabecalho = new byte[0];
    private int ladoMenor;
    private int imagensPorSegundo;
    /** O tamanho do que é capturado, antes de reduzir. */
    private int deLargura;
    private int deAltura;
    private int largura;
    private int altura;
    private boolean parada;

    TelaCapturada(Context contexto, MediaProjection captura, int ladoMenor, int imagensPorSegundo, Runnable aoParar) throws IOException {
        this.contexto = contexto;
        this.captura = captura;
        this.ladoMenor = ladoMenor;
        this.imagensPorSegundo = imagensPorSegundo;
        telas = new Handler(contexto.getMainLooper());
        linha.start();
        tarefas = new Handler(linha.getLooper());
        try {
            captura.registerCallback(new MediaProjection.Callback() {
                @Override
                public void onStop() {
                    if (!parada) telas.post(aoParar);
                }

                @Override
                public void onCapturedContentResize(int novaLargura, int novaAltura) {
                    mudarTamanho(novaLargura, novaAltura);
                }
            }, tarefas);
            DisplayMetrics medidas = medidas();
            deLargura = medidas.widthPixels;
            deAltura = medidas.heightPixels;
            medir();
            prepararCodificador();
            espelho = captura.createVirtualDisplay(
                "Kymera",
                largura,
                altura,
                medidas.densityDpi,
                DisplayManager.VIRTUAL_DISPLAY_FLAG_AUTO_MIRROR,
                entrada,
                null,
                tarefas
            );
            giro = new DisplayManager.DisplayListener() {
                @Override
                public void onDisplayAdded(int id) {}

                @Override
                public void onDisplayRemoved(int id) {}

                @Override
                public void onDisplayChanged(int id) {
                    if (id != Display.DEFAULT_DISPLAY) return;
                    DisplayMetrics novas = medidas();
                    mudarTamanho(novas.widthPixels, novas.heightPixels);
                }
            };
            // Do Android 14 em diante, `onCapturedContentResize` avisa, também quando só um aplicativo é transmitido.
            if (Build.VERSION.SDK_INT < 34) contexto.getSystemService(DisplayManager.class).registerDisplayListener(giro, tarefas);
        } catch (IOException | RuntimeException erro) {
            parada = true;
            soltarCodificador();
            if (espelho != null) espelho.release();
            linha.quit();
            throw erro;
        }
    }

    /** As telas começaram a ouvir, ou perderam uma imagem, e só entendem a partir de uma imagem inteira. */
    void pedirChave() {
        tarefas.post(() -> {
            if (parada || codificador == null) return;
            Bundle pedido = new Bundle();
            pedido.putInt(MediaCodec.PARAMETER_KEY_REQUEST_SYNC_FRAME, 0);
            codificador.setParameters(pedido);
        });
    }

    /** A pessoa escolheu outra qualidade durante a transmissão. */
    void mudarQualidade(int novoLado, int novasImagens) {
        tarefas.post(() -> {
            if (parada || (novoLado == ladoMenor && novasImagens == imagensPorSegundo)) return;
            ladoMenor = novoLado;
            imagensPorSegundo = novasImagens;
            medir();
            trocarCodificador();
        });
    }

    void parar() {
        tarefas.post(() -> {
            if (parada) return;
            parada = true;
            contexto.getSystemService(DisplayManager.class).unregisterDisplayListener(giro);
            espelho.release();
            soltarCodificador();
            captura.stop();
            linha.quitSafely();
        });
    }

    private DisplayMetrics medidas() {
        DisplayMetrics medidas = new DisplayMetrics();
        contexto.getSystemService(DisplayManager.class).getDisplay(Display.DEFAULT_DISPLAY).getRealMetrics(medidas);
        return medidas;
    }

    /** Reduz a imagem mantendo a forma. Nem todo codificador aceita lados que não são múltiplos de 16. */
    private boolean medir() {
        float escala = Math.min(1f, (float) ladoMenor / Math.min(deLargura, deAltura));
        int novaLargura = Math.max(16, Math.round(deLargura * escala / 16) * 16);
        int novaAltura = Math.max(16, Math.round(deAltura * escala / 16) * 16);
        if (novaLargura == largura && novaAltura == altura) return false;
        largura = novaLargura;
        altura = novaAltura;
        return true;
    }

    /** A tela girou, o Fold abriu ou o aplicativo transmitido mudou de tamanho. */
    private void mudarTamanho(int novaLargura, int novaAltura) {
        if (parada) return;
        deLargura = novaLargura;
        deAltura = novaAltura;
        if (medir()) trocarCodificador();
    }

    private void trocarCodificador() {
        try {
            espelho.setSurface(null);
            soltarCodificador();
            prepararCodificador();
            espelho.resize(largura, altura, medidas().densityDpi);
            espelho.setSurface(entrada);
            enviar(RECOMECO, 0, new byte[0], null);
        } catch (IOException | IllegalStateException | IllegalArgumentException erro) {
            Log.w("Kymera", "Tela", erro);
            captura.stop();
        }
    }

    /** Nem todo celular comprime a qualidade escolhida. Sem ela, vale a que todos conseguem. */
    private void prepararCodificador() throws IOException {
        try {
            criarCodificador();
        } catch (IllegalStateException | IllegalArgumentException erro) {
            if (ladoMenor <= LADO_SEGURO && imagensPorSegundo <= IMAGENS_SEGURAS) throw erro;
            Log.w("Kymera", "Qualidade da tela", erro);
            ladoMenor = Math.min(ladoMenor, LADO_SEGURO);
            imagensPorSegundo = Math.min(imagensPorSegundo, IMAGENS_SEGURAS);
            medir();
            criarCodificador();
        }
    }

    private void criarCodificador() throws IOException {
        int bits = (int) (largura * (double) altura * imagensPorSegundo * BITS_POR_PONTO);
        MediaFormat formato = MediaFormat.createVideoFormat(MediaFormat.MIMETYPE_VIDEO_AVC, largura, altura);
        formato.setInteger(MediaFormat.KEY_COLOR_FORMAT, MediaCodecInfo.CodecCapabilities.COLOR_FormatSurface);
        formato.setInteger(MediaFormat.KEY_BIT_RATE, Math.max(MENOS_BITS, Math.min(bits, MAIS_BITS)));
        formato.setInteger(MediaFormat.KEY_FRAME_RATE, imagensPorSegundo);
        formato.setInteger(MediaFormat.KEY_I_FRAME_INTERVAL, 5);
        formato.setLong(MediaFormat.KEY_REPEAT_PREVIOUS_FRAME_AFTER, REPETIR_US);
        if (Build.VERSION.SDK_INT >= 29) formato.setFloat(MediaFormat.KEY_MAX_FPS_TO_ENCODER, imagensPorSegundo);
        MediaCodec novo = MediaCodec.createEncoderByType(MediaFormat.MIMETYPE_VIDEO_AVC);
        Surface novaEntrada = null;
        try {
            novo.setCallback(new Saida(), tarefas);
            novo.configure(formato, null, null, MediaCodec.CONFIGURE_FLAG_ENCODE);
            novaEntrada = novo.createInputSurface();
            novo.start();
        } catch (IllegalStateException | IllegalArgumentException erro) {
            novo.release();
            if (novaEntrada != null) novaEntrada.release();
            throw erro;
        }
        codificador = novo;
        entrada = novaEntrada;
    }

    private void soltarCodificador() {
        if (codificador != null) {
            codificador.release();
            codificador = null;
        }
        if (entrada != null) {
            entrada.release();
            entrada = null;
        }
    }

    private void enviar(byte tipo, long instante, byte[] antes, ByteBuffer imagem) {
        JavaScriptReplyProxy telasDoKymera = destino;
        if (telasDoKymera == null) return;
        int tamanho = imagem == null ? 0 : imagem.remaining();
        ByteBuffer pacote = ByteBuffer.allocate(9 + antes.length + tamanho).put(tipo).putLong(instante).put(antes);
        if (imagem != null) pacote.put(imagem);
        telas.post(() -> telasDoKymera.postMessage(pacote.array()));
    }

    private final class Saida extends MediaCodec.Callback {

        @Override
        public void onInputBufferAvailable(MediaCodec codec, int indice) {}

        @Override
        public void onOutputBufferAvailable(MediaCodec codec, int indice, MediaCodec.BufferInfo dados) {
            // Sobrou do codificador de antes de a tela girar.
            if (parada || codec != codificador) return;
            ByteBuffer saida = codec.getOutputBuffer(indice);
            if (saida == null) {
                codec.releaseOutputBuffer(indice, false);
                return;
            }
            saida.position(dados.offset).limit(dados.offset + dados.size);
            if ((dados.flags & MediaCodec.BUFFER_FLAG_CODEC_CONFIG) != 0) {
                // Vai junto de cada imagem inteira, para quem começa a ver no meio.
                cabecalho = new byte[saida.remaining()];
                saida.get(cabecalho);
            } else {
                boolean inteira = (dados.flags & MediaCodec.BUFFER_FLAG_KEY_FRAME) != 0;
                enviar(inteira ? CHAVE : COMUM, dados.presentationTimeUs, inteira ? cabecalho : new byte[0], saida);
            }
            codec.releaseOutputBuffer(indice, false);
        }

        @Override
        public void onError(MediaCodec codec, MediaCodec.CodecException erro) {
            Log.w("Kymera", "Tela", erro);
            if (codec == codificador) captura.stop();
        }

        @Override
        public void onOutputFormatChanged(MediaCodec codec, MediaFormat formato) {}
    }
}
