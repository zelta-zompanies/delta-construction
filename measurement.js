/* Basic US-only measurement. Failure, unknown geography and opt-out are closed. */
(() => {
  if (window.deltaMeasurement) return;
  const ga = "G-SHRRZRKLZN";
  const key = "delta_measurement";
  const convertedForms = new Set();
  const restrictions = Object.freeze({
    allow_google_signals: false,
    allow_ad_personalization_signals: false,
    allow_enhanced_conversions: false,
    restricted_data_processing: true,
    // Never supply customer fields here. Account-level user-provided-data
    // capabilities and enhanced conversions must also remain disabled.
    user_data: {},
  });
  const hasGpc = () => navigator.globalPrivacyControl === true;
  let storageFailed = false;
  const savedOff = () => {
    try { return localStorage.getItem(key) === "off" || /(?:^|;\s*)delta_measurement=off(?:;|$)/.test(document.cookie); }
    catch { storageFailed = true; return true; }
  };
  const draft = document.querySelector('meta[name="delta-measurement"][content="disabled"]');
  let active = false, started = false, blocked = false, region = "pending";
  let notice;
  const enabled = () => active && !hasGpc() && !savedOff();
  function raw() { window.dataLayer.push(arguments); }
  const persist = (off) => {
    try {
      localStorage.setItem(key, off ? "off" : "on");
      document.cookie = `${key}=${off ? "off" : "on"}; Path=/; Max-Age=31536000; SameSite=Lax; Secure`;
      storageFailed = false;
      return true;
    } catch { storageFailed = true; return false; }
  };
  const clearMeasurementCookies = () => {
    const domains = ["", location.hostname, `.${location.hostname}`];
    const parts = location.hostname.split(".");
    if (parts.length > 2) domains.push(`.${parts.slice(-2).join(".")}`);
    document.cookie.split(";").forEach((cookie) => {
      const name = cookie.trim().split("=")[0];
      if (!/^_(?:ga|gid|gat|gcl|gac)(?:_|$)/.test(name)) return;
      domains.forEach((domain) => {
        document.cookie = `${name}=; Max-Age=0; Path=/; SameSite=Lax${domain ? `; Domain=${domain}` : ""}`;
      });
    });
  };
  const statusText = () => hasGpc() ? "Google measurement is off. Your Global Privacy Control signal is honored."
    : storageFailed ? "Google measurement is off because your browser could not save a privacy choice."
    : savedOff() ? "Google measurement is off on this browser. Your choice is saved."
    : draft ? "Google measurement is off on this draft page."
    : active ? "Basic Google measurement is on for this US visit. You can turn it off at any time."
    : region === "pending" ? "Google measurement is off while we check the region."
    : "Google measurement is off. It runs only when our host verifies a US visit.";
  const render = () => {
    document.querySelectorAll("[data-measurement-status]").forEach((el) => { el.textContent = statusText(); });
    document.querySelectorAll("[data-measurement-choice]").forEach((button) => {
      button.hidden = false;
      button.textContent = savedOff() ? "Allow basic US measurement" : "Turn off measurement";
      button.disabled = hasGpc() || !!draft || storageFailed;
    });
    if (notice) notice.hidden = !active || sessionStorageValue("delta_notice_seen") === "yes";
  };
  const sessionStorageValue = (name) => { try { return sessionStorage.getItem(name); } catch { return null; } };
  const visitKey = "creed_entry";
  const stop = () => {
    active = false;
    try { sessionStorage.removeItem(visitKey); } catch { /* Unavailable storage. */ }
    window[`ga-disable-${ga}`] = true;
    // Denied consent can still send cookieless pings. Install a browser network
    // barrier before updating Google's consent state; retain Facebook hosts.
    if (started && !blocked) {
      blocked = true;
      const barrier = document.createElement("meta");
      barrier.httpEquiv = "Content-Security-Policy";
      barrier.content = "connect-src 'self' https://*.facebook.com https://*.facebook.net https://*.fbcdn.net; img-src 'self' data: blob: https://*.facebook.com https://*.fbcdn.net; script-src 'self' 'unsafe-inline' https://connect.facebook.net https://unpkg.com; frame-src 'self' https://www.facebook.com; worker-src 'self' blob:;";
      document.head.append(barrier);
      document.querySelectorAll('iframe').forEach((frame) => {
        if (/google|doubleclick|gstatic/.test(frame.src)) frame.remove();
      });
      raw("consent", "update", { ad_storage: "denied", analytics_storage: "denied", ad_user_data: "denied", ad_personalization: "denied" });
    }
    clearMeasurementCookies();
    window.dispatchEvent(new Event("delta:measurement-off"));
    render();
  };
  const off = () => { persist(true); stop(); };
  const track = (name, parameters) => {
    if (!enabled()) return;
    // Fixed allowlist: callers cannot pass URLs, form contents or arbitrary fields.
    if (name === "generate_lead" && ["quote", "contact"].includes(parameters?.form_id)) {
      window.gtag("event", name, { send_to: ga, form_id: parameters.form_id, method: "netlify_form", ...restrictions });
    } else if (name === "contact_intent" && ["phone", "email"].includes(parameters?.method)) {
      window.gtag("event", name, { send_to: ga, method: parameters.method, ...restrictions });
    }
  };
  window.deltaMeasurement = Object.freeze({ enabled, track, restrictions, optOut: off,
    conversion: (formId) => {
      if (!enabled() || !["quote", "contact"].includes(formId) || convertedForms.has(formId)) return;
      convertedForms.add(formId);
      window.gtag("event", "conversion", { send_to: "AW-18296392613/2RuSCI28pJ8dEKWXs5RE", ...restrictions });
    },
  });
  const load = (src) => new Promise((resolve, reject) => {
    const script = document.createElement("script");
    script.src = src; script.async = true;
    script.referrerPolicy = "no-referrer";
    script.onload = resolve; script.onerror = reject;
    document.head.append(script);
  });
  // Only site-owned vocabulary can reach Analytics. Extend these lists when
  // publishing new links. Never accept search terms or arbitrary UTM values.
  const channels = new Set([
    "google/cpc", "google/organic", "google/local", "bing/organic", "bing/cpc",
    "facebook/social", "facebook/paid_social", "facebook/cpc", "instagram/social", "instagram/paid_social",
    "meta/paid_social", "linkedin/social", "youtube/social", "nextdoor/social",
  ]);
  const campaigns = new Set([
    "gbp", "gbp_website", "google_business_profile", "business_profile", "google_maps",
    "search", "brand", "smart", "local_services", "memphis", "creed_construction",
    "home_remodeling", "home_renovation", "kitchen_remodel", "bathroom_remodel",
    "rental_turns", "investors", "before_and_after", "portfolio", "profile", "social",
    "millington_doorway", "kitchen_walkthrough", "bathroom_walkthrough",
  ]);
  const referralHosts = new Set([
    "google.com", "www.google.com", "maps.google.com", "bing.com", "www.bing.com",
    "duckduckgo.com", "search.yahoo.com", "facebook.com", "www.facebook.com",
    "m.facebook.com", "l.facebook.com", "lm.facebook.com", "instagram.com",
    "www.instagram.com", "l.instagram.com", "linkedin.com", "www.linkedin.com",
    "youtube.com", "www.youtube.com", "m.youtube.com", "nextdoor.com", "www.nextdoor.com",
    "yelp.com", "www.yelp.com", "m.yelp.com", "www.houzz.com", "www.angi.com",
    "www.bbb.org", "www.thumbtack.com", "chatgpt.com", "www.perplexity.ai", "search.brave.com",
  ]);
  const referralOrigin = () => {
    if (!document.referrer) return "";
    try {
      const ref = new URL(document.referrer);
      if (ref.protocol === "https:" && !ref.port && !ref.username && !ref.password &&
          referralHosts.has(ref.hostname)) return ref.origin + "/";
    } catch { /* Unknown referrals stay blank. */ }
    return "";
  };
  const attribution = (params) => {
    const safe = new URLSearchParams();
    const single = (key) => {
      const values = params.getAll(key);
      return values.length === 1 ? values[0] : "";
    };
    // Leave Google click IDs case-sensitive. Reject duplicates, phone numbers,
    // email addresses, nested URLs and other non-token text. No extra storage.
    for (const key of ["gclid", "dclid", "gbraid", "wbraid"]) {
      const id = single(key);
      if (/^[A-Za-z0-9_-]{8,256}$/.test(id) && /[a-z]/i.test(id) && /\d/.test(id)) safe.set(key, id);
    }
    const gclsrc = single("gclsrc");
    if (safe.size && ["aw", "aw.ds", "ds"].includes(gclsrc)) safe.set("gclsrc", gclsrc);
    const label = (key) => single(key).toLowerCase().replace(/[- ]/g, "_");
    const source = label("utm_source"), medium = label("utm_medium"), campaign = label("utm_campaign");
    if (channels.has(source + "/" + medium)) {
      safe.set("utm_source", source);
      safe.set("utm_medium", medium);
      if (campaigns.has(campaign)) safe.set("utm_campaign", campaign);
    }
    return safe.toString();
  };
  // Remember only a recognized page and a broad source in this tab. Do not
  // include click IDs, arbitrary query strings, full referrers or contact data.
  const entryPaths = new Set([
    "/", "/about.html", "/projects.html", "/gallery.html", "/keep-up.html", "/contact.html",
    "/memphis-remodeling", "/kitchen-remodeling-memphis", "/bathroom-remodeling-memphis",
    "/warfield-house-renovation", "/full-interior-transformation.html",
    "/destroyed-property-restored.html", "/six-room-home-renovation.html",
    "/memphis-service-areas", "/privacy.html", "/privacy-policy", "/terms-and-conditions",
  ]);
  const adSource = "Google Ads", profileSource = "Google Business Profile";
  const entrySource = (params) => {
    if (["gclid","dclid","gbraid","wbraid"].some(k => params.has(k))) return adSource;
    const source = params.get("utm_source"), medium = params.get("utm_medium");
    if (channels.has(source + "/" + medium)) {
      if (source === "google" && medium === "cpc") return adSource;
      if (source === "google" && ["gbp","gbp_website","google_business_profile","business_profile"].includes(params.get("utm_campaign"))) return profileSource;
      return source + "/" + medium;
    }
    const ref = referralOrigin();
    return ref ? new URL(ref).hostname + " referral" : "";
  };
  const validSource = (value) => ["",adSource,profileSource].includes(value) || channels.has(value) ||
    [...referralHosts].some(host => value === host + " referral");
  const rememberEntry = (path, params) => {
    if (!enabled() || !entryPaths.has(path)) return;
    const now = Date.now(), ttl = 30 * 60 * 1000;
    let entry = {path, source: entrySource(params), time: now};
    // A new external referral or ad click gets its own entry, even in an old tab.
    if (!entry.source && document.referrer) {
      try {
        const saved = JSON.parse(sessionStorageValue(visitKey));
        if (new URL(document.referrer).origin === location.origin && saved &&
            Number.isFinite(saved.time) && saved.time <= now && now - saved.time <= ttl &&
            entryPaths.has(saved.path) && validSource(saved.source)) {
          entry = {path: saved.path, source: saved.source, time: now};
        }
      } catch { /* Missing or invalid stored values are ignored. */ }
    }
    try { sessionStorage.setItem(visitKey, JSON.stringify(entry)); } catch { /* This page only. */ }
    // Set the values when the form is actually serialized, including after
    // a failed POST. Never attach them after a visitor turns measurement off.
    document.querySelectorAll("form[data-delta-form]").forEach(form => {
      form.addEventListener("formdata", (event) => {
        if (!enabled() || Date.now() - entry.time > ttl) return;
        event.formData.set("landing_page", entry.path);
        event.formData.set("lead_source", entry.source);
      });
    });
  };
  const start = async () => {
    if (started || draft || hasGpc() || savedOff()) return;
    // Enhanced measurement and the Ads linker can inspect the actual URL.
    // Filter it before loading either tag. Never measure arbitrary 404 paths.
    let cleanLocation, pagePath, safeParams;
    try {
      const url = new URL(location.href);
      const canonical = document.querySelector('link[rel="canonical"]')?.href;
      if (!canonical) { stop(); return; }
      const path = new URL(canonical).pathname;
      const normalize = (p) => p.replace(/\/$/, "").replace(/\.html$/, "").replace(/^\/index$/, "");
      if (normalize(url.pathname) !== normalize(path)) { stop(); return; }
      url.search = attribution(url.searchParams);
      pagePath = path;
      safeParams = url.searchParams;
      // Only named in-page links and gallery links need fragments in the UI.
      if (url.hash && !/^#comparison-(?:\d{2}|category-[1-6])$/.test(url.hash) &&
          !document.getElementById(url.hash.slice(1))) url.hash = "";
      cleanLocation = url.origin + path + url.search;
      if (url.href !== location.href) history.replaceState(history.state, "", url.href);
    } catch { stop(); return; }
    started = true; active = true;
    rememberEntry(pagePath, safeParams);
    window[`ga-disable-${ga}`] = false;
    window.dataLayer = window.dataLayer || [];
    window.gtag = function () { if (enabled()) raw(...arguments); };
    // Eligible US visitors permit ordinary click/cookie measurement. This is
    // separate from customer-field collection, which stays disabled, and
    // personalized advertising, which remains denied.
    raw("consent", "default", { ad_storage: "granted", analytics_storage: "granted", ad_user_data: "granted", ad_personalization: "denied" });
    raw("set", { ...restrictions, ads_data_redaction: true, url_passthrough: false });
    raw("js", new Date());
    // GA reads click IDs and campaign tags from page_location. Only GA gets
    // the recognized referring origin. Do not override Ads auto-tagging.
    raw("set", { page_location: cleanLocation, page_referrer: "" });
    raw("config", ga, { ...restrictions, page_location: cleanLocation, page_referrer: referralOrigin() });
    // A blocked or slow phone helper must not discard an eligible visit.
    // Only the number replacement needs to wait for the helper.
    const phoneReady = window.deltaAds ? Promise.resolve() :
      load("/ads-tracking.js").catch(() => { /* Retain the original phone number. */ });
    raw("config", "AW-18296392613", restrictions);
    raw("config", "AW-18296392613/3oxPCMnd4bsdEKWXs5RE", {
      ...restrictions,
      phone_conversion_number: "9015684128",
      phone_conversion_callback: (formatted, mobile) => {
        if (!enabled()) return;
        const replace = () => {
          if (enabled()) window.deltaAds?.replacePhone(formatted, mobile);
        };
        if (window.deltaAds) replace();
        else phoneReady.then(replace);
      },
    });
    render();
    try {
      if (enabled()) await load(`https://www.googletagmanager.com/gtag/js?id=${ga}`);
    } catch { /* Forms and real phone numbers continue when tags are blocked. */ }
  };
  const decide = async () => {
    if (draft || hasGpc() || savedOff()) { stop(); return; }
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 4000);
    try {
      const response = await fetch("/measurement-policy", { cache: "no-store", credentials: "same-origin", signal: controller.signal });
      if (!response.ok) throw new Error("Region unavailable");
      const policy = await response.json();
      region = policy.region;
      if (policy.version === 1 && policy.source === "netlify-edge" && policy.region === "US" && policy.eligible === true && !hasGpc() && !savedOff()) await start();
      else stop();
    } catch { region = "unknown"; stop(); }
    finally { clearTimeout(timeout); render(); }
  };
  const mount = () => {
    notice = document.createElement("aside");
    notice.className = "measurement-notice";
    notice.setAttribute("aria-label", "Privacy notice");
    notice.hidden = true;
    notice.innerHTML = '<p>Basic Google measurement is on for US visits. No personalized ads or customer-data uploads. <a href="/privacy.html">Privacy &amp; choices</a></p><div><button type="button" data-measurement-choice>Turn off measurement</button><button type="button" data-dismiss-notice aria-label="Dismiss privacy notice">Dismiss</button></div>';
    document.body.append(notice);
    document.querySelectorAll("[data-measurement-choice]").forEach((button) => button.addEventListener("click", () => {
      if (!savedOff()) off();
      else if (!hasGpc() && persist(false)) {
        if (blocked) location.reload();
        else decide();
      }
      render();
    }));
    notice.querySelector("[data-dismiss-notice]").addEventListener("click", () => {
      try { sessionStorage.setItem("delta_notice_seen", "yes"); } catch { /* Dismiss for this page. */ }
      notice.hidden = true;
    });
    render(); decide();
  };
  window.addEventListener("storage", (event) => { if (event.key === key && savedOff()) stop(); });
  window.addEventListener("pageshow", () => { if (hasGpc() || savedOff()) stop(); });
  window.addEventListener("focus", () => { if (hasGpc() || savedOff()) stop(); });
  document.addEventListener("visibilitychange", () => { if (hasGpc() || savedOff()) stop(); });
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", mount, { once: true });
  else mount();
})();
