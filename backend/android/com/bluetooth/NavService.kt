package com.bluetooth

import android.app.*
import android.bluetooth.BluetoothManager
import android.bluetooth.le.*
import android.content.Intent
import android.location.*
import android.os.*
import androidx.core.app.NotificationCompat
import com.facebook.react.bridge.Arguments
import java.nio.ByteBuffer

@Suppress("MissingPermission")
class NavService : Service(), LocationListener {
    companion object {
        private var live: NavService? = null
        private var error = ""
        private val uuid = ParcelUuid.fromString("12345678-1234-1234-1234-123456789abc")
        @JvmStatic fun snapshot() = Arguments.createMap().apply {
            putString("error", error)
            putBoolean("active", live != null)
            live?.let { s ->
                putBoolean("sharing", s.sharing)
                putBoolean("broadcast", s.broadcast)
                s.fix?.let { putDouble("accuracy", it.accuracy.toDouble()) }
                val list = Arguments.createArray()
                for ((id,p) in s.peers) list.pushMap(Arguments.createMap().apply {
                    putString("id",id)
                    putInt("signal",p.signal)
                    putDouble("lat",p.lat)
                    putDouble("lon",p.lon)
                    putInt("age",((SystemClock.elapsedRealtime()-p.time)/1000).toInt())
                    s.fix?.let {
                        val d = FloatArray(1)
                        Location.distanceBetween(it.latitude,it.longitude,p.lat,p.lon,d)
                        putDouble("distance",d[0].toDouble())
                    }
                })
                putArray("peers", list)
            }
        }
    }
    private data class Peer(val lat:Double,val lon:Double,val signal:Int,val time:Long)
    private val peers = mutableMapOf<String,Peer>()
    private val handler = Handler(Looper.getMainLooper())
    private val gps by lazy { getSystemService(LocationManager::class.java)!! }
    private val adapter by lazy { getSystemService(BluetoothManager::class.java)?.adapter }
    private var scanner: BluetoothLeScanner? = null
    private var radio: BluetoothLeAdvertiser? = null
    private var ad: AdvertiseCallback? = null
    private var sharing = false
    private var broadcast = false
    private var fix: Location? = null
    private val scan = object: ScanCallback() {
        override fun onScanFailed(code:Int) { if(live === this@NavService) fail("Bluetooth scan failed ($code). Wait 30 seconds and retry.") }
        override fun onScanResult(type:Int,result:ScanResult) {
            val data = result.scanRecord?.getServiceData(uuid) ?: return
            if(data.size != 9 || data[0].toInt()!=1) return
            val buf = ByteBuffer.wrap(data)
            val lat = buf.getInt(1)/1e5
            val lon = buf.getInt(5)/1e5
            if(lat !in -90.0..90.0 || lon !in -180.0..180.0) return
            val id = result.device.address
            if(peers.size < 100 || peers.containsKey(id))
                peers[id] = Peer(lat,lon,result.rssi,result.timestampNanos/1000000)
        }
    }
    override fun onBind(intent:Intent): IBinder? = null
    override fun onStartCommand(intent:Intent?, flags:Int, startId:Int):Int {
        if(intent?.action != "START_SERVICE") {
            stopSelf()
            return START_NOT_STICKY
        }
        if(live != null) return START_NOT_STICKY
        sharing = intent.getBooleanExtra("share",false)
        error = ""
        live = this
        try {
            val channel = "navsafe"
            if(Build.VERSION.SDK_INT >= 26) getSystemService(NotificationManager::class.java)!!
                .createNotificationChannel(NotificationChannel(channel,"NavSafe session",NotificationManager.IMPORTANCE_LOW))
            val stop = PendingIntent.getService(this,1,Intent(this,NavService::class.java).setAction("STOP"),PendingIntent.FLAG_IMMUTABLE)
            startForeground(1,NotificationCompat.Builder(this,channel)
                .setContentTitle(if(sharing) "NavSafe • Location sharing enabled" else "NavSafe • Scanning nearby")
                .setSmallIcon(android.R.drawable.ic_menu_mylocation)
                .setContentIntent(PendingIntent.getActivity(this,0,Intent(this,MainActivity::class.java),PendingIntent.FLAG_IMMUTABLE))
                .setOngoing(true).addAction(0,"Stop",stop).build())
            scanner = adapter?.bluetoothLeScanner ?: error("Turn on Bluetooth and retry.")
            if(sharing) radio = adapter?.bluetoothLeAdvertiser ?: error("This phone cannot broadcast. Try scan only.")
            if(!gps.isProviderEnabled("gps")) error("Turn on GPS and retry.")
            gps.requestLocationUpdates("gps",5000L,0f,this)
            val filter = ScanFilter.Builder().setServiceData(uuid,byteArrayOf(1)).build()
            scanner!!.startScan(listOf(filter),ScanSettings.Builder().setScanMode(ScanSettings.SCAN_MODE_BALANCED).build(),scan)
            tick()
        } catch(e:Exception) { fail(e.message ?: "Check Bluetooth and location permissions.") }
        return START_NOT_STICKY
    }
    private fun tick() {
        try {
            if(adapter?.isEnabled != true || !gps.isProviderEnabled("gps")) return fail("Bluetooth or GPS turned off.")
            val now = SystemClock.elapsedRealtime()
            peers.entries.removeAll { now-it.value.time > 20000 }
            if(fix?.let { now-it.elapsedRealtimeNanos/1000000 > 30000 } == true) {
                fix = null
                silence()
            }
            handler.postDelayed({ tick() },1000)
        } catch(e:Exception) { fail("Check nearby device and location access.") }
    }
    private fun silence() {
        ad?.let { radio?.stopAdvertising(it) }
        ad = null
        broadcast = false
    }
    override fun onLocationChanged(location:Location) {
        if(live !== this || SystemClock.elapsedRealtime()-location.elapsedRealtimeNanos/1000000 > 30000) return
        val old = fix
        fix = location
        if(!sharing || (ad != null && old != null && old.latitude == location.latitude && old.longitude == location.longitude)) return
        try {
            silence()
            val bytes = ByteBuffer.allocate(9).put(1.toByte()).putInt((location.latitude*1e5).toInt()).putInt((location.longitude*1e5).toInt()).array()
            val callback = object: AdvertiseCallback() {
                override fun onStartSuccess(settings:AdvertiseSettings) { if(ad === this) broadcast = true }
                override fun onStartFailure(code:Int) { if(ad === this) fail("Broadcast failed ($code). Try scan only.") }
            }
            ad = callback
            radio!!.startAdvertising(AdvertiseSettings.Builder().setConnectable(false).setAdvertiseMode(1).build(),
                AdvertiseData.Builder().addServiceData(uuid,bytes).build(),callback)
        } catch(e:Exception) { fail("Unable to broadcast location.") }
    }
    override fun onProviderDisabled(provider:String) { fail("GPS disabled.") }
    override fun onProviderEnabled(provider:String) {}
    override fun onStatusChanged(provider:String?,status:Int,extras:Bundle?) {}
    private fun fail(reason:String) {
        error = reason
        stopSelf()
    }
    override fun onDestroy() {
        live = null
        handler.removeCallbacksAndMessages(null)
        runCatching { silence() }
        runCatching { scanner?.stopScan(scan) }
        runCatching { gps.removeUpdates(this) }
        super.onDestroy()
    }
}
