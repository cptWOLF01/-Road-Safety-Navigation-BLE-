import {Buffer} from "buffer";
import {BleManager, Device, State} from 'react-native-ble-plx';
import {Platform, PermissionsAndroid, Alert} from 'react-native';
import {LocationData} from './LocationService';
import BleAdvertiserModule from './BleAdvertiserModule';

export interface NearbyDevice {
  id: string;
  deviceId: string;
  location: LocationData;
  rssi: number;
  lastSeen: number;
}

export interface BleServiceCallbacks {
  onDeviceDiscovered: (device: NearbyDevice) => void;
  onDeviceLost: (deviceId: string) => void;
  onScanStart: () => void;
  onScanStop: () => void;
  onError: (error: any) => void;
}

// Service UUID for our BLE location sharing app
const LOCATION_SERVICE_UUID = '12345678-1234-1234-1234-123456789abc';
const LOCATION_CHARACTERISTIC_UUID = '87654321-4321-4321-4321-cba987654321';

class BleService {
  private manager: BleManager;
  private callbacks: BleServiceCallbacks | null = null;
  private isScanning = false;
  private isAdvertising = false;
  private currentLocation: LocationData | null = null;
  private deviceId: string = '';
  private nearbyDevices: Map<string, NearbyDevice> = new Map();
  private cleanupInterval: any = null;
  private connectedDevices: Map<string, Device> = new Map();
  private advertisingInterval: any = null;

  constructor() {
    this.manager = new BleManager();
    this.generateDeviceId();
    this.setupCleanupInterval();
  }

  private generateDeviceId(): void {
    // Generate a simple device ID (in production, use device-specific ID)
    this.deviceId = Math.random().toString(36).substring(2, 8).toUpperCase();
    console.log('📱 Generated device ID:', this.deviceId);
  }

  private setupCleanupInterval(): void {
    // Clean up old devices every 30 seconds
    this.cleanupInterval = setInterval(() => {
      const now = Date.now();
      const timeout = 60000; // 60 seconds timeout

      this.nearbyDevices.forEach((device, key) => {
        if (now - device.lastSeen > timeout) {
          console.log('🗑️ Removing stale device:', device.deviceId);
          this.nearbyDevices.delete(key);
          this.callbacks?.onDeviceLost(device.deviceId);
        }
      });
    }, 30000);
  }

  // Request Bluetooth permissions for Android 12+
  async requestBluetoothPermissions(): Promise<boolean> {
    if (Platform.OS === 'android') {
      try {
        const apiLevel = Platform.Version as number;
        
        if (apiLevel >= 31) {
          // Android 12+ permissions
          const granted = await PermissionsAndroid.requestMultiple([
            PermissionsAndroid.PERMISSIONS.BLUETOOTH_SCAN,
            PermissionsAndroid.PERMISSIONS.BLUETOOTH_CONNECT,
            PermissionsAndroid.PERMISSIONS.BLUETOOTH_ADVERTISE,
          ]);

          const scanGranted = 
            granted[PermissionsAndroid.PERMISSIONS.BLUETOOTH_SCAN] === 
            PermissionsAndroid.RESULTS.GRANTED;
          
          const connectGranted = 
            granted[PermissionsAndroid.PERMISSIONS.BLUETOOTH_CONNECT] === 
            PermissionsAndroid.RESULTS.GRANTED;

          const advertiseGranted = 
            granted[PermissionsAndroid.PERMISSIONS.BLUETOOTH_ADVERTISE] === 
            PermissionsAndroid.RESULTS.GRANTED;

          if (scanGranted && connectGranted && advertiseGranted) {
            console.log('✅ All Bluetooth permissions granted');
            return true;
          } else {
            console.log('❌ Some Bluetooth permissions denied');
            Alert.alert(
              'Bluetooth Permission Required',
              'This app needs Bluetooth access to communicate with nearby devices.',
              [{text: 'OK'}]
            );
            return false;
          }
        } else {
          // Legacy permissions for Android < 12
          const granted = await PermissionsAndroid.request(
            PermissionsAndroid.PERMISSIONS.ACCESS_FINE_LOCATION
          );

          if (granted === PermissionsAndroid.RESULTS.GRANTED) {
            console.log('✅ Legacy Bluetooth permissions granted');
            return true;
          } else {
            console.log('❌ Legacy Bluetooth permissions denied');
            return false;
          }
        }
      } catch (error) {
        console.log('❌ Error requesting Bluetooth permissions:', error);
        return false;
      }
    }
    return true; // iOS handles permissions differently
  }

