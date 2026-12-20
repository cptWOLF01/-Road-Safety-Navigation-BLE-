package com.bluetooth;

import android.bluetooth.BluetoothAdapter;
import android.bluetooth.BluetoothGatt;
import android.bluetooth.BluetoothGattCharacteristic;
import android.bluetooth.BluetoothGattDescriptor;
import android.bluetooth.BluetoothGattServer;
import android.bluetooth.BluetoothGattServerCallback;
import android.bluetooth.BluetoothGattService;
import android.bluetooth.BluetoothManager;
import android.bluetooth.BluetoothDevice;
import android.bluetooth.le.AdvertiseCallback;
import android.bluetooth.le.AdvertiseData;
import android.bluetooth.le.AdvertiseSettings;
import android.bluetooth.le.BluetoothLeAdvertiser;
import android.content.Context;
import android.os.ParcelUuid;
import android.util.Log;

import com.facebook.react.bridge.Arguments;
import com.facebook.react.bridge.Promise;
import com.facebook.react.bridge.ReactApplicationContext;
import com.facebook.react.bridge.ReactContextBaseJavaModule;
import com.facebook.react.bridge.ReactMethod;
import com.facebook.react.bridge.WritableMap;

import java.util.UUID;

public class BleAdvertiserModule extends ReactContextBaseJavaModule {
    private static final String TAG = "BleAdvertiserModule";
    
    // Service and Characteristic UUIDs
    private static final UUID SERVICE_UUID = UUID.fromString("12345678-1234-1234-1234-123456789abc");
    private static final UUID CHARACTERISTIC_UUID = UUID.fromString("87654321-4321-4321-4321-cba987654321");
    
    private BluetoothAdapter bluetoothAdapter;
    private BluetoothLeAdvertiser advertiser;
    private BluetoothGattServer gattServer;
    private BluetoothManager bluetoothManager;
    private boolean isAdvertising = false;
    private Promise advertisingPromise = null; // Store promise for callback
    
    public BleAdvertiserModule(ReactApplicationContext reactContext) {
        super(reactContext);
        bluetoothManager = (BluetoothManager) reactContext.getSystemService(Context.BLUETOOTH_SERVICE);
        bluetoothAdapter = bluetoothManager.getAdapter();
    }

    @Override
    public String getName() {
        return "BleAdvertiserModule";
    }

    @ReactMethod
    public void startAdvertising(String deviceName, String locationData, Promise promise) {
        try {
            Log.d(TAG, "Starting advertising with device name: " + deviceName);
            
            if (!bluetoothAdapter.isEnabled()) {
                String error = "Bluetooth is not enabled";
                Log.e(TAG, error);
                promise.reject("BLUETOOTH_DISABLED", error);
                return;
            }

            // Check if BLE is supported
            if (!getReactApplicationContext().getPackageManager().hasSystemFeature("android.hardware.bluetooth_le")) {
                String error = "BLE is not supported on this device";
                Log.e(TAG, error);
                promise.reject("BLE_NOT_SUPPORTED", error);
                return;
            }

            if (!bluetoothAdapter.isMultipleAdvertisementSupported()) {
                String error = "BLE advertising not supported on this device. Device capabilities: " + 
                              "BluetoothAdapter=" + bluetoothAdapter.getName() + 
                              ", State=" + bluetoothAdapter.getState();
                Log.e(TAG, error);
                promise.reject("ADVERTISING_NOT_SUPPORTED", error);
                return;
            }

            advertiser = bluetoothAdapter.getBluetoothLeAdvertiser();
            if (advertiser == null) {
                String error = "Cannot get BLE advertiser - may be null due to adapter state or hardware limitations";
                Log.e(TAG, error);
                promise.reject("ADVERTISER_NULL", error);
                return;
            }

            Log.d(TAG, "All checks passed, setting up GATT server...");
            
            // Try to set the Bluetooth adapter name (requires BLUETOOTH_ADMIN permission)
            try {
                if (bluetoothAdapter.setName(deviceName)) {
                    Log.d(TAG, "Successfully set Bluetooth adapter name to: " + deviceName);
                } else {
                    Log.w(TAG, "Failed to set Bluetooth adapter name, will use default");
                }
            } catch (SecurityException e) {
                Log.w(TAG, "Permission denied for setting adapter name: " + e.getMessage());
            }
            
            // Setup GATT server first
            if (!setupGattServer(locationData)) {
                String error = "Failed to setup GATT server";
                Log.e(TAG, error);
                promise.reject("GATT_SERVER_FAILED", error);
                return;
            }

            Log.d(TAG, "GATT server setup successful, starting advertising...");

            // Create advertise settings
            AdvertiseSettings settings = new AdvertiseSettings.Builder()
                    .setAdvertiseMode(AdvertiseSettings.ADVERTISE_MODE_BALANCED)
                    .setTxPowerLevel(AdvertiseSettings.ADVERTISE_TX_POWER_MEDIUM)
                    .setConnectable(true)
                    .setTimeout(0)
                    .build();

            // Create advertise data with service UUID
            AdvertiseData data = new AdvertiseData.Builder()
                    .setIncludeDeviceName(true) // Include the default device name
                    .setIncludeTxPowerLevel(false)
                    .addServiceUuid(ParcelUuid.fromString(SERVICE_UUID.toString()))
                    .build();

            // Create scan response data 
            AdvertiseData scanResponse = new AdvertiseData.Builder()
                    .setIncludeDeviceName(true)
                    .build();

            Log.d(TAG, "Starting BLE advertising with settings configured...");
            
            // Store promise for callback resolution
            advertisingPromise = promise;
            
            // Start advertising
            advertiser.startAdvertising(settings, data, scanResponse, advertiseCallback);
            
            // Don't resolve promise here - wait for callback
            Log.d(TAG, "Advertising start request sent, waiting for callback...");
            
        } catch (SecurityException e) {
            String error = "Security exception - missing permissions: " + e.getMessage();
            Log.e(TAG, error, e);
            advertisingPromise = null;
            promise.reject("SECURITY_EXCEPTION", error);
        } catch (Exception e) {
            String error = "Unexpected error starting advertising: " + e.getMessage();
            Log.e(TAG, error, e);
            advertisingPromise = null;
            promise.reject("ADVERTISING_ERROR", error);
        }
    }

