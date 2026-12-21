// Exercise the production handler with synthetic inputs and no external requests.
const fs = require('node:fs'), vm = require('node:vm'), assert = require('node:assert/strict');
const source = fs.readFileSync(__dirname + '/../script.js', 'utf8').replace(/\r/g, '');
const start = source.indexOf('  document.querySelectorAll("form[data-delta-form]")');
const end = source.indexOf('\n  });', start);
assert(start >= 0 && end > start, 'Form handler not found');
const handler = source.slice(start, end + '\n  });'.length);

function makeField(name, value, required = false) {
  return {
    name, value, required, disabled: false, error: '',
    setCustomValidity(message) { this.error = message; },
    addEventListener(type, fn) { if (type === 'input') this.input = fn; },
  };
}

async function run(route, outcome) {
  const email = makeField('email', 'test@example.test', true);
  const message = makeField('message', 'Repair a bathroom in Memphis', true);
  const trap = makeField('bot-field', '');
  const fields = [email, message, trap, makeField('phone', ''), makeField('first_name', ''),
    makeField('last_name', ''), makeField('referral_source', '')];
  const events = [], conversions = [], requests = [];
  const label = {textContent: 'Submit'}, status = {};
  const button = {disabled: false, querySelector: () => label, classList: {add(){}, remove(){}}};
  let submit, resets = 0;
  const form = {
    dataset: {}, querySelector: s => s === '.form-status' ? status : button,
    querySelectorAll: () => fields, addEventListener: (name, fn) => { if (name === 'submit') submit = fn; },
    reportValidity: () => fields.every(f => !f.error), setAttribute(){}, removeAttribute(){},
    reset() { resets++; }, getAttribute: () => route,
  };
  const window = {setTimeout, clearTimeout, deltaMeasurement: {conversion: id => conversions.push(id)}};
  const context = vm.createContext({
    document: {querySelectorAll: () => [form]}, window, URLSearchParams, AbortController,
    FormData: class {
      constructor() {
        return [['form-name', route], ...fields.filter(f => !f.disabled).map(f => [f.name, f.value])];
      }
    },
    trackEvent: (event, data) => events.push([event, data.form_id]),
    fetch: async (url, options) => {
      requests.push({url, options});
      if (outcome === 'lost') throw Error('network');
      return {ok: outcome === 200};
    },
  });
  vm.runInContext(handler, context);
  const send = () => submit({preventDefault(){}});
  for (const [field, bad] of [[email, ''], [email, '   '], [message, ''], [message, '  \n '], [message, '...']]) {
    const good = field.value;
    field.value = bad;
    await send();
    assert(field.error, field.name + ' must reject placeholder-only requests');
    assert.equal(button.disabled, false);
    field.value = good;
    field.input();
    assert.equal(field.error, '');
  }
  trap.value = 'bot';
  await send();
  trap.value = '';
  assert.equal(requests.length + events.length + conversions.length + resets, 0);

  // A second submit before the first response must never create a duplicate.
  const pending = send();
  assert.equal(button.disabled, true);
  assert.match(status.textContent, /Sending/);
  assert.equal(events.length + conversions.length, 0);
  await Promise.all([pending, send()]);
  assert.equal(requests.length, 1);
  const {url, options} = requests[0];
  assert.equal(url, '/');
  assert.equal(options.method, 'POST');
  const body = new URLSearchParams(options.body);
  assert.equal(body.get('form-name'), route);
  for (const field of fields) {
    assert.equal(body.get(field.name), field.value);
    assert.equal(field.disabled, false);
  }

  if (outcome === 200) {
    assert.equal(resets, 1);
    assert.deepEqual(events, [['generate_lead', route]]);
    assert.deepEqual(conversions, [route]);
    assert.equal(button.disabled, true);
    assert.match(status.textContent, /submitted/);
  } else {
    assert.equal(resets + events.length + conversions.length, 0);
    assert.equal(button.disabled, outcome === 'lost');
    assert.match(status.textContent, outcome === 'lost' ? /couldn't confirm/ : /not accepted/);
  }
  if (outcome !== 500) {
    await send();
    assert.equal(requests.length, 1);
  } else {
    assert.equal(label.textContent, 'Submit');
    await send();
    assert.equal(requests.length, 2);
    assert.equal(events.length + conversions.length, 0);
  }
}

(async () => {
  for (const route of ['quote', 'contact']) {
    for (const outcome of [200, 500, 'lost']) await run(route, outcome);
  }
  console.log('PASS: blank fields, honeypot, both routes, success, rejection/retry, network loss, deduplication and conversion events');
})().catch(error => {console.error(error); process.exitCode = 1;});