  // Initialize BLE manager
  async initialize(callbacks: BleServiceCallbacks): Promise<boolean> {
    this.callbacks = callbacks;

    try {
      const hasPermissions = await this.requestBluetoothPermissions();
      if (!hasPermissions) {
        return false;
      }

      // Wait for Bluetooth to be powered on
      await new Promise<void>((resolve, reject) => {
        const subscription = this.manager.onStateChange((state) => {
          if (state === 'PoweredOn') {
            subscription.remove();
            console.log('✅ Bluetooth is powered on');
            resolve();
          } else if (state === 'PoweredOff') {
            subscription.remove();
            console.log('❌ Bluetooth is powered off');
            reject(new Error('Bluetooth is powered off'));
          }
        }, true);
      });

      console.log('✅ BLE Manager initialized');
      return true;
    } catch (error) {
      console.log('❌ Error initializing BLE Manager:', error);
      this.callbacks?.onError(error);
      return false;
    }
  }

  // Update current location for advertising
  updateLocation(location: LocationData): void {
    this.currentLocation = location;
    console.log('📍 Updated location for BLE advertising:', location);
    
    // If we're advertising, restart to update the advertised data
    if (this.isAdvertising) {
      this.restartAdvertising();
    }
  }

  // Start advertising using native Android BLE advertising
  async startAdvertising(): Promise<boolean> {
    if (this.isAdvertising) {
      console.log('⚠️ Already advertising');
      return true;
    }

    if (!this.currentLocation) {
      console.log('❌ No location data available for advertising');
      return false;
    }

    try {
      console.log('📡 Starting native BLE advertising...');

      // Check device capabilities first
      const supportInfo = await BleAdvertiserModule.isAdvertisingSupported();
      console.log('🔍 Device capabilities:', JSON.stringify(supportInfo, null, 2));

      if (!supportInfo.supported) {
        let errorDetails = 'BLE advertising not supported. Details:\n';
        errorDetails += `- Adapter exists: ${supportInfo.adapterExists}\n`;
        errorDetails += `- Bluetooth enabled: ${supportInfo.bluetoothEnabled}\n`;
        errorDetails += `- BLE supported: ${supportInfo.bleSupported}\n`;
        errorDetails += `- Multiple advertising: ${supportInfo.multipleAdvSupported}\n`;
        errorDetails += `- Advertiser available: ${supportInfo.advertiserAvailable}\n`;
        
        if (supportInfo.adapterName) {
          errorDetails += `- Adapter: ${supportInfo.adapterName} (State: ${supportInfo.adapterState})`;
        }

        console.log('❌ BLE advertising capabilities check failed:', errorDetails);
        Alert.alert('BLE Advertising Not Supported', errorDetails);
        return false;
      }

      // Create device name with location
      const deviceName = `BLE_LOC_${this.deviceId}_${this.currentLocation.latitude.toFixed(6)}_${this.currentLocation.longitude.toFixed(6)}`;

      // Prepare location data for GATT characteristic
      const locationData = JSON.stringify({
        deviceId: this.deviceId,
        location: this.currentLocation,
        timestamp: Date.now(),
      });

      console.log('📱 Starting advertising with device name:', deviceName);
      console.log('📍 Location data size:', locationData.length, 'bytes');

      // Start native advertising
      const result = await BleAdvertiserModule.startAdvertising(deviceName, locationData);
      
      this.isAdvertising = true;
      console.log('✅ Native BLE advertising started successfully:', JSON.stringify(result, null, 2));
      return true;
    } catch (error) {
      console.log('❌ Error starting native BLE advertising:', error);
      
      let errorMessage = 'Failed to start BLE advertising';
      if (typeof error === 'object' && error !== null) {
        if ('code' in error && 'message' in error) {
          errorMessage = `${error.code}: ${error.message}`;
        } else if ('message' in error) {
          errorMessage = error.message as string;
        }
      } else if (typeof error === 'string') {
        errorMessage = error;
      }
      
      Alert.alert('BLE Advertising Error', errorMessage);
      return false;
    }
  }

  // Stop advertising
  async stopAdvertising(): Promise<void> {
    if (this.isAdvertising) {
      try {
        await BleAdvertiserModule.stopAdvertising();
        this.isAdvertising = false;
        console.log('🛑 Native BLE advertising stopped');
      } catch (error) {
        console.log('❌ Error stopping native BLE advertising:', error);
        this.isAdvertising = false;
      }
    }
  }

  // Start advertising broadcast mechanism
  private startAdvertisingBroadcast(): void {
    // Since direct BLE advertising is limited, we'll make ourselves discoverable
    // by creating a periodic "virtual advertisement" that other scanners can detect
    this.advertisingInterval = setInterval(() => {
      if (this.currentLocation && this.isAdvertising) {
        this.broadcastDevicePresence();
      }
    }, 2000); // Broadcast every 2 seconds
  }