    @ReactMethod
    public void stopAdvertising(Promise promise) {
        try {
            if (advertiser != null && isAdvertising) {
                advertiser.stopAdvertising(advertiseCallback);
                isAdvertising = false;
            }
            
            if (gattServer != null) {
                gattServer.close();
                gattServer = null;
            }
            
            promise.resolve("Advertising stopped");
            Log.d(TAG, "Stopped BLE advertising");
            
        } catch (Exception e) {
            Log.e(TAG, "Error stopping advertising", e);
            promise.reject("STOP_ADVERTISING_ERROR", e.getMessage());
        }
    }

    @ReactMethod
    public void isAdvertisingSupported(Promise promise) {
        try {
            WritableMap result = Arguments.createMap();
            
            boolean adapterExists = bluetoothAdapter != null;
            boolean bluetoothEnabled = adapterExists && bluetoothAdapter.isEnabled();
            boolean bleSupported = getReactApplicationContext().getPackageManager().hasSystemFeature("android.hardware.bluetooth_le");
            boolean multipleAdvSupported = adapterExists && bluetoothAdapter.isMultipleAdvertisementSupported();
            boolean advertiserAvailable = false;
            
            if (bluetoothEnabled) {
                BluetoothLeAdvertiser testAdvertiser = bluetoothAdapter.getBluetoothLeAdvertiser();
                advertiserAvailable = testAdvertiser != null;
            }
            
            result.putBoolean("adapterExists", adapterExists);
            result.putBoolean("bluetoothEnabled", bluetoothEnabled);
            result.putBoolean("bleSupported", bleSupported);
            result.putBoolean("multipleAdvSupported", multipleAdvSupported);
            result.putBoolean("advertiserAvailable", advertiserAvailable);
            result.putBoolean("supported", bluetoothEnabled && bleSupported && multipleAdvSupported && advertiserAvailable);
            
            if (adapterExists) {
                result.putString("adapterName", bluetoothAdapter.getName());
                result.putInt("adapterState", bluetoothAdapter.getState());
            }
            
            Log.d(TAG, "Advertising support check - " +
                      "Adapter: " + adapterExists + 
                      ", Enabled: " + bluetoothEnabled + 
                      ", BLE: " + bleSupported + 
                      ", MultiAdv: " + multipleAdvSupported + 
                      ", Advertiser: " + advertiserAvailable);
            
            promise.resolve(result);
        } catch (Exception e) {
            Log.e(TAG, "Error checking advertising support", e);
            promise.reject("CHECK_ERROR", e.getMessage());
        }
    }

