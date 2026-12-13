// Read-only deployment smoke test. Never use a real role code in CI.
import {readFileSync} from 'node:fs'
import assert from 'node:assert/strict'
const source=readFileSync('src/cloud.ts','utf8')
const [,url,key]=source.match(/const testProject=\{origin:'(https:\/\/[a-z0-9]+\.supabase\.co)',key:'(sb_publishable_[a-zA-Z0-9_-]+)'\}/)
const response=await fetch(url+'/rest/v1/rpc/helpaura_test',{
  method:'POST',headers:{apikey:key,'Content-Type':'application/json'},
  body:JSON.stringify({p_role:'customer',p_code:'00000000-0000-0000-0000-000000000000',p_action:'sync',p_payload:{},p_revision:-1}),
  redirect:'error',signal:AbortSignal.timeout(10000)
})
assert.ok([401,403].includes(response.status),'Unexpected HTTP status '+response.status)
const data=await response.json()
assert.equal(data.code,'42501')
assert.equal(data.message,'Invalid or expired test code')
console.log('PASS public endpoint reachable, private code required')

const settings=await fetch(url+'/auth/v1/settings',{headers:{apikey:key},redirect:'error',signal:AbortSignal.timeout(10000)})
assert.ok(settings.ok)
const auth=await settings.json()
assert.equal(auth.external.email,true)
assert.equal(auth.disable_signup,false)
assert.equal(auth.mailer_autoconfirm,false)
console.log('PASS live email provider and signup enabled with confirmation required')

console.log('Google sign-in enabled:',auth.external.google===true)
if(auth.external.google){
  const redirect=new URL(url+'/auth/v1/authorize')
  redirect.search=new URLSearchParams({provider:'google',redirect_to:'in.helpaura.mobile://auth/finish',prompt:'select_account',code_challenge_method:'s256',code_challenge:'A'.repeat(43)})
  const r=await fetch(redirect,{redirect:'manual',signal:AbortSignal.timeout(10000)})
  assert.ok([302,303,307].includes(r.status))
  const target=new URL(r.headers.get('location'))
  assert.equal(target.origin,'https://accounts.google.com')
  assert.equal(target.searchParams.get('redirect_uri'),url+'/auth/v1/callback')
  assert.equal(target.searchParams.get('prompt'),'select_account')
  console.log('PASS live Supabase redirect to Google account chooser')
}

const work=await fetch(url+'/rest/v1/rpc/helpaura_work',{
  method:'POST',headers:{apikey:key,'Content-Type':'application/json'},
  body:JSON.stringify({p_role:'customer',p_action:'sync'}),
  redirect:'error',signal:AbortSignal.timeout(10000)
})
assert.ok([401,403].includes(work.status),'Signed-in endpoint returned '+work.status)
console.log('PASS hosted job sync rejects unsigned clients')
