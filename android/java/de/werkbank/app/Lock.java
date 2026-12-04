package de.werkbank.app;

import android.app.Activity;
import android.app.KeyguardManager;
import android.content.Context;
import android.hardware.biometrics.BiometricManager;
import android.hardware.biometrics.BiometricPrompt;
import android.os.Build;
import android.os.CancellationSignal;

/** Sperre der App: Fingerabdruck (oder Gesicht), ersatzweise die PIN bzw. das Muster des Handys. Prüfen tut Android. */
final class Lock {
    private Lock() {}

    interface Result {
        void done(boolean ok, int error);
    }

    static boolean enabled(Context context) {
        return App.prefs(context).getBoolean("lock", false);
    }

    static boolean secure(Context context) {
        return context.getSystemService(KeyguardManager.class).isDeviceSecure();
    }

    @SuppressWarnings("deprecation")
    static void ask(Activity activity, String title, Result result) {
        BiometricPrompt.Builder builder = new BiometricPrompt.Builder(activity).setTitle(title);
        if (Build.VERSION.SDK_INT >= 30) builder.setAllowedAuthenticators(BiometricManager.Authenticators.BIOMETRIC_WEAK | BiometricManager.Authenticators.DEVICE_CREDENTIAL);
        else builder.setDeviceCredentialAllowed(true);
        builder.build().authenticate(new CancellationSignal(), activity.getMainExecutor(), new BiometricPrompt.AuthenticationCallback() {
            @Override
            public void onAuthenticationSucceeded(BiometricPrompt.AuthenticationResult r) {
                result.done(true, 0);
            }

            @Override
            public void onAuthenticationError(int code, CharSequence message) {
                result.done(false, code);
            }
        });
    }
}