    private boolean setupGattServer(String locationData) {
        try {
            Log.d(TAG, "Setting up GATT server...");
            
            gattServer = bluetoothManager.openGattServer(getReactApplicationContext(), gattServerCallback);
            if (gattServer == null) {
                Log.e(TAG, "Failed to open GATT server");
                return false;
            }
            
            // Create the location service
            BluetoothGattService service = new BluetoothGattService(
                    SERVICE_UUID,
                    BluetoothGattService.SERVICE_TYPE_PRIMARY
            );

            // Create location characteristic
            BluetoothGattCharacteristic characteristic = new BluetoothGattCharacteristic(
                    CHARACTERISTIC_UUID,
                    BluetoothGattCharacteristic.PROPERTY_READ | BluetoothGattCharacteristic.PROPERTY_NOTIFY,
                    BluetoothGattCharacteristic.PERMISSION_READ
            );

            // Set the location data
            characteristic.setValue(locationData.getBytes());
            
            // Add characteristic to service
            if (!service.addCharacteristic(characteristic)) {
                Log.e(TAG, "Failed to add characteristic to service");
                return false;
            }
            
            // Add service to GATT server
            if (!gattServer.addService(service)) {
                Log.e(TAG, "Failed to add service to GATT server");
                return false;
            }
            
            Log.d(TAG, "GATT server setup completed successfully with location data length: " + locationData.length());
            return true;
            
        } catch (SecurityException e) {
            Log.e(TAG, "Security exception in GATT server setup: " + e.getMessage(), e);
            return false;
        } catch (Exception e) {
            Log.e(TAG, "Error setting up GATT server: " + e.getMessage(), e);
            return false;
        }
    }

    private final AdvertiseCallback advertiseCallback = new AdvertiseCallback() {
        @Override
        public void onStartSuccess(AdvertiseSettings settingsInEffect) {
            super.onStartSuccess(settingsInEffect);
            isAdvertising = true;
            Log.d(TAG, "BLE advertising started successfully with mode: " + settingsInEffect.getMode());
            
            if (advertisingPromise != null) {
                WritableMap result = Arguments.createMap();
                result.putString("status", "success");
                result.putString("message", "BLE advertising started successfully");
                result.putInt("mode", settingsInEffect.getMode());
                result.putInt("txPower", settingsInEffect.getTxPowerLevel());
                advertisingPromise.resolve(result);
                advertisingPromise = null;
            }
        }

        @Override
        public void onStartFailure(int errorCode) {
            super.onStartFailure(errorCode);
            isAdvertising = false;
            
            String errorMessage = getAdvertiseErrorMessage(errorCode);
            Log.e(TAG, "BLE advertising failed with error code: " + errorCode + " - " + errorMessage);
            
            if (advertisingPromise != null) {
                advertisingPromise.reject("ADVERTISING_START_FAILED", "Error code: " + errorCode + " - " + errorMessage);
                advertisingPromise = null;
            }
        }
    };

    private String getAdvertiseErrorMessage(int errorCode) {
        switch (errorCode) {
            case AdvertiseCallback.ADVERTISE_FAILED_ALREADY_STARTED:
                return "Advertising already started";
            case AdvertiseCallback.ADVERTISE_FAILED_DATA_TOO_LARGE:
                return "Advertising data too large";
            case AdvertiseCallback.ADVERTISE_FAILED_FEATURE_UNSUPPORTED:
                return "Advertising feature unsupported";
            case AdvertiseCallback.ADVERTISE_FAILED_INTERNAL_ERROR:
                return "Internal error";
            case AdvertiseCallback.ADVERTISE_FAILED_TOO_MANY_ADVERTISERS:
                return "Too many advertisers";
            default:
                return "Unknown error";
        }
    }

    private final BluetoothGattServerCallback gattServerCallback = new BluetoothGattServerCallback() {
        @Override
        public void onConnectionStateChange(BluetoothDevice device, int status, int newState) {
            super.onConnectionStateChange(device, status, newState);
            Log.d(TAG, "GATT connection state changed: " + newState + " for device: " + device.getAddress());
        }

        @Override
        public void onCharacteristicReadRequest(BluetoothDevice device, int requestId, int offset, BluetoothGattCharacteristic characteristic) {
            super.onCharacteristicReadRequest(device, requestId, offset, characteristic);
            
            if (CHARACTERISTIC_UUID.equals(characteristic.getUuid())) {
                Log.d(TAG, "Location characteristic read request from: " + device.getAddress());
                gattServer.sendResponse(device, requestId, BluetoothGatt.GATT_SUCCESS, offset, characteristic.getValue());
            } else {
                gattServer.sendResponse(device, requestId, BluetoothGatt.GATT_FAILURE, offset, null);
            }
        }

        @Override
        public void onServiceAdded(int status, BluetoothGattService service) {
            super.onServiceAdded(status, service);
            Log.d(TAG, "GATT service added with status: " + status);
        }
    };
}