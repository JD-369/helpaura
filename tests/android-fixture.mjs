// Only run in an isolated emulator checkout. No real login, user, or external traffic.
import {readFileSync,writeFileSync} from 'node:fs'
import assert from 'node:assert/strict'
assert.ok(process.env.CI&&process.cwd().endsWith('/helpaura-emulator'))
const main='android-preview/src/main/java/app/hepaura/preview/MainActivity.java'
const source=readFileSync(main,'utf8')
const hook='web.setWebChromeClient(new WebChromeClient() {'
assert.ok(source.includes(hook))
writeFileSync(main,source.replace(hook,hook+`
    @Override public boolean onConsoleMessage(android.webkit.ConsoleMessage m) {
        if(m.message().matches("HA_[A-Z_]+"))android.util.Log.i("HelpAuraTest",m.message());
        return true;
    }`))
const receiver=main.replace('MainActivity','SignInReturnActivity')
writeFileSync(receiver,readFileSync(receiver,'utf8')
  .replace('Intent intent = getIntent();','android.util.Log.i("HelpAuraTest","HA_INTENT"); Intent intent = getIntent();')
  .replace('startActivity(new Intent','android.util.Log.i("HelpAuraTest","HA_CAPTURED"); startActivity(new Intent'))
function fixture(){
  // Check the former parsing rule on the same Android WebView as the new flow.
  try{
    const link=new URL('in.helpaura.mobile://auth/finish?code=synthetic')
    console.log(link.host==='auth'&&link.pathname==='/finish'?'HA_LEGACY_OK':'HA_LEGACY_REJECTED')
  }catch{console.log('HA_LEGACY_THROW')}
  window.addEventListener('unhandledrejection',()=>console.log('HA_REJECTED'))
  window.addEventListener('helpaura-auth',()=>console.log('HA_EVENT'))
  window.addEventListener('error',()=>console.log('HA_SCRIPT_ERROR'))
  const project=document.querySelector('meta[name="otp-origin"]').content
  const verifier='V'.repeat(43)
  const key='helpaura.login.'+project
  if(!localStorage.getItem(key))localStorage.setItem(key,JSON.stringify({
    google:true,role:'customer',contact:'',until:Date.now()+600000,verifier
  }))
  let calls=0
  window.fetch=async(url,opts)=>{
    if(url!==project+'/auth/v1/token?grant_type=pkce')throw Error('Unexpected request')
    const body=JSON.parse(opts.body)
    if(body.code_verifier!==verifier||body.auth_code!=='9de3d245-8479-4231-9549-f4df01d7a7ff')throw Error('Invalid request')
    calls++
    console.log('HA_EXCHANGE')
    return new Response(JSON.stringify({access_token:'simulated',expires_in:3600,user:{
      id:'simulated',email:'tester@example.org',email_confirmed_at:'2026-01-01',identities:[{provider:'google'}]}}))
  }
  const watch=setInterval(()=>{
    if(document.querySelector('.intro')){
      console.log('HA_READY')
      if(!window.HelpAuraGoogle?.pending)console.log('HA_NO_BRIDGE')
      else if(window.HelpAuraGoogle.pending())console.log('HA_QUEUED')
    }
    if(document.querySelector('.auth-failed'))console.log('HA_SIGNIN_ERROR')
    if(document.querySelector('.slides')&&calls===1&&!localStorage.getItem(key)&&!window.HelpAuraGoogle.pending()){
      clearInterval(watch)
      console.log('HA_HOME')
    }
  },500)
}
const path='www/index.html'
writeFileSync(path,readFileSync(path,'utf8').replace('<script type="module">',()=>'<script>('+fixture.toString()+')()</script><script type="module">'))
