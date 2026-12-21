from pathlib import Path
from urllib.parse import urlsplit, unquote
import json,re,tomllib
from html.parser import HTMLParser
from xml.etree import ElementTree
ROOT=Path(__file__).resolve().parent.parent
SITE=ROOT/'dist'
errors=[]
# Exact historical quotation blocks and registered legal name are not rebrand copy.
LEGACY_TEXT = [
    "<p>901 Delta Consulting, LLC, doing business as Creed Construction</p>",
    "\"legalName\": \"901 Delta Consulting, LLC\"",
    "<p class=\"testimonial-quote\">\"I've worked with Delta Construction on my last 4–5 renovations and they all have very quality work and transparent pricing. Highly recommend!\"</p>",
    "<p class=\"testimonial-quote\">\"I am an out of state investor who needs good communication, honesty and trust. I have found this in Lawson and his company Delta Construction. They are very responsive and quick — it is nice to know I have them on my side.\"</p>",
    "<p class=\"testimonial-quote\">\"As an out of state investor, it can be difficult to find a good contractor that follows through AND has good communication. I've been very happy with Delta Construction — Lawson has met my needs and has been GREAT to work with!\"</p>",
    "<blockquote class=\"cs-quote\">\n          <p>&ldquo;My only go-to. Extremely quick, responsive, professional. Very strongly recommend Delta.&rdquo;</p>\n          <cite>Alex Kernus &mdash; 5-star Google review</cite>\n        </blockquote>"
]

POLICIES = {
    'privacy-policy.html': 'Privacy Policy',
    'terms-and-conditions.html': 'Terms &amp; Conditions',
}
LANDINGS = {
    'memphis-remodeling.html',
    'kitchen-remodeling-memphis.html',
    'bathroom-remodeling-memphis.html',
}
FORM_PAGES = {
    'index.html': ('quote', '/'),
    'contact.html': ('contact', '/contact.html'),
    **{page: ('contact', '/' + Path(page).stem) for page in LANDINGS},
}

class Page(HTMLParser):
    def __init__(self):
        super().__init__()
        self.refs=[];self.forms=[];self.ids=[];self.canonicals=[];self.social=[]
        self.in_form=False;self.controls=[];self.status=False;self.scripts=[];self.labels=set()
        self.in_services=False;self.services=[];self.current_services=[]
    def handle_starttag(self,tag,attrs):
        d=dict(attrs)
        if tag=='details' and d.get('class')=='nav-services':self.in_services=True
        if self.in_services and tag=='a':
            self.services.append(d.get('href'))
            if d.get('aria-current')=='page':self.current_services.append(d.get('href'))
        if tag=='link' and d.get('rel')=='canonical':self.canonicals.append(d.get('href'))
        if tag=='meta' and d.get('property')=='og:url':self.social.append(d.get('content'))
        if 'id' in d:self.ids.append(d['id'])
        for key in ('href','src','data-src'):
            if d.get(key):self.refs.append(d[key])
        if tag=='script' and d.get('src'):self.scripts.append(urlsplit(d['src']).path.lstrip('/'))
        if tag=='form':
            self.forms.append(d)
            self.in_form=True
        if self.in_form:
            if tag in ('input','textarea','select','button'):self.controls.append((tag,d))
            if tag=='label' and 'for' in d:self.labels.add(d['for'])
            if 'form-status' in d.get('class','').split() and d.get('role')=='status':self.status=True
    def handle_endtag(self,tag):
        if tag=='form':self.in_form=False
        if tag=='details':self.in_services=False

def check_form(page,doc):
    def require(valid,reason):
        if not valid:errors.append(f'{page}: {reason}')
    route,path=FORM_PAGES[page]
    require('quote-form' in doc.ids, 'missing #quote-form target')
    if page=='index.html':require('quote' in doc.ids,'missing original #quote target')
    for src in ('script.js','measurement.js'):
        require(doc.scripts.count(src)==1, f'expected one {src} script')
    if len(doc.forms)!=1:
        errors.append(f'{page}: expected one estimate form')
        return
    form=doc.forms[0]
    require(form.get('action')=='/' and form.get('name')==route and form.get('netlify-honeypot')=='bot-field',
            f'estimate form must use the existing {route} route and honeypot')
    fields=[(tag,d) for tag,d in doc.controls if tag!='button']
    defaults={'form-name':route, 'landing_page':'', 'submission_page':path, 'lead_source':''}
    names=[*defaults,'bot-field','first_name','last_name','email','phone','message','referral_source']
    require(sorted(d.get('name','') for _,d in fields)==sorted(names), 'unexpected contact fields')
    require({d.get('name') for _,d in fields if 'required' in d}=={'email','message'},
            'only email and project details should be required')
    for name,value in defaults.items():
        require(any(t=='input' and d.get('name')==name and d.get('type')=='hidden'
                    and d.get('value')==value and 'disabled' not in d for t,d in fields),
                f'incorrect hidden {name} value')
    for _,field in fields:
        if field.get('name')!='bot-field' and field.get('type')!='hidden':
            require(field.get('id') in doc.labels, f"missing label for {field.get('name')}")
    for name,tag,kind in [('email','input','email'),('phone','input','tel'),('message','textarea',None)]:
        require(any(t==tag and d.get('name')==name and d.get('type')==kind and 'disabled' not in d
                    for t,d in fields), f'missing usable {name} field')
    require(doc.status and any(t=='button' and d.get('type')=='submit' for t,d in doc.controls),
            'missing submission control or status region')

