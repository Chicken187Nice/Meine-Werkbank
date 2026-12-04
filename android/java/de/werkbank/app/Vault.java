package de.werkbank.app;

import android.app.Activity;
import android.content.Context;
import android.content.pm.PackageManager;
import android.hardware.biometrics.BiometricManager;
import android.hardware.biometrics.BiometricPrompt;
import android.hardware.fingerprint.FingerprintManager;
import android.os.Build;
import android.os.CancellationSignal;
import android.security.keystore.KeyGenParameterSpec;
import android.security.keystore.KeyPermanentlyInvalidatedException;
import android.security.keystore.KeyProperties;
import android.util.Base64;
import android.util.Log;
import java.security.GeneralSecurityException;
import java.security.KeyStore;
import javax.crypto.Cipher;
import javax.crypto.KeyGenerator;
import javax.crypto.SecretKey;
import javax.crypto.spec.GCMParameterSpec;

/**
 * Messenger-Tresor per Fingerabdruck. Gespeichert wird nicht das Passwort, sondern nur der daraus abgeleitete Schlüssel
 * für genau diesen Tresor – verschlüsselt mit einem Schlüssel im Sicherheitsbereich des Handys, den Android erst nach
 * einem erkannten Fingerabdruck benutzen lässt. Ein neu angelernter Finger macht ihn ungültig.
 */
final class Vault {
    private Vault() {}

    private static final String ALIAS = "wb-tresor";

    interface Result {
        /** error: "" bei Erfolg, sonst "abbruch", "neu" (neu einrichten) oder "fehler". */
        void done(String error, String key);
    }

    @SuppressWarnings("deprecation")
    static boolean possible(Context context) {
        if (Build.VERSION.SDK_INT >= 30) return context.getSystemService(BiometricManager.class).canAuthenticate(BiometricManager.Authenticators.BIOMETRIC_STRONG) == BiometricManager.BIOMETRIC_SUCCESS;
        if (!context.getPackageManager().hasSystemFeature(PackageManager.FEATURE_FINGERPRINT)) return false;
        return context.getSystemService(BiometricManager.class).canAuthenticate() == BiometricManager.BIOMETRIC_SUCCESS;
    }

    /** "" = nicht möglich, "bereit" = kann eingerichtet werden, "an:<salt>" = für dieses Konto eingerichtet. */
    static String state(Context context, String id) {
        if (!possible(context)) return "";
        String[] saved = App.prefs(context).getString("vault", "").split("\\|");
        return saved.length == 4 && saved[0].equals(id) ? "an:" + saved[1] : "bereit";
    }

    static void clear(Context context) {
        App.prefs(context).edit().remove("vault").apply();
        try {
            store().deleteEntry(ALIAS);
        } catch (Exception e) {
            Log.w("Werkbank", "Schlüssel ließ sich nicht löschen", e);
        }
    }

    private static KeyStore store() throws Exception {
        KeyStore s = KeyStore.getInstance("AndroidKeyStore");
        s.load(null);
        return s;
    }

    static void save(Activity activity, String id, String salt, String key, Result result) {
        try {
            clear(activity);
            KeyGenerator g = KeyGenerator.getInstance(KeyProperties.KEY_ALGORITHM_AES, "AndroidKeyStore");
            g.init(new KeyGenParameterSpec.Builder(ALIAS, KeyProperties.PURPOSE_ENCRYPT | KeyProperties.PURPOSE_DECRYPT)
                    .setBlockModes(KeyProperties.BLOCK_MODE_GCM).setEncryptionPaddings(KeyProperties.ENCRYPTION_PADDING_NONE)
                    .setKeySize(256).setUserAuthenticationRequired(true).setInvalidatedByBiometricEnrollment(true).build());
            Cipher c = Cipher.getInstance("AES/GCM/NoPadding");
            c.init(Cipher.ENCRYPT_MODE, g.generateKey());
            ask(activity, "Fingerabdruck für den Messenger einrichten", c, result, done -> {
                byte[] sealed = done.doFinal(Base64.decode(key, Base64.NO_WRAP));
                App.prefs(activity).edit().putString("vault", id + "|" + salt + "|" + Base64.encodeToString(done.getIV(), Base64.NO_WRAP) + "|" + Base64.encodeToString(sealed, Base64.NO_WRAP)).apply();
                return "";
            });
        } catch (Exception e) {
            Log.w("Werkbank", "Einrichten nicht möglich", e);
            result.done("fehler", "");
        }
    }

    static void open(Activity activity, String id, Result result) {
        String[] saved = App.prefs(activity).getString("vault", "").split("\\|");
        if (saved.length != 4 || !saved[0].equals(id)) {
            result.done("neu", "");
            return;
        }
        try {
            Cipher c = Cipher.getInstance("AES/GCM/NoPadding");
            c.init(Cipher.DECRYPT_MODE, (SecretKey) store().getKey(ALIAS, null), new GCMParameterSpec(128, Base64.decode(saved[2], Base64.NO_WRAP)));
            ask(activity, "Messenger entsperren", c, result, done -> Base64.encodeToString(done.doFinal(Base64.decode(saved[3], Base64.NO_WRAP)), Base64.NO_WRAP));
        } catch (KeyPermanentlyInvalidatedException | NullPointerException e) {
            clear(activity);
            result.done("neu", "");
        } catch (Exception e) {
            Log.w("Werkbank", "Entsperren nicht möglich", e);
            result.done("fehler", "");
        }
    }

    private interface Work {
        String run(Cipher cipher) throws GeneralSecurityException;
    }

    private static void ask(Activity activity, String title, Cipher cipher, Result result, Work work) {
        BiometricPrompt.Builder builder = new BiometricPrompt.Builder(activity).setTitle(title)
                .setNegativeButton("Abbrechen", activity.getMainExecutor(), (d, w) -> result.done("abbruch", ""));
        if (Build.VERSION.SDK_INT >= 30) builder.setAllowedAuthenticators(BiometricManager.Authenticators.BIOMETRIC_STRONG);
        builder.build().authenticate(new BiometricPrompt.CryptoObject(cipher), new CancellationSignal(), activity.getMainExecutor(), new BiometricPrompt.AuthenticationCallback() {
            @Override
            public void onAuthenticationSucceeded(BiometricPrompt.AuthenticationResult r) {
                try {
                    result.done("", work.run(r.getCryptoObject().getCipher()));
                } catch (Exception e) {
                    Log.w("Werkbank", "Schlüssel unbrauchbar", e);
                    result.done("fehler", "");
                }
            }

            @Override
            public void onAuthenticationError(int code, CharSequence message) {
                result.done("abbruch", "");
            }
        });
    }
}
