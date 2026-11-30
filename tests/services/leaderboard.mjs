import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { makeDanceChart } from '../../src/game/chart.js';
import { LEADERBOARD_VERSION, EXPECTED_JUDGMENTS, VERSION_RULES, normalizeAlias, snapshotResult, validResult } from '../../src/services/leaderboard-rules.js';
import { createLeaderboardService, FIGURE_VERSIONS } from '../../src/services/leaderboard.js';
import { rememberIdentity, dropLegacyIdentity, ownerKey, savedName, LEGACY_TAG_KEY, ALIAS_KEY } from '../../src/services/leaderboard-identity.js';
import { captureLeaderboardResult, clearLeaderboardResult, getLeaderboardResult, subscribeLeaderboardResult, markLeaderboardDebugUse } from '../../src/services/leaderboard-result.js';
import { v1Song } from '../game/v1-song.mjs';
const song = JSON.parse(readFileSync(new URL('../../src/song-mulassa.json', import.meta.url)));
const judgedIn = chart => chart.reduce((sum,n) => sum + 1 + (n.end && !n.balloon ? 1 : 0),0);
for (let d = 0; d < 3; d++) assert.equal(judgedIn(makeDanceChart(v1Song, d)), VERSION_RULES['mulassa-v1'].judgments[d], 'chart changes require a new leaderboard version');
// the local trial's short chart is not mulassa-v1: not one of its runs, however good, makes a result to publish
for (let d = 0; d < 3; d++) {
  const n = judgedIn(makeDanceChart(song, d));
  assert.equal(n, EXPECTED_JUDGMENTS[d], 'the short chart has its own contract');
  const result = snapshotResult({ diff: d, counts: { perfect: n, good: 0, miss: 0 }, score: 1000, maxCombo: n }, { reason: 'end', query: new URLSearchParams() });
  assert.equal(result.version, LEADERBOARD_VERSION);
  assert(!validResult({ ...result, version: 'mulassa-v1' }), 'short counts cannot be relabelled as v1');
}
// the Drac publishes to its own board, with its own counts, and only as the Drac
for (const d of [0, 1, 2]) {
  const n = VERSION_RULES['drac-v1'].judgments[d], drac = { figureId: 'drac-valls', figureVersion: 'drac-v1', diff: d, counts: { perfect: n, good: 0, miss: 0 }, score: 1000, maxCombo: n };
  const r = snapshotResult(drac, { reason: 'end', query: new URLSearchParams() });
  assert.equal(r.version, 'drac-v1');
  assert.equal(snapshotResult({ ...drac, figureId: 'mulassa-valls' }, { reason: 'end', query: new URLSearchParams() }), null, 'the Drac’s version is not the Mulassa’s figure');
  assert.equal(snapshotResult({ ...drac, practice: {} }, { reason: 'end', query: new URLSearchParams() }), null);
  assert.equal(snapshotResult(drac, { reason: 'end', query: new URLSearchParams('autoplay') }), null);
}
assert.equal(snapshotResult({ figureId: 'mulassa-valls', figureVersion: 'mulassa-v2-short', diff: 0, counts: { perfect: 108, good: 0, miss: 0 }, score: 1, maxCombo: 1 }, { reason: 'end', query: new URLSearchParams() }), null);
assert.equal(normalizeAlias('  A\u0300necd’Òdena '), 'Ànecd’Òdena'); assert.equal(normalizeAlias('Ànec d’Òdena'), null, 'no spaces');
for (const a of ['x','<script>','a@example.com','🎮🎮','a'.repeat(21)]) assert.equal(normalizeAlias(a), null);
const game = { diff:0, counts:{ perfect:70,good:20,miss:18 },score:54321,maxCombo:50 };
const clean = snapshotResult(game,{reason:'end',query:new URLSearchParams()});
assert(clean && Object.isFrozen(clean) && Object.isFrozen(clean.counts));
game.counts.perfect = 1; assert.equal(clean.counts.perfect,70); game.counts.perfect = 70;
for (const q of ['autoplay','from=0','from=50','view=front','perf=no3d','perf=nohud','perf&hide=crowd']) assert.equal(snapshotResult(game,{reason:'end',query:new URLSearchParams(q)}),null);
assert(snapshotResult(game,{reason:'end',query:new URLSearchParams('mute&offset=60')}));
assert.equal(snapshotResult(game,{reason:'collapse',query:new URLSearchParams()}),null);
assert.equal(snapshotResult({...game,practice:{}},{reason:'end',query:new URLSearchParams()}),null);
assert.equal(snapshotResult(game,{reason:'end',query:new URLSearchParams(),debugUsed:true}),null);
assert(validResult({...clean,counts:{perfect:20,good:50,miss:38}}),'under 70% finished runs may publish');
assert(!validResult({...clean,maxCombo:91}));
assert(!validResult({...clean,counts:{perfect:70,good:20,miss:17}}));
assert(!validResult({...clean,score:NaN}));
let observed;
const off = subscribeLeaderboardResult(r => { observed=r; });
captureLeaderboardResult(game,'end',new URLSearchParams()); assert.equal(observed.score,54321);
clearLeaderboardResult(); assert.equal(getLeaderboardResult(),null);
markLeaderboardDebugUse(); assert.equal(captureLeaderboardResult(game,'end',new URLSearchParams()),null); off();