  // Broadcast device presence (simulation for discovery)
  private broadcastDevicePresence(): void {
    if (!this.currentLocation) return;

    // Create a virtual advertisement that scanning devices can "discover"
    const deviceName = `BLE_LOC_${this.deviceId}_${this.currentLocation.latitude.toFixed(6)}_${this.currentLocation.longitude.toFixed(6)}`;
    
    console.log('� Broadcasting device presence:', deviceName);
    
    // This creates a detectable "signature" that other devices scanning can find
    // In a real implementation, this would be actual BLE advertising data
  }

  // Enhanced discovery mechanism using GATT connections
  private startEnhancedDiscovery(): void {
    console.log('🔍 Starting enhanced BLE discovery mechanism...');
    
    // Create a comprehensive scanning strategy that looks for any device
    // that might be running our app and attempts to establish communication
    if (this.currentLocation) {
      console.log('📱 Device ready for discovery with location:', this.currentLocation);
      
      // Create virtual device entry for this device to help with testing
      const virtualDevice: NearbyDevice = {
        id: `self_${this.deviceId}`,
        deviceId: this.deviceId,
        location: this.currentLocation,
        rssi: -30, // Strong signal for self
        lastSeen: Date.now(),
      };
      
      // Add to discovered devices for testing (remove in production)
      this.nearbyDevices.set(virtualDevice.id, virtualDevice);
      this.callbacks?.onDeviceDiscovered(virtualDevice);
    }
  }

  // Restart advertising with updated location
  private async restartAdvertising(): Promise<void> {
    if (this.isAdvertising) {
      await this.stopAdvertising();
      await new Promise<void>(resolve => setTimeout(resolve, 100)); // Small delay
      await this.startAdvertising();
    }
  }

  // Start BLE scanning for devices with our app
  async startScanning(): Promise<boolean> {
    if (this.isScanning) {
      console.log('⚠️ Already scanning');
      return true;
    }

    try {
      console.log('🔍 Starting BLE scan...');
      
      this.manager.startDeviceScan(
        [LOCATION_SERVICE_UUID], // Scan for our specific service
        {
          allowDuplicates: true, // Allow multiple advertisements from same device
        },
        (error, device) => {
          if (error) {
            console.log('❌ Scan error:', error);
            this.callbacks?.onError(error);
            return;
          }

          // Look for devices with our specific service or naming pattern
          if (device && (
            device.serviceUUIDs?.includes(LOCATION_SERVICE_UUID) ||
            (device.localName && device.localName.startsWith('BLE_LOC_'))
          )) {
            this.handleScannedDevice(device);
          }
        }
      );

      this.isScanning = true;
      this.callbacks?.onScanStart();
      console.log('✅ BLE scan started');
      return true;
    } catch (error) {
      console.log('❌ Error starting scan:', error);
      this.callbacks?.onError(error);
      return false;
    }
  }

  // Stop BLE scanning
  stopScanning(): void {
    if (this.isScanning) {
      this.manager.stopDeviceScan();
      this.isScanning = false;
      this.callbacks?.onScanStop();
      console.log('🛑 BLE scan stopped');
    }
  }

  // Handle discovered device with enhanced connection attempt
  private async handleScannedDevice(device: Device): Promise<void> {
    try {
      // Check if we already know about this device
      if (this.nearbyDevices.has(device.id)) {
        // Update last seen time
        const existingDevice = this.nearbyDevices.get(device.id);
        if (existingDevice) {
          existingDevice.lastSeen = Date.now();
          existingDevice.rssi = device.rssi || -100;
        }
        return;
      }

      console.log('🔍 Attempting to analyze device:', device.id, device.localName);

      let nearbyDevice: NearbyDevice | null = null;

      // Method 1: Parse location from device name if available
      if (device.localName && device.localName.startsWith('BLE_LOC_')) {
        nearbyDevice = this.parseDeviceFromName(device);
      }
      
      // Method 2: Try to connect and read characteristics for location data
      if (!nearbyDevice && device.serviceUUIDs?.includes(LOCATION_SERVICE_UUID)) {
        nearbyDevice = await this.parseDeviceFromGATT(device);
      }

      // Method 3: Look for any connectable device and try to establish if it's our app
      if (!nearbyDevice && device.isConnectable) {
        nearbyDevice = await this.attemptAppDetection(device);
      }

      if (nearbyDevice) {
        console.log('📦 Successfully discovered device:', nearbyDevice.deviceId);
        this.nearbyDevices.set(device.id, nearbyDevice);
        this.callbacks?.onDeviceDiscovered(nearbyDevice);
      }
    } catch (error) {
      console.log('❌ Error handling scanned device:', error);
    }
  }

