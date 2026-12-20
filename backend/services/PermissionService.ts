import {Platform, PermissionsAndroid, Alert, Linking} from 'react-native';
import {PERMISSIONS, RESULTS, request, requestMultiple, check} from 'react-native-permissions';

export interface PermissionStatus {
  location: boolean;
  bluetooth: boolean;
  allGranted: boolean;
}

class PermissionService {
  // Check current permission status
  async checkPermissions(): Promise<PermissionStatus> {
    try {
      let locationGranted = false;
      let bluetoothGranted = false;

      if (Platform.OS === 'android') {
        // Check location permission
        const locationStatus = await check(PERMISSIONS.ANDROID.ACCESS_FINE_LOCATION);
        locationGranted = locationStatus === RESULTS.GRANTED;

        // Check Bluetooth permissions based on Android version
        const apiLevel = Platform.Version as number;
        if (apiLevel >= 31) {
          // Android 12+ permissions
          const bluetoothScan = await check(PERMISSIONS.ANDROID.BLUETOOTH_SCAN);
          const bluetoothConnect = await check(PERMISSIONS.ANDROID.BLUETOOTH_CONNECT);
          bluetoothGranted = bluetoothScan === RESULTS.GRANTED && bluetoothConnect === RESULTS.GRANTED;
        } else {
          // For older Android versions, Bluetooth permissions are granted at install time
          bluetoothGranted = true;
        }
      } else {
        // iOS permissions
        const locationStatus = await check(PERMISSIONS.IOS.LOCATION_WHEN_IN_USE);
        locationGranted = locationStatus === RESULTS.GRANTED;
        
        const bluetoothStatus = await check(PERMISSIONS.IOS.BLUETOOTH);
        bluetoothGranted = bluetoothStatus === RESULTS.GRANTED;
      }

      return {
        location: locationGranted,
        bluetooth: bluetoothGranted,
        allGranted: locationGranted && bluetoothGranted,
      };
    } catch (error) {
      console.log('❌ Error checking permissions:', error);
      return {
        location: false,
        bluetooth: false,
        allGranted: false,
      };
    }
  }

  // Request all required permissions
  async requestAllPermissions(): Promise<PermissionStatus> {
    try {
      console.log('📋 Requesting permissions...');

      if (Platform.OS === 'android') {
        return await this.requestAndroidPermissions();
      } else {
        return await this.requestIOSPermissions();
      }
    } catch (error) {
      console.log('❌ Error requesting permissions:', error);
      return {
        location: false,
        bluetooth: false,
        allGranted: false,
      };
    }
  }

  // Request Android permissions
  private async requestAndroidPermissions(): Promise<PermissionStatus> {
    const apiLevel = Platform.Version as number;
    
    try {
      // Request location permissions
      const locationResult = await requestMultiple([
        PERMISSIONS.ANDROID.ACCESS_FINE_LOCATION,
        PERMISSIONS.ANDROID.ACCESS_COARSE_LOCATION,
      ]);

      const locationGranted = 
        locationResult[PERMISSIONS.ANDROID.ACCESS_FINE_LOCATION] === RESULTS.GRANTED &&
        locationResult[PERMISSIONS.ANDROID.ACCESS_COARSE_LOCATION] === RESULTS.GRANTED;

      let bluetoothGranted = true; // Default for older Android

      if (apiLevel >= 31) {
        // Android 12+ permissions
        const bluetoothResult = await requestMultiple([
          PERMISSIONS.ANDROID.BLUETOOTH_SCAN,
          PERMISSIONS.ANDROID.BLUETOOTH_CONNECT,
        ]);

        bluetoothGranted = 
          bluetoothResult[PERMISSIONS.ANDROID.BLUETOOTH_SCAN] === RESULTS.GRANTED &&
          bluetoothResult[PERMISSIONS.ANDROID.BLUETOOTH_CONNECT] === RESULTS.GRANTED;

        // Handle special case for BLUETOOTH_ADVERTISE (optional)
        try {
          await request(PERMISSIONS.ANDROID.BLUETOOTH_ADVERTISE);
        } catch (error) {
          console.log('ℹ️ BLUETOOTH_ADVERTISE permission not available or denied');
        }
      }

      const status = {
        location: locationGranted,
        bluetooth: bluetoothGranted,
        allGranted: locationGranted && bluetoothGranted,
      };

      if (!status.allGranted) {
        this.showPermissionDeniedAlert(status);
      }

      return status;
    } catch (error) {
      console.log('❌ Error requesting Android permissions:', error);
      return {
        location: false,
        bluetooth: false,
        allGranted: false,
      };
    }
  }