let auth=null, log=[], deferred;
const client = {
  auth:{ getSession:async()=>({data:{session:auth}}), signInAnonymously:async args=>{log.push(['signup',args]); auth={access_token:'test-only'};return {data:{session:auth}};},signOut:async()=>{auth=null;return {};} },
  rpc:async(name,args)=>{log.push([name,args]); if(deferred) await deferred; return {data:name==='submit_result'?[{improved:true,quality:90,score:54321}]:[]};},
  functions:{invoke:async(name,args)=>{log.push([name,args]);return {data:{deleted:true}};}},
};
const service=createLeaderboardService({configured:true,publishingEnabled:true,captchaRequired:true,getClient:async()=>client});
await service.listAll(); assert.equal(auth,null,'public reading does not create a player'); assert.deepEqual(log.at(-1),['get_leaderboard_all_v2',{p_version:LEADERBOARD_VERSION,p_period:'all',p_offset:0,p_limit:50}],'the joint board: every level, all time, the first page');
await service.listAll({offset:100,limit:500}); assert.deepEqual(log.at(-1),['get_leaderboard_all_v2',{p_version:LEADERBOARD_VERSION,p_period:'all',p_offset:100,p_limit:50}],'a later page; at most 50 a call');
await service.listAll({offset:-3,limit:0}); assert.deepEqual(log.at(-1)[1].p_offset,0);
await service.levelPodium({figure:'drac-valls',level:2}); assert.deepEqual(log.at(-1),['get_level_podium_v2',{p_version:FIGURE_VERSIONS['drac-valls'],p_difficulty:2}],'one level of the figure\'s own board');
{ const c3={...client,rpc:async()=>({data:null,error:{message:'boom'},status:500})};
  await assert.rejects(createLeaderboardService({configured:true,publishingEnabled:false,captchaRequired:true,getClient:async()=>c3}).listAll(),{code:'server',detail:'rpc:Error:500'},'the server answered with an error: not «connectar»');
  const c4={...client,rpc:async()=>({data:null,error:{message:'TypeError: Failed to fetch',details:'',hint:'',code:''},status:0})};
  await assert.rejects(createLeaderboardService({configured:true,publishingEnabled:false,captchaRequired:true,getClient:async()=>c4}).listAll(),{code:'unavailable'},'no answer at all is a connection problem');
}
// 2026-09-28: production lacked check_alias_free, so submit_result failed with 42883 (PostgREST 404) and the player read
// «No s'ha pogut connectar». A server-side refusal is 'server', with the codes (never the text) in `detail` for Sentry.
{ let session=null;
  const c5={auth:{getSession:async()=>({data:{session}}),signInAnonymously:async()=>({data:{session:null},error:null})},
    rpc:async()=>({data:null,error:{message:'function leaderboard_private.check_alias_free(text, uuid) does not exist',details:null,hint:'No function matches',code:'42883'},status:404})};
  const svc=createLeaderboardService({configured:true,publishingEnabled:true,captchaRequired:true,getClient:async()=>c5});
  session={access_token:'test-only'};
  await assert.rejects(svc.publish(clean,'mguellsegarra'),e=>e.code==='server' && e.detail==='rpc:42883:404' && !/connectar/.test(e.message) && !e.detail.includes('check_alias'));
  // Supabase Auth refusals (supabase-js AuthApiError shapes): the anonymous sign-in with the Turnstile token
  session=null;
  const authFail=(name,code,status,message)=>{c5.auth.signInAnonymously=async()=>({data:{session:null},error:Object.assign(new Error(message),{name,code,status})});};
  for (const [name,code,status,message,want] of [
    ['AuthApiError','captcha_failed',400,'captcha protection: request disallowed (timeout-or-duplicate)','captcha_failed'],
    ['AuthApiError','anonymous_provider_disabled',422,'Anonymous sign-ins are disabled','closed'],
    ['AuthApiError','over_request_rate_limit',429,'Request rate limit reached','rate_limit'],
    ['AuthApiError','unexpected_failure',500,'Internal Server Error','server'],
    ['AuthRetryableFetchError',undefined,0,'Failed to fetch','unavailable']]) {
    authFail(name,code,status,message);
    await assert.rejects(svc.publish(clean,'mguellsegarra',{captchaToken:'t'}),e=>e.code===want && e.detail===`auth:${code??name}:${status}`,`${code??name} → ${want}`);
  }
}
await assert.rejects(service.publish(clean,'Ànec'),{code:'captcha'});
assert.equal(log.filter(x=>x[0]==='signup').length,0);
assert.equal((await service.publish(clean,'Ànec',{captchaToken:'test-token'})).improved,true);
assert.equal(log.find(x=>x[0]==='signup')[1].options.captchaToken,'test-token');
await service.publish(clean,'Ànec'); assert.equal(log.filter(x=>x[0]==='signup').length,1);
{ const c5={...client,rpc:async(name,args)=>{log.push([name,args]);return {data:args.p_alias};}}; let a5=null; c5.auth={...client.auth,getSession:async()=>({data:{session:a5}}),signInAnonymously:async()=>{a5={};return {data:{session:a5}};}};
  const s5=createLeaderboardService({configured:true,publishingEnabled:true,captchaRequired:true,getClient:async()=>c5});
  await assert.rejects(s5.createProfile('a b'),{code:'invalid'}); await assert.rejects(s5.createProfile('Novell'),{code:'captcha'});
  assert.equal(await s5.createProfile(' Novell ',{captchaToken:'t'}),'Novell','«Crea»: a session and a nickname, no result'); assert.deepEqual(log.at(-1),['update_alias',{p_alias:'Novell'}]);
}
let resolve; deferred=new Promise(r=>{resolve=r;});
const pending=service.publish(clean,'Ànec'); await assert.rejects(service.publish(clean,'Ànec'),{code:'busy'}); resolve(); await pending; deferred=null;
await assert.rejects(service.publish({...clean,score:-1},'Ànec'),{code:'invalid'});
client.rpc=async()=>({error:{message:'leaderboard_rate_limit'}});
await assert.rejects(service.publish(clean,'Ànec'),{code:'rate_limit'});
client.rpc=async()=>({error:{message:'leaderboard_alias_taken',code:'23505'}});
await assert.rejects(service.publish(clean,'Ànec'),{code:'taken',message:'Aquest sobrenom ja és d’algú. Prova’n un altre.'});
client.rpc=async()=>({error:{message:'leaderboard_score_ceiling',code:'22023'}}); // 0015: more than a perfect run
await assert.rejects(service.publish(clean,'Ànec'),{code:'ceiling',message:'Aquesta puntuació supera el màxim possible del nivell i no es pot publicar.'});
client.rpc=async()=>({error:{message:'leaderboard_invalid_alias_blocked',code:'22023'}}); // the server's lists drifted from the client's
await assert.rejects(service.publish(clean,'Ànec'),{code:'blocked',message:'Aquest sobrenom no es pot fer servir. Tria’n un altre.'});
client.rpc=async()=>{throw new Error('private-detail');};
await assert.rejects(service.listAll(),e=>e.code==='unavailable' && !e.message.includes('private-detail'));
const readonly=createLeaderboardService({configured:true,publishingEnabled:false,captchaRequired:true,getClient:async()=>client});
await assert.rejects(readonly.publish(clean,'Ànec'),{code:'disabled'});
await readonly.deleteProfile(); assert.equal(auth,null,'deletion remains available when publication is off');
const absent=createLeaderboardService({configured:false,publishingEnabled:false,getClient:()=>{throw new Error('must not load');}});
await assert.rejects(absent.listAll(),{code:'disabled'});
// Recovery by e-mail code: attach the address to this browser's profile; if it already owns one, sign in to that instead.
{ const calls=[]; let session={user:{}}, updateError=null, otpError=null, verifyError=null;
  const c6={auth:{getSession:async()=>({data:{session}}),
    updateUser:async a=>{calls.push(['update',a]);return {error:updateError};},
    signInWithOtp:async a=>{calls.push(['otp',a]);return {error:otpError};},
    verifyOtp:async a=>{calls.push(['verify',a]);return {error:verifyError};}}};
  const svc=createLeaderboardService({configured:true,publishingEnabled:true,captchaRequired:true,getClient:async()=>c6});
  await assert.rejects(svc.sendCode('nope'),{code:'email'});
  assert.deepEqual(await svc.sendCode('a@b.cat'),{type:'email_change'}); assert.deepEqual(calls.at(-1),['update',{email:'a@b.cat'}],'a guest profile here: the address goes on it');
  updateError=Object.assign(new Error('x'),{code:'email_exists',status:422});
  assert.deepEqual(await svc.sendCode('a@b.cat'),{type:'exists',guest:null}); assert.equal(calls.at(-1)[0],'update','the address owns a profile: nothing sent, the player chooses');
  await assert.rejects(svc.sendCode('a@b.cat',{signIn:true}),{code:'captcha'},'signing in needs a Turnstile token');
  calls.length=0; assert.deepEqual(await svc.sendCode('a@b.cat',{captchaToken:'t',signIn:true}),{type:'email'});
  assert.deepEqual(calls,[['otp',{email:'a@b.cat',options:{shouldCreateUser:false,captchaToken:'t'}}]],'no address change tried; never creates a profile');
  updateError=Object.assign(new Error('x'),{code:'over_email_send_rate_limit',status:429});
  await assert.rejects(svc.sendCode('a@b.cat'),{code:'rate_limit'});
  updateError=null; session=null; otpError=Object.assign(new Error('x'),{code:'otp_disabled',status:422});
  await assert.rejects(svc.sendCode('a@b.cat',{captchaToken:'t'}),{code:'noprofile'},'no session here and no profile for the address');
  await assert.rejects(svc.verifyCode('a@b.cat','12345','email'),{code:'code'}); await assert.rejects(svc.verifyCode('a@b.cat','123456','x'),{code:'code'});
  assert.deepEqual(await svc.verifyCode('a@b.cat',' 123 456 ','email'),{email:'a@b.cat'}); assert.deepEqual(calls.at(-1),['verify',{email:'a@b.cat',token:'123456',type:'email'}]);
  verifyError=Object.assign(new Error('x'),{code:'otp_expired',status:403});
  await assert.rejects(svc.verifyCode('a@b.cat','123456','email'),{code:'code'});
}
// Switching from a guest to the address's profile deletes the guest the player agreed to leave, with its own token: nobody
// could reach it again, and its name stays taken otherwise. Never another profile, and never once it has an address.
{ const invoked=[], events=[]; let session, verifyError=null, deleted=true, fresh;
  const c8={auth:{getSession:async()=>({data:{session}}),getUser:async t=>({data:{user:fresh(t)}}),
    updateUser:async()=>({error:Object.assign(new Error('x'),{code:'email_exists',status:422})}),
    verifyOtp:async()=>{if(verifyError)return {error:verifyError}; session={user:{id:'other'},access_token:'new'};return {data:{user:{id:'other'}},error:null};}},
    functions:{invoke:async(n,o)=>{invoked.push([n,o]);return {data:{deleted}};}}};
  const svc=createLeaderboardService({configured:true,publishingEnabled:true,captchaRequired:false,getClient:async()=>c8});
  svc.onAccount(e=>events.push(e));
  const guest=()=>{session={user:{id:'guest',is_anonymous:true},access_token:'old'}; fresh=t=>(t==='old'?{id:'guest',is_anonymous:true}:null);};
  guest(); assert.deepEqual(await svc.sendCode('a@b.cat'),{type:'exists',guest:'guest'},'the question names the guest it is about');
  verifyError=Object.assign(new Error('x'),{code:'otp_expired',status:403});
  await assert.rejects(svc.verifyCode('a@b.cat','123456','email',{leave:'guest'}),{code:'code'}); assert.equal(invoked.length,0,'a wrong code deletes nothing');
  verifyError=null; await svc.verifyCode('a@b.cat','123456','email',{leave:'guest'});
  assert.deepEqual(invoked,[['delete-player',{body:{},headers:{Authorization:'Bearer old'}}]],'the guest’s token, not the new session’s');
  assert.deepEqual(events,[{type:'gone',userId:'guest'},{type:'changed'}]);
  invoked.length=0;
  guest(); await svc.verifyCode('a@b.cat','123456','email'); assert.equal(invoked.length,0,'no question answered (recover): nothing deleted');
  guest(); session={user:{id:'guest-b',is_anonymous:true},access_token:'b'}; await svc.verifyCode('a@b.cat','123456','email',{leave:'guest'});
  assert.equal(invoked.length,0,'another tab switched this browser to another guest meanwhile: that one stays');
  guest(); fresh=()=>({id:'guest',is_anonymous:false,email:'x@y.cat'}); await svc.verifyCode('a@b.cat','123456','email',{leave:'guest'});
  assert.equal(invoked.length,0,'another tab confirmed that guest meanwhile: it stays (its address brings it back)');
  guest(); await svc.verifyCode('a@b.cat','123456','email_change',{leave:'guest'}); assert.equal(invoked.length,0,'an address added to this guest keeps it');
  events.length=0; deleted=false; guest(); await svc.verifyCode('a@b.cat','123456','email',{leave:'guest'});
  assert.deepEqual(events,[{type:'changed'}],'a failed deletion still switches; the guest keeps its statistics');
}
{ let out=0; const c7={auth:{signOut:async a=>{out=a;return {error:null};}}};
  const svc=createLeaderboardService({configured:true,publishingEnabled:false,captchaRequired:true,getClient:async()=>c7});
  assert.deepEqual(await svc.signOut(),{signedOut:true}); assert.deepEqual(out,{scope:'local'},'this browser only; also with publishing off');
}
// 202610180001: the account behind a still-valid token was purged (its 7 days ran out): the write is refused as no
// player, and this browser leaves that session so the next try signs in to a new profile; other refusals keep it
{ let session={access_token:'test-only'}, outs=0, refuse='leaderboard_auth_required';
  const c8={auth:{getSession:async()=>({data:{session}}),signOut:async()=>{outs++;session=null;return {error:null};}},
    rpc:async()=>({data:null,error:{message:refuse,code:'28000'},status:400})};
  const svc=createLeaderboardService({configured:true,publishingEnabled:true,captchaRequired:false,getClient:async()=>c8});
  const run={version:LEADERBOARD_VERSION,difficulty:0,counts:{perfect:EXPECTED_JUDGMENTS[0],good:0,miss:0},score:1000,maxCombo:EXPECTED_JUDGMENTS[0]};
  await assert.rejects(svc.publish(run,'Novell'),{code:'session'}); assert(outs===1 && session===null,'purged: the session goes');
  session={access_token:'test-only'}; await assert.rejects(svc.createProfile('Novell'),{code:'session'}); assert.equal(outs,2,'«Crea» too');
  session={access_token:'test-only'}; refuse='leaderboard_rate_limit';
  await assert.rejects(svc.publish(run,'Novell'),{code:'rate_limit'}); assert(outs===2 && session,'any other refusal keeps it');
}

