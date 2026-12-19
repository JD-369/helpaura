import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import {execFileSync} from 'node:child_process'
const sql=input=>execFileSync('psql',['-X','-qAt','-v','ON_ERROR_STOP=1','-d','helpaura_ci'],{input,encoding:'utf8'}).trim()
// Run in a disposable database. No outbound networking or live credentials.
sql(`create schema auth;
create role service_role;
create table auth.users(id uuid primary key,email text,email_confirmed_at timestamptz);
create function auth.uid() returns uuid language sql as $$ select current_setting('request.jwt.claim.sub',true)::uuid $$;
create schema vault;
create view vault.decrypted_secrets as select 'helpaura_sender_125' as name,'{}' as decrypted_secret union all select 'helpaura_gateway_125','test';
create schema net;
create table net.calls(data jsonb);
create function net.http_post(url text,headers jsonb,body jsonb,timeout_milliseconds int) returns void language sql as $$insert into net.calls select body where headers->>'Authorization'='Bearer test'$$;`
+readFileSync('supabase/work.sql','utf8')+readFileSync('supabase/push.sql','utf8'))
const uid=i=>'10000000-0000-4000-8000-00000000000'+i
const job='a'.repeat(32)
sql(`insert into auth.users select ('10000000-0000-4000-8000-00000000000'||n)::uuid, 'u'||n,now() from generate_series(1,3) n;
insert into helpaura_private.pilot_members(email) select email from auth.users;
insert into helpaura_private.pilot_workers(uid,handle,label,trade,online) values('${uid(2)}','${uid(2)}','A','plumber',true),('${uid(3)}','${uid(3)}','B','plumber',true);
insert into helpaura_private.push_devices(token,actor,binding,role) select email,id,id,case when email='u1' then 'customer' else 'provider' end from auth.users;`)
function mutate(actor,stmt){
  sql("set request.jwt.claim.sub='"+uid(actor)+"';"+stmt)
}
function check(expected,event){
  const ticket=sql("select data->>'ticket' from net.calls limit 1")
  assert.ok(ticket)
  const call="select public.helpaura_claim_push('"+ticket+"')"
  for(const role of ['anon','authenticated'])assert.throws(()=>sql('set role '+role+';'+call))
  const result=JSON.parse(sql('set role service_role;'+call))
  assert.equal(result.key,job+':'+event)
  assert.deepEqual(result.devices.map(d=>d.token).sort(),expected)
  assert.ok(!JSON.stringify(result).includes('Private'))
  assert.ok(['true','t'].includes(sql('set role service_role;'+call+' is null')))
  sql('truncate net.calls')
}
mutate(1,`insert into helpaura_private.pilot_jobs(id,customer,body) values('${job}','${uid(1)}','{"title":"Private","urgent":true}')`)
check(['u2','u3'],'post')
const update=(actor,body)=>mutate(actor,`update helpaura_private.pilot_jobs set body=body||'${JSON.stringify(body)}'`)
update(2,{quotes:[{id:'abc'}]})
check(['u1'],'bid-abc')
mutate(1,`update helpaura_private.pilot_jobs set target='${uid(2)}',body=body||'{"assigned":"provider","selectedQuote":"abc"}'`)
check(['u2'],'accepted')
for(const [actor,field,event] of [[1,'testPaid','payment'],[2,'departed','depart'],[2,'arrivedAt','arrive'],[2,'verifiedAt','verified'],[2,'workStartedAt','started'],[2,'workEndedAt','finished'],[1,'completed','credit'],[1,'review','rating']]){
  update(actor,{[field]:true})
  check([actor===1?'u2':'u1'],event)
}
update(2,{trip:{metres:100}})
assert.equal(sql('select count(*) from net.calls'),'0')
update(2,{messages:[{text:'Private'}]})
check(['u1'],'message-0')
update(1,{cancelled:true})
check(['u2'],'cancel')
console.log('PASS private push triggers, participants, chat redaction, single-use server claims and journey milestones')
