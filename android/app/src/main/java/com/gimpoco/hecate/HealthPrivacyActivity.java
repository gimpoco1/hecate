package com.gimpoco.hecate;

import android.app.Activity;
import android.os.Bundle;
import android.webkit.WebView;

/** Display the bundled policy when Health Connect asks for the permission rationale. */
public class HealthPrivacyActivity extends Activity {
    @Override
    public void onCreate(Bundle state) {
        super.onCreate(state);
        WebView policy = new WebView(this);
        setContentView(policy);
        policy.loadUrl("file:///android_asset/public/privacy-policy.html");
    }
}