// 202610200001..4 — guests, seasons, statistics, history: the RPCs the client calls and what it sends and reads back
{ const log = []; let answer = [], failWith = null, session = { user: { id: 'u-1' } };
  const c = { auth: { getSession: async () => ({ data: { session } }), signOut: async a => { log.push(['signOut', a]); session = null; return { error: null }; } },
    rpc: async (name, args) => { log.push([name, args]); return failWith ? { data: null, error: failWith, status: 400 } : { data: answer }; } };
  const svc = createLeaderboardService({ configured: true, publishingEnabled: true, captchaRequired: false, getClient: async () => c });
  const events = []; svc.onAccount(e => events.push(e));
  const last = () => log.at(-1);
  // names: plain text with no guest tag; the legacy tag key and a cached identity that carries one are dropped, the owner key is the public id
  { const kv = new Map(), store = { get: k => kv.get(k) ?? null, set: (k, v) => kv.set(k, v), remove: k => kv.delete(k) };
    rememberIdentity(store, ALIAS_KEY, { alias: 'Timbaler' }); assert.equal(kv.get(ALIAS_KEY), 'Timbaler');
    kv.set(LEGACY_TAG_KEY, '3821'); kv.set(`${ALIAS_KEY}:identity`, JSON.stringify({ hasSession: true, prof: { alias: 'Timbaler', tag: 3821, verified: false } }));
    dropLegacyIdentity(store); assert(!kv.has(LEGACY_TAG_KEY) && !kv.has(`${ALIAS_KEY}:identity`), 'the legacy tag and the identity that carries one go');
    kv.set(`${ALIAS_KEY}:identity`, JSON.stringify({ hasSession: true, prof: { alias: 'Timbaler', verified: true, released: false, publicId: '11111111-2222-4333-8444-555555555555', badgeId: null } }));
    dropLegacyIdentity(store); assert(kv.has(`${ALIAS_KEY}:identity`), 'a current identity stays');
    assert.equal(ownerKey(store), '11111111-2222-4333-8444-555555555555'); assert.deepEqual(savedName(store), { alias: 'Timbaler', verified: true, released: false, publicId: '11111111-2222-4333-8444-555555555555', badgeId: null });
    kv.delete(`${ALIAS_KEY}:identity`); assert.equal(ownerKey(store), '', 'no identity: no owner'); }
  // boards: a version or a figure, a season only when asked
  await svc.listAll({ figure: 'drac-valls' }); assert.deepEqual(last(), ['get_leaderboard_all_v2', { p_version: FIGURE_VERSIONS['drac-valls'], p_period: 'all', p_offset: 0, p_limit: 50 }]);
  await svc.listAll({ version: 'mulassa-v2-short', season: 0, offset: 50 }); assert.deepEqual(last()[1], { p_version: 'mulassa-v2-short', p_period: 'all', p_offset: 50, p_limit: 50, p_season: 0 });
  // the signed-in profile
  answer = [{ alias: 'Timbaler', verified: false, published: true, released: false, public_id: 'p-1' }];
  assert.deepEqual(await svc.profile(), { alias: 'Timbaler', verified: false, published: true, released: false, publicId: 'p-1', badgeId: null, canBadge: false });
  answer = [{ alias: 'Timbaler', verified: false, published: true, released: true, public_id: 'p-1' }]; assert.equal((await svc.profile()).released, true, 'a released profile says so');
  answer = []; assert.equal(await svc.profile(), null, 'no row: no profile');
  // the 1.2.0 betas' «Tria el teu nom» is gone: a rename is update_alias (createProfile), a taken name its usual error
  assert.equal(svc.chooseVerifiedAlias, undefined);
  // seasons: camelCase, ms, the podium with the public id and the released flag
  answer = [{ season_id: 1, name: 'Tardor 2026', starts_at: '2026-11-05T00:00:00Z', ends_at: '2027-01-01T00:00:00Z', version: 'mulassa-v3', previous_dance: false, players: 48, my_position: 12, my_score: 142310, my_difficulty: 1,
    podium: [{ position: 1, alias: 'Timbaler', public_id: 'p-1', released: true, score: 182400, difficulty: 2, verified: false }, { position: 2, alias: 'Portadora', public_id: 'p-2', released: false, score: 171050, difficulty: 1, verified: true }] },
    { season_id: 0, name: 'Estrena 2026', starts_at: '2026-10-14T22:00:00Z', ends_at: null, version: 'mulassa-v2-short', previous_dance: true, players: 60, my_position: null, podium: [] }];
  { const r = await svc.seasons('mulassa-valls'); assert.deepEqual(last(), ['get_seasons', { p_figure: 'mulassa-valls' }]);
    assert.deepEqual(r[0], { seasonId: 1, name: 'Tardor 2026', startsAt: Date.parse('2026-11-05T00:00:00Z'), endsAt: Date.parse('2027-01-01T00:00:00Z'), version: 'mulassa-v3', previousDance: false, players: 48, myPosition: 12, myScore: 142310, myDifficulty: 1,
      podium: [{ position: 1, alias: 'Timbaler', publicId: 'p-1', released: true, score: 182400, difficulty: 2, verified: false }, { position: 2, alias: 'Portadora', publicId: 'p-2', released: false, score: 171050, difficulty: 1, verified: true }] });
    assert(r[1].endsAt === null && r[1].previousDance && r[1].myPosition === null && r[1].myScore === null && r[1].myDifficulty === null); }
  // the public card opens by the opaque public_id, never by name
  const PID = '0f9c6a52-8d1e-4b7a-9c3d-2a5e7b1f4c60';
  answer = [{ alias: 'Timbaler', verified: false, released: true, totals: { 'mulassa-valls/mulassa-v3/1': { runs: 3 } }, podiums: [{ season_id: 1, version: 'mulassa-v3', position: 2 }] }];
  assert.deepEqual(await svc.playerCard(PID), { alias: 'Timbaler', verified: false, released: true, badgeId: null, totals: { 'mulassa-valls/mulassa-v3/1': { runs: 3 } }, podiums: [{ seasonId: 1, version: 'mulassa-v3', position: 2 }] });
  assert.deepEqual(last(), ['get_player_card_v2', { p_public_id: PID }]);
  for (const bad of ['Timbaler', '', null, 'Timbaler#3821', '0f9c6a52-8d1e-4b7a-9c3d']) await assert.rejects(svc.playerCard(bad), { code: 'invalid' }, 'a name is no key');
  answer = []; assert.equal(await svc.playerCard(PID), null);
  // statistics
  answer = null; assert.deepEqual(await svc.syncStats({ owner: 'u-1', device: 'd-1', buckets: { practice: { runs: 1, seconds: 30 } }, days: ['2026-11-06'] }), { synced: true });
  assert.deepEqual(last(), ['merge_stats', { p_device: 'd-1', p_buckets: { practice: { runs: 1, seconds: 30 } }, p_days: ['2026-11-06'], p_owner: 'u-1' }]);
  answer = [{ buckets: { practice: { runs: 1, seconds: 30 } }, days: ['2026-11-06'], days_played: 1, current_streak: 1, longest_streak: 4 }];
  assert.deepEqual(await svc.myStats(), { buckets: { practice: { runs: 1, seconds: 30 } }, days: ['2026-11-06'], daysPlayed: 1, currentStreak: 1, longestStreak: 4 });
  for (const [message, code] of [['leaderboard_rate_limit', 'rate_limit'], ['leaderboard_device_limit', 'device'], ['leaderboard_invalid_stats', 'stats'], ['leaderboard_invalid_bucket', 'stats'],
    ['leaderboard_stats_decreased', 'stats'], ['leaderboard_stats_time_limit', 'stats_time'], ['leaderboard_invalid_day', 'stats'], ['leaderboard_auth_profile_missing', 'gone'],
    ['leaderboard_season_closed', 'season'], ['leaderboard_invalid_season', 'board'], ['leaderboard_invalid_version', 'board'], ['leaderboard_invalid_period', 'board']]) {
    failWith = { message, code: 'P0001' };
    await assert.rejects(svc.syncStats({ owner: 'u-1', device: 'd', buckets: {}, days: [] }), e => e.code === code && !/\bP0001\b/.test(e.message), message);
  }
  failWith = { message: 'leaderboard_auth_profile_missing', code: '28000' }; assert.equal(await svc.myStats(), null, 'no profile yet: no statistics, not an error');
  // a vanished account: sign out here and tell the stats layer, once; a missing profile only tells it
  events.length = 0; session = { user: { id: 'u-gone' } }; failWith = { message: 'leaderboard_auth_required', code: '28000' };
  await assert.rejects(svc.syncStats({ owner: 'u-gone', device: 'd', buckets: {}, days: [] }), { code: 'session' });
  assert.deepEqual(events, [{ type: 'gone', userId: 'u-gone' }]); assert.equal(session, null);
  events.length = 0; session = { user: { id: 'u-2' } }; failWith = { message: 'leaderboard_auth_profile_missing', code: '28000' };
  await assert.rejects(svc.syncStats({ owner: 'u-2', device: 'd', buckets: {}, days: [] }), { code: 'gone' }); assert.deepEqual(events, [{ type: 'gone', userId: 'u-2' }]); assert(session, 'the session stays');
  failWith = null; session = null;
  await assert.rejects(svc.syncStats({ owner: 'u-3', device: 'd', buckets: {}, days: [] }), { code: 'session' }, 'statistics never create a player');
  // the server saw another session than the owner the client built the counters for (the SDK re-read it): not a failure of the numbers
  session = { user: { id: 'u-3' } }; failWith = { message: 'leaderboard_owner_mismatch', code: '28000' }; events.length = 0;
  await assert.rejects(svc.syncStats({ owner: 'u-3', device: 'd', buckets: {}, days: [] }), { code: 'session' }); assert.deepEqual(events, [], 'not a vanished account'); failWith = null; session = null;
  await assert.rejects(svc.syncStats({ device: 'd', buckets: {}, days: [] }), { code: 'session' }, 'no owner, no upload');
  assert.equal(await svc.ownerId(), null); assert.equal(await svc.myStats(), null); assert.equal(await svc.profile(), null);
  session = { user: { id: 'u-3' } }; assert.equal(await svc.ownerId(), 'u-3');
  await assert.rejects(createLeaderboardService({ configured: true, publishingEnabled: false, captchaRequired: false, getClient: async () => c }).syncStats({ device: 'd', buckets: {}, days: [] }), { code: 'disabled' });
}
// publishing sends exactly the eight parameters of the production RPC: no p_notice, the raw alias; and tells the stats layer
{ const log = [], events = [], invoked = []; let session = { access_token: 'jwt-u9', user: { id: 'u-9' } };
  const c = { auth: { getSession: async () => ({ data: { session } }), signOut: async () => { session = null; return { error: null }; }, verifyOtp: async () => ({ error: null }) },
    rpc: async (name, args) => { log.push([name, args]); return { data: name === 'submit_result' ? [{ improved: true, quality: 90, score: 54321 }] : 'Novell' }; },
    functions: { invoke: async (...a) => { invoked.push(a); return { data: { deleted: true } }; } } };
  const svc = createLeaderboardService({ configured: true, publishingEnabled: true, captchaRequired: false, getClient: async () => c });
  svc.onAccount(e => events.push(e));
  await svc.publish(clean, 'Ànec');
  assert.deepEqual(Object.keys(log.at(-1)[1]).sort(), ['p_alias', 'p_difficulty', 'p_good', 'p_max_combo', 'p_miss', 'p_perfect', 'p_score', 'p_version']);
  assert.equal(log.at(-1)[1].p_alias, 'Ànec'); assert.equal(log.at(-1)[1].p_version, clean.version);
  await svc.createProfile('Novell'); await svc.verifyCode('a@b.cat', '123456', 'email');
  assert.deepEqual(events, [{ type: 'changed' }, { type: 'changed' }, { type: 'changed' }]);
  events.length = 0; await svc.deleteProfile(); assert.deepEqual(events, [{ type: 'gone', userId: 'u-9' }, { type: 'changed' }], 'a deleted profile takes its statistics');
  assert.deepEqual(invoked, [['delete-player', { body: {}, headers: { Authorization: 'Bearer jwt-u9' } }]], 'the account read, never whatever the SDK holds later');
  // another tab switched profiles while the deletion was on its way: the server deleted u-9; the other profile stays signed in
  session = { access_token: 'jwt-u9', user: { id: 'u-9' } }; c.functions.invoke = async () => { session = { access_token: 'jwt-b', user: { id: 'b' } }; return { data: { deleted: true } }; };
  await svc.deleteProfile(); assert.equal(session?.user.id, 'b', 'only the deleted account is left');
  session = { user: { id: 'u-9' } }; invoked.length = 0; c.functions.invoke = async (...a) => { invoked.push(a); return { data: { deleted: true } }; };
  await assert.rejects(svc.deleteProfile(), { code: 'session' }); assert.deepEqual(invoked, [], 'no token, no deletion');
  const failing = createLeaderboardService({ configured: true, publishingEnabled: true, captchaRequired: false, getClient: async () => ({ ...c, rpc: async () => ({ data: null, error: { message: 'leaderboard_rate_limit' } }) }) });
  let heard = 0; failing.onAccount(() => heard++); session = { user: {} };
  await assert.rejects(failing.createProfile('Novell'), { code: 'rate_limit' }); assert.equal(heard, 0, 'a failed write changes nothing');
  assert.equal(await createLeaderboardService({ configured: true, publishingEnabled: true, captchaRequired: false, getClient: async () => c }).onAccount(() => { throw new Error('x'); }) instanceof Function, true, 'unsubscribe');
}
console.log('leaderboard chart, result, privacy and client contracts ok');
