export {Pressable,ScrollView,StatusBar,StyleSheet,Switch,Text,View,View as SafeAreaView} from 'react-native-web'
export const SafeAreaProvider=({children})=>children
export const Platform={Version:36}
export const PermissionsAndroid={PERMISSIONS:{},RESULTS:{GRANTED:true},request:async()=>true,requestMultiple:async()=>({undefined:true})}
export const Alert={alert:(title,msg,buttons)=>{if(confirm(title+'\n'+(msg||'')))buttons?.at(-1)?.onPress?.()}}
export const Linking={openSettings:async()=>alert('Simulated permissions granted'),openURL:async()=>alert('Maps disabled in simulation')}
let state={active:false}
export const NativeModules={ForegroundServiceModule:{
snapshot:async()=>state,stopService:async()=>{state={active:false}},
startService:async sharing=>{state={active:true,sharing,broadcast:sharing,accuracy:6,peers:[18,43,72].map((distance,i)=>({id:String(i),lat:28.61+i*.0002,lon:77.21,age:i,signal:-53-i*12,distance}))}}
}}
