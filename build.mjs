// Build the offline app and standalone preview from the same sources.
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs'
import { stripTypeScriptTypes } from 'node:module'
const read = path => readFileSync(path,'utf8')
// Only a Supabase project URL and a browser-safe publishable key may be embedded.
const origin=(process.env.SUPABASE_URL||'').trim().replace(/\/$/,'')
const key=(process.env.SUPABASE_PUBLISHABLE_KEY||'').trim()
if((origin||key)&&(!/^https:\/\/[a-z0-9]+\.supabase\.co$/.test(origin)||!/^sb_publishable_[A-Za-z0-9_-]+$/.test(key))){
  throw Error('Set both SUPABASE_URL and SUPABASE_PUBLISHABLE_KEY, or leave both unset for the offline preview.')
}
// The installed test build uses the same public project as the emergency test.
const emailLinks=process.argv.includes('--email-links')
const defaults=read('src/cloud.ts').match(/const testProject=\{origin:'([^']+)',key:'(sb_publishable_[A-Za-z0-9_-]+)'\}/)
const authURL=origin||(emailLinks?defaults[1]:'')
const authKey=key||(emailLinks?defaults[2]:'')
const mapsKey=(process.env.HELPAURA_MAPS_KEY||'').trim()
if(mapsKey&&!/^[A-Za-z0-9_-]{25,120}$/.test(mapsKey))throw Error('Invalid Maps client key')
const mapsOrigin=process.env.HELPAURA_MAPS_ORIGIN||'https://maps.appassets.androidplatform.net'
if(!/^https:\/\/[a-z0-9.-]+$/.test(mapsOrigin))throw Error('Expected an HTTPS map frame origin')
const modules = ['data','icons','pricing','contact','routing','google','location','model','journey','otp','pair','cloud','views','motion','bookings','media','notices','calls','urgent','maps','tracking','app']
const bundle = modules.map(name => {
  const source = stripTypeScriptTypes(read('src/'+name+'.ts'))
  // All internal imports are single-line named imports, without aliases.
  return source.replace(/^import .* from ['"]\.\/.*['"];?\s*$/gm,'').replace(/^export /gm,'')
}).join('\n')
const script = '"use strict";\n' + bundle
new Function(script) // fail the build on invalid JavaScript
const styles = [read('src/app.css'),read('src/glass.css'),read('src/maps.css')].join('\n').replace(/url\(([-a-z]+\.jpg)\)/g, (_,name) =>
  'url(data:image/jpeg;base64,'+readFileSync('assets/'+name).toString('base64')+')')
const html = `<!doctype html>
<html lang="en"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1,viewport-fit=cover,interactive-widget=resizes-content">
<meta name="otp-origin" content="${authURL}"><meta name="otp-key" content="${authKey}">
<meta name="maps-key" content="${mapsKey}"><meta name="maps-origin" content="${mapsOrigin}">
<meta name="email-links" content="${emailLinks?'team':''}">
<meta name="theme-color" content="#101a30"><title>HelpAura</title>
<style>${styles}</style></head><body>
<div id="phone"><div id="app"></div><dialog id="job-popup" class="job" aria-labelledby="job-title"></dialog><dialog id="sheet" aria-labelledby="sheet-title"></dialog><dialog id="trip-map" aria-labelledby="map-title"></dialog><dialog id="call" aria-label="Voice call"></dialog><div id="toast" role="status"></div></div>
<!-- ${read('assets/Lucide-LICENSE.txt')} -->
<script type="module">${script}</script></body></html>`
mkdirSync('www',{recursive:true})
writeFileSync('www/index.html',html)
writeFileSync('www/map.html',read('src/map.html'))
writeFileSync('www/auth-origin.txt',authURL+'\n')
console.log('Built HelpAura in www/index.html')
