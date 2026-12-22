// Offline only. No DOM/network dependency. Execute live project source against mocks.
const fs = require('node:fs'), vm = require('node:vm'), assert = require('node:assert/strict');
const src = file => fs.readFileSync(__dirname+'/../'+file+'.js', 'utf8');
const measured = src('measurement'), ads = src('ads-tracking'), forms = src('script').replace(/\r/g,'');
const origin = 'https://creedconstructionco.com', us = {version:1,source:'netlify-edge',eligible:true,region:'US'};
const pause = () => new Promise(resolve => setImmediate(resolve));
let n=0;
async function visit(query='', options={}) {
  n++;
  const handlers={}, loads=[], requests=[], location=new URL((options.path || '/contact')+query,origin);
  const tel = {href:'tel:9015684128', 'aria-label':'Call 901-568-4128'};
  const number = {nodeValue:'Call 901-568-4128'};
  const phone = {getAttribute:k=>tel[k],setAttribute:(k,v)=>tel[k]=v};
  const store = options.store || new Map(options.off?[['delta_measurement','off']]:[]);
  const localStorage={getItem:k=>{if(options.storageFail) throw Error();return store.get(k)},setItem:(k,v)=>store.set(k,v),removeItem:k=>store.delete(k)};
  const attributionForm={addEventListener:(type,fn)=>{handlers[type]=fn}};
  const attach = fields => {
    const formData = new URLSearchParams(fields);
    handlers.formdata?.({formData});
    return formData;
  };
  const window = {setTimeout,clearTimeout,addEventListener:(type,cb)=>handlers[type]=cb,dispatchEvent:e=>handlers[e.type]?.(e)};
  const history = {replaceState:(a,b,href)=>{if(options.noHistory) throw Error();location.href=href}};
  const policy = options.policy || us;
  const fetch=async (url,opts)=>{
    requests.push(url);
    assert.equal(url,'/measurement-policy');assert.equal(opts.cache,'no-store');
    if(options.failure) throw Error('offline');
    if(options.race) localStorage.setItem('delta_measurement','off');
    return {ok:true,json:async()=>policy};
  };
  const document = {
    cookie:options.cookie || '',readyState:'complete',referrer:options.ref || '',addEventListener(){},
    createElement:tag=>({tag,setAttribute(){},querySelector:()=>({addEventListener(){}})}),
    getElementById:id=>id==='quote-form'?{}:null,
    querySelector:q=>q.includes('canonical')?(options.noCanonical?null:{href:origin+(options.canonical||'/contact.html')}):options.draft,
    querySelectorAll:q=>q.includes('tel:')?[phone]:q==='form[data-delta-form]'?[attributionForm]:[],
    createTreeWalker(){let done=false;return{currentNode:number,nextNode(){if(done)return null;done=true;return number}}},
    body:{append:node=>assert.match(node.innerHTML,/href="\/privacy\.html"/)},
    head:{append:node=>{
      if(node.tag!=='script') return;
      loads.push([node.src,location.href]);assert.equal(node.referrerPolicy,'no-referrer');
      if(node.src==='/ads-tracking.js') {
        if(options.helper==='error') return node.onerror(new Error('phone helper unavailable'));
        if(options.helper==='late') {
          handlers.finishPhoneLoad=()=>{vm.runInContext(ads,ctx);node.onload()};
          return;
        }
        vm.runInContext(ads,ctx);
      }
      else assert.match(node.src,/^https:\/\/www\.googletagmanager\.com\/gtag\/js\?id=G-/);
      node.onload();
    }}
  };
  const ctx=vm.createContext({window,document,location,history,navigator:{globalPrivacyControl:!!options.gpc},
    fetch,localStorage,sessionStorage:localStorage,Event,NodeFilter:{SHOW_TEXT:4},URL,URLSearchParams,AbortController,setTimeout,clearTimeout});
  vm.runInContext(measured,ctx);await pause();
  const commands=()=>Array.from(window.dataLayer||[],a=>[...a]);
  const ga=commands().find(([k,d])=>k==='config'&&d.startsWith('G-'))?.[2];
  if(ga) {
    assert.equal(loads.length,2);assert.equal(ga.allow_google_signals,false);assert.equal(ga.allow_enhanced_conversions,false);
    assert.equal(commands()[0][2].ad_personalization,'denied');
    assert.equal(commands().find(([k,d])=>k==='set'&&d.page_location)[1].page_referrer,'');
    assert.equal(loads[0][1],location.href);assert.equal(loads[1][1],location.href);
    assert.equal(commands().filter(([k,d])=>k==='config'&&d.startsWith('G-')).length,1);
    assert.doesNotMatch(JSON.stringify(commands())+location.href,/sensitive|@|%40|9012221111|facebook\.com\.evil|utm_term|fbclid/i);
  }
  return {commands,ga,window,ctx,loads,requests,tel,number,location,store,attach,finishPhoneLoad:handlers.finishPhoneLoad};
}
async function formTest(outcome, formName, {slug, campaign, gpc=false}={}) {
  const base = slug || (formName === 'quote' ? 'index' : 'contact');
  const page = fs.readFileSync(__dirname + '/../' + base + '.html', 'utf8');
  const markup = page.match(/<form\b[^>]*data-delta-form[^>]*>[\s\S]*?<\/form>/)[0];
  assert(markup.includes('name="form-name" value="' + formName + '"'));
  assert(markup.includes('name="email"'));
  // The subject comes from the single all-forms Netlify notification.
  assert(!markup.includes('name="subject"'));
  const path = slug ? '/' + slug : formName==='quote' ? '/' : '/contact';
  const canonical = slug || formName==='quote' ? path : '/contact.html';
  const tags = slug ? '?gclid=A0b_3qTa-5Z9&utm_source=google&utm_medium=cpc&utm_campaign='+campaign : '';
  const query = slug ? tags+'&email=sensitive%40example.test&phone=9012221111&utm_term=sensitive#quote-form' : '';
  const {ctx,window,commands,ga,loads,location,store,attach}=await visit(query,{path,canonical,gpc});
  if(gpc){
    assert.equal(ga,undefined);assert.equal(loads.length,0);assert.equal(window.deltaMeasurement.enabled(),false);
  } else {
    assert.equal(ga.page_location,origin+canonical+tags);
    if(slug) assert.equal(location.hash,'#quote-form');
  }
  const i=forms.indexOf('  document.querySelectorAll("form[data-delta-form]")');
  assert(i>0);const end=forms.indexOf('\n  });',i)+7;
  let submit,posts=0;
  const button={textContent:'Send',querySelector:()=>null,classList:{add(){},remove(){}}};
  const form={dataset:{},setAttribute(){},removeAttribute(){},querySelector:q=>q==='.form-status'?{}:button,querySelectorAll:()=>[],
    addEventListener:(k,fn)=>{if(k==='submit')submit=fn}, reportValidity:()=>true, reset(){},getAttribute:()=> formName};
  ctx.document.querySelectorAll=()=>[form];ctx.trackEvent=window.deltaMeasurement.track;
  const fields = [['form-name',formName],['email','sensitive@example.test']];
  {
    assert(markup.includes('<form name="'+formName+'"'));
    assert.match(markup,/netlify-honeypot="bot-field"/);
    fields.push(['bot-field',''],['first_name',''],['last_name',''],['phone','9012221111'],
                ['message','Sensitive renovation & location'],['referral_source',''],
                ['landing_page',''],['submission_page',canonical],['lead_source','']);
    const names=Array.from(markup.matchAll(/<(?:input|textarea|select)\b[^>]*\bname="([^"]+)"/g),m=>m[1]);
    assert.deepEqual(names.sort(),fields.map(([name])=>name).sort(),base);
  }
  ctx.FormData=class {constructor(){return attach(fields)}};
  let posted;
  ctx.fetch=async(url,opts)=>{posts++;posted=[url,opts.method,opts.body];if(outcome==='lost') throw Error();return {ok:outcome===200}};
  vm.runInContext(forms.slice(i,end),ctx);
  await submit({preventDefault(){}});if(outcome!==500) await submit({preventDefault(){}});
  const expected = new URLSearchParams(fields);
  if(!gpc) expected.set('landing_page',canonical);
  if(slug&&!gpc) expected.set('lead_source','Google Ads');
  assert.deepEqual(posted,['/','POST',expected.toString()]);
  const events=commands().filter(c=>c[0]==='event');
  assert.equal(posts,1);assert.deepEqual(events.map(c=>c[1]),outcome===200&&!gpc?['generate_lead','conversion']:[]);
  if(events.length){
    assert.equal(events[0][2].form_id,formName);
    assert.equal(events[0][2].method,'netlify_form');
  }
  assert.doesNotMatch(JSON.stringify([commands(),loads,[...store]]),/sensitive|9012221111|example\.test/i);
  if(gpc) assert.equal(commands().length,0);
}
(async()=>{
  for(const o of [{gpc:true},{off:true},{cookie:'delta_measurement=off'},{storageFail:true},{draft:true},
    {policy:{...us,region:'other'}},{policy:{...us,region:'unknown'}},{policy:{...us,source:'request'}},
    {policy:{...us,eligible:false}},{failure:true},{race:true},{noHistory:true},{noCanonical:true},{path:'/sensitive'}]){
    const v=await visit('?q=sensitive',o);assert.equal(v.ga,undefined);assert.equal(v.loads.length,0);assert.equal(v.window.deltaMeasurement.enabled(),false);
  }
  for(const [source,medium,campaign] of [['google','cpc','search'],['google','organic','gbp'],['instagram','social','portfolio'],['facebook','paid_social','before_and_after'],
    ...['instagram','facebook'].flatMap(s=>['millington_doorway','kitchen_walkthrough','bathroom_walkthrough'].map(c=>[s,'social',c]))]){
    const q='?utm_source='+source+'&utm_medium='+medium+'&utm_campaign='+campaign;
    const v=await visit(q+'&email=sensitive%40example.test&utm_term=sensitive#quote-form',{ref:'https://www.google.com/search?q=sensitive'});
    assert.equal(v.ga.page_location,origin+'/contact.html'+q);assert.equal(v.ga.page_referrer,'https://www.google.com/');assert.equal(v.location.hash,'#quote-form');
  }
  for (const helper of ['error','late','opt-out-while-loading']){
    const url='?utm_source=google&utm_medium=organic&utm_campaign=gbp';
    const v=await visit(url,{helper:helper==='error'?'error':'late'});
    assert.equal(v.ga.page_location,origin+'/contact.html'+url);
    assert.equal(v.attach().get('lead_source'),'Google Business Profile');
    assert.equal(v.loads.filter(([src])=>src.includes('googletagmanager.com')).length,1);
    const cb=v.commands().find(c=>c[2]?.phone_conversion_callback)[2].phone_conversion_callback;
    cb('555-555-0123','5555550123');
    assert.equal(v.tel.href,'tel:9015684128');
    if (helper==='opt-out-while-loading') v.window.deltaMeasurement.optOut();
    v.finishPhoneLoad?.();
    await pause();
    assert.equal(v.tel.href,helper==='late'?'tel:5555550123':'tel:9015684128');
    if (helper==='opt-out-while-loading') assert.equal(v.attach().size,0);
  }
  for(const ref of ['https://www.facebook.com.evil.test/', 'https://sensitive@google.com/',origin+'/contact','https://google.com:999/','malformed']){
    const v=await visit('?utm_source=google&utm_medium=organic&utm_campaign=sensitive&utm_term=sensitive&gclid=9012221111&fbclid=sensitive#sensitive',{ref});
    assert.equal(v.ga.page_referrer,'');assert.equal(v.ga.page_location,origin+'/contact.html?utm_source=google&utm_medium=organic');assert.equal(v.location.hash,'');
  }
  for(const key of ['gclid','wbraid','dclid','gbraid']){
    const q='?'+key+'=A0b_3qTa-5Z9&gclsrc=aw.ds';
    const v=await visit(q+'&q=sensitive#comparison-04',{ref:'https://l.facebook.com/l.php?u=sensitive'});
    assert.equal(v.ga.page_location,origin+'/contact.html'+q);assert.equal(v.ga.page_referrer,'https://l.facebook.com/');assert.equal(v.location.hash,'#comparison-04');
  }
  const v=await visit('?gclid=A0b_3qTa-5Z9&gclid=repeat459&gbraid=sensitive%40example.test&gclsrc=sensitive&utm_source=instagram&utm_source=facebook&utm_medium=social');
  assert.equal(v.ga.page_location,origin+'/contact.html');
  const cb=v.commands().find(c=>c[2]?.phone_conversion_callback)[2].phone_conversion_callback;
  cb('555-555-0123','5555550123');assert.equal(v.tel.href,'tel:5555550123');assert.equal(v.number.nodeValue,'Call 555-555-0123');
  v.window.deltaMeasurement.track('contact_intent',{method:'phone',extra:'sensitive'});assert.doesNotMatch(JSON.stringify(v.commands()),/sensitive/);
  v.window.deltaMeasurement.optOut();cb('555-555-0123','5555550123');assert.equal(v.tel.href,'tel:9015684128');assert.equal(v.number.nodeValue,'Call 901-568-4128');
  const before=v.commands().length;v.window.deltaMeasurement.conversion('contact');assert.equal(v.commands().length,before);assert.equal(v.store.get('delta_measurement'),'off');
  for (const formName of ['quote','contact']) for (const outcome of [200,500,'lost']) await formTest(outcome,formName);
  const area='/memphis-service-areas';
  const start = await visit('?gclid=AdClick4598&utm_term=sensitive',{path:area,canonical:area});
  const cross = await visit('',{ref:origin+area,store:start.store});
  assert.equal(cross.attach().get('landing_page'),area);
  assert.equal(cross.attach().get('lead_source'),'Google Ads');
  assert.doesNotMatch(JSON.stringify([...cross.store]) + cross.attach().toString(), /AdClick4598|utm_term|sensitive/);
  const fresh = await visit('',{ref:'https://www.bing.com/?q=sensitive',store:start.store});
  assert.equal(fresh.attach().get('lead_source'),'www.bing.com referral');
  assert.equal(fresh.attach().get('landing_page'),'/contact.html');
  fresh.window.deltaMeasurement.optOut();
  assert.equal(fresh.attach().size,0);
  assert.equal(fresh.store.has('creed_entry'),false);
  for (const value of ['broken',JSON.stringify({path:'/contact.html',source:'injected',time:Date.now()}),
          JSON.stringify({path:area,source:'Google Ads',time:1}),JSON.stringify({path:'/other',source:'',time:Date.now()})]) {
    const retry=await visit('',{ref:origin+'/',store:new Map([['creed_entry',value]])});
    assert.equal(retry.attach().get('lead_source'),'');
    assert.equal(retry.attach().get('landing_page'),'/contact.html');
  }
  const profile=await visit('?utm_source=google&utm_medium=organic&utm_campaign=gbp');
  assert.equal(profile.attach().get('lead_source'),'Google Business Profile');
  const blocked=await visit('',{store:profile.store,gpc:true});
  assert.equal(blocked.attach().size,0);assert.equal(blocked.store.has('creed_entry'),false);
  for(const [slug,campaign] of [['memphis-remodeling','home_remodeling'],['kitchen-remodeling-memphis','kitchen_remodel'],['bathroom-remodeling-memphis','bathroom_remodel']]){
    for(const outcome of [200,500,'lost']) await formTest(outcome,'contact',{slug,campaign});
    await formTest(200,'contact',{slug,campaign,gpc:true});
  }
  console.log('PASS: '+n+' simulated visits, mock tag commands, referrers, gates, opt-out, call forwarding and forms including three landing pages. No external network.');
})().catch(err=>{console.error(err);process.exitCode=1});
