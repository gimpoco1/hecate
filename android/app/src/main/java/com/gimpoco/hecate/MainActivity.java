package com.gimpoco.hecate;

import com.getcapacitor.BridgeActivity;
import android.os.Bundle;

public class MainActivity extends BridgeActivity {
    @Override
    public void onCreate(Bundle savedInstanceState) {
        registerPlugin(JourneyActivityPlugin.class);
        if (android.os.Build.VERSION.SDK_INT >= 34 && getSystemService(android.health.connect.HealthConnectManager.class) != null) {
            registerPlugin(JourneyHealthPlugin.class);
        }
        registerPlugin(PersistentStoragePlugin.class);
        registerPlugin(AppIconPlugin.class);
        registerPlugin(NavigationScreenPlugin.class);
        super.onCreate(savedInstanceState);
    }
}