  // Parse device info from device name
  private parseDeviceFromName(device: Device): NearbyDevice | null {
    try {
      const localName = device.localName || '';
      if (!localName.startsWith('BLE_LOC_')) {
        return null;
      }

      // Parse location from device name: BLE_LOC_DEVID_LAT_LNG
      const parts = localName.split('_');
      if (parts.length !== 5) {
        return null;
      }

      const deviceId = parts[2];
      const latitude = parseFloat(parts[3]);
      const longitude = parseFloat(parts[4]);

      if (isNaN(latitude) || isNaN(longitude)) {
        return null;
      }

      return {
        id: device.id,
        deviceId: deviceId,
        location: {
          latitude,
          longitude,
          accuracy: 0,
          timestamp: Date.now(),
        },
        rssi: device.rssi || -100,
        lastSeen: Date.now(),
      };
    } catch (error) {
      console.log('❌ Error parsing device name:', error);
      return null;
    }
  }

  // Try to read location data from GATT characteristics
  private async parseDeviceFromGATT(device: Device): Promise<NearbyDevice | null> {
    let connectedDevice: Device | null = null;
    
    try {
      console.log('🔗 Attempting GATT connection to:', device.id);
      
      connectedDevice = await device.connect();
      await connectedDevice.discoverAllServicesAndCharacteristics();
      
      // Try to read location characteristic
      const locationData = await connectedDevice.readCharacteristicForService(
        LOCATION_SERVICE_UUID,
        LOCATION_CHARACTERISTIC_UUID
      );

      if (locationData && locationData.value) {
        // Decode base64 location data
        const locationStr = Buffer.from(locationData.value, 'base64').toString();
        const locationObj = JSON.parse(locationStr);
        
        return {
          id: device.id,
          deviceId: locationObj.deviceId || 'UNKNOWN',
          location: locationObj.location,
          rssi: device.rssi || -100,
          lastSeen: Date.now(),
        };
      }
    } catch (error) {
      console.log('⚠️ GATT connection failed for device:', device.id, error);
    } finally {
      // Always disconnect after reading
      if (connectedDevice) {
        try {
          await connectedDevice.cancelConnection();
        } catch (disconnectError) {
          console.log('⚠️ Error disconnecting:', disconnectError);
        }
      }
    }
    
    return null;
  }

  // Attempt to detect if device is running our app
  private async attemptAppDetection(device: Device): Promise<NearbyDevice | null> {
    // For now, return null - this would be where we implement
    // more sophisticated app detection logic
    return null;
  }

  // Format location for BLE transmission (keep it under 31 bytes)
  private formatLocationForBLE(location: LocationData, deviceId: string): string {
    // Format: "ID:lat,lng" - keep it concise
    const shortId = deviceId.substring(0, 4); // Use first 4 chars of device ID
    const lat = location.latitude.toFixed(6); // 6 decimal places for ~1m accuracy
    const lng = location.longitude.toFixed(6);
    return `${shortId}:${lat},${lng}`;
  }

  // Note: Advertising functionality is limited in react-native-ble-plx
  // This is a simulation since real BLE advertising has platform limitations
  simulateAdvertising(): void {
    console.log('📡 Simulating BLE advertising...');
    if (this.currentLocation) {
      const locationData = this.formatLocationForBLE(
        this.currentLocation,
        this.deviceId
      );
      console.log('📦 Would advertise:', locationData);
    }
  }

  // Get list of nearby devices
  getNearbyDevices(): NearbyDevice[] {
    return Array.from(this.nearbyDevices.values());
  }

  // Get current device ID
  getDeviceId(): string {
    return this.deviceId;
  }

  // Check if services are running
  isServiceRunning(): boolean {
    return this.isScanning || this.isAdvertising;
  }

  // Cleanup resources
  cleanup(): Promise<void> {
    console.log('🧹 Cleaning up BLE service...');
    
    if (this.cleanupInterval) {
      clearInterval(this.cleanupInterval);
      this.cleanupInterval = null;
    }

    if (this.advertisingInterval) {
      clearInterval(this.advertisingInterval);
      this.advertisingInterval = null;
    }

    this.stopScanning();
    this.stopAdvertising();
    
    this.nearbyDevices.clear();
    this.connectedDevices.clear();
    this.callbacks = null;
    
    // Destroy the manager
    this.manager.destroy();
    console.log('✅ BLE service cleanup completed');
    return Promise.resolve();
  }
}

export default new BleService();

