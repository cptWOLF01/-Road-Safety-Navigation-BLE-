package com.bluetooth;

import android.content.Intent;
import com.facebook.react.bridge.ReactApplicationContext;
import com.facebook.react.bridge.ReactContextBaseJavaModule;
import com.facebook.react.bridge.ReactMethod;
import com.facebook.react.bridge.Promise;

public class ForegroundServiceModule extends ReactContextBaseJavaModule {
    private static ReactApplicationContext reactContext;

    ForegroundServiceModule(ReactApplicationContext context) {
        super(context);
        reactContext = context;
    }

    @Override
    public String getName() {
        return "ForegroundServiceModule";
    }

    @ReactMethod
    public void snapshot(Promise promise) {
        new android.os.Handler(android.os.Looper.getMainLooper()).post(() -> promise.resolve(NavService.snapshot()));
    }

    @ReactMethod
    public void startService(boolean share, Promise promise) {
        try {
            Intent serviceIntent = new Intent(reactContext, NavService.class);
            serviceIntent.setAction("START_SERVICE");
            serviceIntent.putExtra("share", share);
            androidx.core.content.ContextCompat.startForegroundService(reactContext,serviceIntent);
            promise.resolve(true);
        } catch (Exception e) {
            promise.reject("START_SERVICE_ERROR", e.getMessage(), e);
        }
    }

    @ReactMethod
    public void stopService(Promise promise) {
        try {
            Intent serviceIntent = new Intent(reactContext, NavService.class);
            serviceIntent.setAction("STOP_SERVICE");
            reactContext.stopService(serviceIntent);
            promise.resolve(true);
        } catch (Exception e) {
            promise.reject("STOP_SERVICE_ERROR", e.getMessage(), e);
        }
    }
}
