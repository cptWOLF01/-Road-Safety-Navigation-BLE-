const fs=require('fs')
const source=fs.readFileSync('../frontend/App.tsx','utf8').replaceAll("'react-native'","'./mock'").replaceAll("'react-native-safe-area-context'","'./mock'")
const js=require('esbuild').buildSync({stdin:{contents:source+"\nimport {createRoot} from 'react-dom/client';createRoot(document.querySelector('#root')).render(<App/>);",loader:'tsx',resolveDir:process.cwd()},bundle:true,minify:true,write:false,define:{__DEV__:'false'}}).outputFiles[0].text
const html=`<!doctype html><meta charset=utf-8><meta name=viewport content="width=device-width,initial-scale=1"><title>NavSafe simulator</title><style>body{margin:0;background:#202020;display:grid;place-content:center;height:100dvh;color:#dddddd;font:13px system-ui;text-align:center}#root{display:flex;flex-direction:column;width:min(393px,96vw);height:min(830px,90dvh);border:5px solid #444444;border-radius:32px;overflow:hidden;text-align:left;box-shadow:0 12px 60px #000000}footer{margin-top:10px}</style><div id=root></div><footer>NavSafe preview · Simulated BLE and GPS</footer><script>${js.replaceAll('</script','<\\/script')}</script>`
fs.writeFileSync('NavSafe.html',html)
require('http').createServer((req,res)=>{res.setHeader('Content-Type','text/html; charset=utf-8');res.end(fs.readFileSync('NavSafe.html'))}).listen(5189,'127.0.0.1',()=>console.log('http://127.0.0.1:5189'))