  // Request iOS permissions
  private async requestIOSPermissions(): Promise<PermissionStatus> {
    try {
      // Request location permission
      const locationResult = await request(PERMISSIONS.IOS.LOCATION_WHEN_IN_USE);
      const locationGranted = locationResult === RESULTS.GRANTED;

      // Request Bluetooth permission
      const bluetoothResult = await request(PERMISSIONS.IOS.BLUETOOTH);
      const bluetoothGranted = bluetoothResult === RESULTS.GRANTED;

      const status = {
        location: locationGranted,
        bluetooth: bluetoothGranted,
        allGranted: locationGranted && bluetoothGranted,
      };

      if (!status.allGranted) {
        this.showPermissionDeniedAlert(status);
      }

      return status;
    } catch (error) {
      console.log('❌ Error requesting iOS permissions:', error);
      return {
        location: false,
        bluetooth: false,
        allGranted: false,
      };
    }
  }

  // Show permission denied alert with guidance
  private showPermissionDeniedAlert(status: PermissionStatus): void {
    let message = 'Some permissions are required for the app to work properly:\n\n';
    
    if (!status.location) {
      message += '• Location: Required to share your GPS coordinates\n';
    }
    
    if (!status.bluetooth) {
      message += '• Bluetooth: Required to communicate with nearby devices\n';
    }

    message += '\nPlease grant these permissions in the app settings.';

    Alert.alert(
      'Permissions Required',
      message,
      [
        {
          text: 'Cancel',
          style: 'cancel',
        },
        {
          text: 'Open Settings',
          onPress: () => Linking.openSettings(),
        },
      ]
    );
  }

  // Show detailed permission explanations
  async showPermissionExplanation(): Promise<boolean> {
    return new Promise((resolve) => {
      Alert.alert(
        'Permission Required',
        'This app requires location and Bluetooth permissions to:\n\n' +
        '• Access your GPS location to share with nearby devices\n' +
        '• Use Bluetooth to discover and communicate with other devices running this app\n' +
        '• Run in the background to maintain connections\n\n' +
        'Your location data is only shared locally via Bluetooth and is not sent to any servers.',
        [
          {
            text: 'Cancel',
            style: 'cancel',
            onPress: () => resolve(false),
          },
          {
            text: 'Grant Permissions',
            onPress: () => resolve(true),
          },
        ]
      );
    });
  }

  // Check if we should show permission rationale
  async shouldShowRequestPermissionRationale(): Promise<boolean> {
    if (Platform.OS === 'android') {
      try {
        // For simplicity, always return false since rationale handling varies by Android version
        return false;
      } catch (error) {
        console.log('❌ Error checking permission rationale:', error);
        return false;
      }
    }
    return false;
  }

  // Request permissions with explanation flow
  async requestPermissionsWithExplanation(): Promise<PermissionStatus> {
    try {
      // First check current status
      const currentStatus = await this.checkPermissions();
      if (currentStatus.allGranted) {
        console.log('✅ All permissions already granted');
        return currentStatus;
      }

      // Show explanation if needed
      const shouldShowRationale = await this.shouldShowRequestPermissionRationale();
      if (shouldShowRationale) {
        const userWantsToGrant = await this.showPermissionExplanation();
        if (!userWantsToGrant) {
          console.log('❌ User declined permission explanation');
          return currentStatus;
        }
      }

      // Request permissions
      return await this.requestAllPermissions();
    } catch (error) {
      console.log('❌ Error in permission flow:', error);
      return {
        location: false,
        bluetooth: false,
        allGranted: false,
      };
    }
  }
}

export default new PermissionService();