expected_urls=set()
for p in SITE.glob('*.html'):
    s=p.read_text(encoding='utf-8');doc=Page();doc.feed(s)
    if len(doc.services)!=len(LANDINGS) or set(doc.services)!={'/'+Path(x).stem for x in LANDINGS}:
        errors.append(f'{p.name}: missing or duplicate Services menu links')
    if doc.current_services!=(['/'+p.stem] if p.name in LANDINGS else []):
        errors.append(f'{p.name}: incorrect active Services link')
    if p.name not in ('404.html', 'draft-bathroom-renovation-cost.html'):
        slug=p.stem if p.name in POLICIES or p.name in LANDINGS or p.stem in ('warfield-house-renovation','memphis-service-areas') else p.name
        url='https://creedconstructionco.com/' + ('' if p.stem=='index' else slug)
        expected_urls.add(url)
        if doc.canonicals!=[url] or (doc.social and doc.social!=[url]):
            errors.append(f'{p.name}: expected canonical and social URL {url}')
    footer=s.partition('<footer class="site-footer">')[2].partition('</footer>')[0]
    for path,title in POLICIES.items():
        if f'<a href="/{Path(path).stem}">{title}</a>' not in footer:
            errors.append(f'{p.name}: missing footer link to {path}')
        if p.name==path and (f'<title>{title}</title>' not in s or f'<h1>{title}</h1>' not in s):
            errors.append(f'{p.name}: incorrect policy title')
    if len(doc.ids)!=len(set(doc.ids)):errors.append(f'{p.name}: duplicate IDs')
    for ref in doc.refs:
        u=urlsplit(ref)
        if u.scheme or u.netloc or not u.path:continue
        target=SITE/unquote(u.path.lstrip('/'))
        if not target.suffix and not target.exists():target=target.with_suffix('.html')
        if not target.exists():errors.append(f'{p.name}: missing {ref}')
    for data in re.findall(r'<script type="application/ld\+json">(.*?)</script>',s,re.S):json.loads(data)
    # Internal measurement/form identifiers keep the delta name on purpose:
    # renaming the opt-out cookie/storage would reset visitors' opt-outs.
    scrub=re.sub(r'data-delta-form|delta-measurement|delta_measurement|deltaMeasurement|deltaAds','',s)
    for historical in LEGACY_TEXT:scrub=scrub.replace(historical,'')
    # Customer review quotes keep the reviewer's wording, including the old name.
    scrub=re.sub(r'<p class="testimonial-quote">.*?</p>|<blockquote class="cs-quote">.*?</blockquote>','',scrub,flags=re.S)
    if 'TODO_LEGAL_NAME' in s:errors.append(f'{p.name}: unresolved legal name')
    if re.search(r'\bdelta\b|901deltaconstruction|901deltacompanies',scrub,re.I):errors.append(f'{p.name}: retired brand remains')
    for form in doc.forms:
        assert form.get('data-netlify')=='true' and form.get('method')=='POST'
        assert 'data-delta-form' in form
    if p.name in FORM_PAGES:check_form(p.name,doc)
    if p.name=='draft-bathroom-renovation-cost.html':assert 'noindex' in s
for page in sorted(FORM_PAGES):
    if not (SITE/page).is_file():errors.append(f'Missing form page {page}')
locations=[n.text for n in ElementTree.parse(SITE/'sitemap.xml').iterfind('.//{*}loc')]
if len(locations)!=17 or len(expected_urls)!=17 or set(locations)!=expected_urls:
    errors.append('Sitemap must list each public canonical URL exactly once')
for css in SITE.glob('*.css'):
    for ref in re.findall(r'url\([\"\']?([^\)\"\']+)',css.read_text(encoding='utf-8')):
        if not urlsplit(ref).scheme and not (SITE/ref).exists():errors.append(f'{css.name}: missing {ref}')
config=tomllib.loads((ROOT/'netlify.toml').read_text(encoding='utf-8'));assert config['build']['publish']=='dist'
assert config['build']['processing']['html']['pretty_urls'] is False
assert not (SITE/'assets/about/delta-means-change.png').exists()
assert not (SITE/'assets/logo/creed').exists()
assert len(list(SITE.glob('*.html')))==19
gallery=json.loads((SITE/'assets/lsa-approved/pairs.json').read_text(encoding='utf-8'))
stories={project['id']:project['publishedStory'] for project in gallery['projects']}
for pair in gallery['pairs']:
    story=pair.get('story')
    if story and (stories.get(pair['projectId'])!=story or not (SITE/story).is_file()):
        errors.append(f"{pair['id']}: invalid gallery story {story}")
warfield=[p for p in gallery['pairs'] if p.get('story')=='warfield-house-renovation.html']
assert len(warfield)==10
tour=(SITE/'warfield-house-renovation.html').read_text(encoding='utf-8')
for pair in warfield:
    assert all(pair[side] in tour for side in ('before','after')), pair['id']
if errors:raise SystemExit('\n'.join(errors))
print('PASS: 19 pages, 17 sitemap URLs, 5 estimate forms and attribution defaults, gallery stories, Warfield photo pairs, policy titles and links, local references, JSON-LD, retired-brand sweep, draft noindex, build exclusions and config')
