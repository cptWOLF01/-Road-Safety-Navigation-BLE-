import Geolocation from 'react-native-geolocation-service';
import {Platform, PermissionsAndroid, Alert} from 'react-native';

export interface LocationData {
  latitude: number;
  longitude: number;
  accuracy: number;
  timestamp: number;
}

export interface LocationServiceCallbacks {
  onLocationUpdate: (location: LocationData) => void;
  onLocationError: (error: any) => void;
}

class LocationService {
  private watchId: number | null = null;
  private callbacks: LocationServiceCallbacks | null = null;
  private isWatching = false;

  // Request location permissions for Android
  async requestLocationPermission(): Promise<boolean> {
    if (Platform.OS === 'android') {
      try {
        const granted = await PermissionsAndroid.requestMultiple([
          PermissionsAndroid.PERMISSIONS.ACCESS_FINE_LOCATION,
          PermissionsAndroid.PERMISSIONS.ACCESS_COARSE_LOCATION,
        ]);

        const fineLocationGranted = 
          granted[PermissionsAndroid.PERMISSIONS.ACCESS_FINE_LOCATION] === 
          PermissionsAndroid.RESULTS.GRANTED;
        
        const coarseLocationGranted = 
          granted[PermissionsAndroid.PERMISSIONS.ACCESS_COARSE_LOCATION] === 
          PermissionsAndroid.RESULTS.GRANTED;

        if (fineLocationGranted && coarseLocationGranted) {
          console.log('✅ Location permissions granted');
          return true;
        } else {
          console.log('❌ Location permissions denied');
          Alert.alert(
            'Location Permission Required',
            'This app needs location access to share your GPS coordinates with nearby devices.',
            [{text: 'OK'}]
          );
          return false;
        }
      } catch (error) {
        console.log('❌ Error requesting location permissions:', error);
        return false;
      }
    }
    return true; // iOS handles permissions differently
  }

  // Get current location once
  async getCurrentLocation(): Promise<LocationData | null> {
    return new Promise((resolve) => {
      Geolocation.getCurrentPosition(
        (position) => {
          const locationData: LocationData = {
            latitude: position.coords.latitude,
            longitude: position.coords.longitude,
            accuracy: position.coords.accuracy || 0,
            timestamp: position.timestamp,
          };
          console.log('📍 Current location obtained:', locationData);
          resolve(locationData);
        },
        (error) => {
          console.log('❌ Error getting current location:', error);
          resolve(null);
        },
        {
          enableHighAccuracy: true,
          timeout: 15000,
          maximumAge: 10000,
        }
      );
    });
  }

  // Start watching location changes
  async startLocationTracking(callbacks: LocationServiceCallbacks): Promise<boolean> {
    if (this.isWatching) {
      console.log('⚠️ Location tracking already active');
      return true;
    }

    const hasPermission = await this.requestLocationPermission();
    if (!hasPermission) {
      return false;
    }

    this.callbacks = callbacks;

    try {
      this.watchId = Geolocation.watchPosition(
        (position) => {
          const locationData: LocationData = {
            latitude: position.coords.latitude,
            longitude: position.coords.longitude,
            accuracy: position.coords.accuracy || 0,
            timestamp: position.timestamp,
          };
          
          console.log('📍 Location update:', locationData);
          this.callbacks?.onLocationUpdate(locationData);
        },
        (error) => {
          console.log('❌ Location tracking error:', error);
          this.callbacks?.onLocationError(error);
        },
        {
          enableHighAccuracy: true,
          distanceFilter: 1, // Update when moved at least 1 meter
          interval: 5000, // Update every 5 seconds
          fastestInterval: 2000, // Fastest update every 2 seconds
          showLocationDialog: true,
          forceRequestLocation: true,
        }
      );

      this.isWatching = true;
      console.log('✅ Location tracking started with watchId:', this.watchId);
      return true;
    } catch (error) {
      console.log('❌ Error starting location tracking:', error);
      return false;
    }
  }

  // Stop watching location changes
  stopLocationTracking(): void {
    if (this.watchId !== null) {
      Geolocation.clearWatch(this.watchId);
      this.watchId = null;
      this.isWatching = false;
      this.callbacks = null;
      console.log('🛑 Location tracking stopped');
    }
  }

  // Check if location tracking is active
  isLocationTracking(): boolean {
    return this.isWatching;
  }

  // Format location for BLE advertising (keep it under 31 bytes)
  static formatLocationForBLE(location: LocationData, deviceId: string): string {
    // Format: "ID:lat,lng" - keep it concise
    const shortId = deviceId.substring(0, 4); // Use first 4 chars of device ID
    const lat = location.latitude.toFixed(6); // 6 decimal places for ~1m accuracy
    const lng = location.longitude.toFixed(6);
    return `${shortId}:${lat},${lng}`;
  }

  // Parse location from BLE advertisement
  static parseLocationFromBLE(data: string): {deviceId: string, location: LocationData} | null {
    try {
      const [deviceId, coords] = data.split(':');
      const [latStr, lngStr] = coords.split(',');
      
      const latitude = parseFloat(latStr);
      const longitude = parseFloat(lngStr);
      
      if (isNaN(latitude) || isNaN(longitude)) {
        return null;
      }

      return {
        deviceId,
        location: {
          latitude,
          longitude,
          accuracy: 0, // Unknown from BLE data
          timestamp: Date.now(),
        }
      };
    } catch (error) {
      console.log('❌ Error parsing BLE location data:', error);
      return null;
    }
  }
}

export default new LocationService();