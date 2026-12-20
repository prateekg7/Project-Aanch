import {readFileSync,readdirSync,writeFileSync} from 'node:fs'
import {loadEnv} from 'vite'
const assets=readdirSync('dist/assets').map(f=>'/assets/'+f)
const api=(loadEnv('production',process.cwd()).VITE_API_URL||'/api').replace(/\/$/,'')
const config={assets:[...assets,'/','/manifest.webmanifest','/logo.svg','/logo-small.svg','/logo-dark.svg','/logo-dark-small.svg'],api,cache:'sheetlahar-'+Date.now()}
writeFileSync('dist/sw.js','const config='+JSON.stringify(config)+'\n'+readFileSync('worker.js','utf8'))
