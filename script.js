/**
 * NetScope – IPv4 Subnet Calculator
 *
 *   1. Subnet math       pure functions, no DOM access
 *   2. Input validation  turns text into a number, or explains what is wrong
 *   3. User interface    reads the form and renders the results
 */
'use strict';

/* ==========================================================================
   1. Subnet math
   ========================================================================== */

/*
 * An IPv4 address is a 32-bit number; the dotted form is just its four bytes:
 *
 *   192.168.1.10  =  11000000.10101000.00000001.00001010
 *
 * JavaScript's bitwise operators return SIGNED 32-bit integers, so a result
 * with the top bit set would come out negative. `>>> 0` makes it unsigned.
 */

/** [192, 168, 1, 10] -> 3232235786 */
function octetsToInt(octets) {
  return octets.reduce((total, octet) => total * 256 + octet, 0);
}

/** 3232235786 -> "192.168.1.10" */
function intToIp(value) {
  return [24, 16, 8, 0].map((shift) => (value >>> shift) & 255).join('.');
}

/** 24 -> 0xFFFFFF00 (that many 1 bits, followed by 0 bits) */
function prefixToMask(prefix) {
  // JavaScript only uses the low five bits of a shift count, so `x << 32`
  // returns x unchanged. A /0 mask therefore needs its own branch.
  if (prefix === 0) return 0;
  return (0xffffffff << (32 - prefix)) >>> 0;
}

/**
 * Calculates everything about the subnet that contains `address`.
 * All addresses in the result are unsigned 32-bit numbers.
 * `broadcast` is null for /31 and /32, which have no broadcast address.
 */
function calculateSubnet(address, prefix) {
  const mask = prefixToMask(prefix);
  const wildcard = ~mask >>> 0;                    // every mask bit flipped
  const network = (address & mask) >>> 0;          // host bits all 0
  const lastAddress = (network | wildcard) >>> 0;  // host bits all 1
  const totalAddresses = 2 ** (32 - prefix);

  // The usual case (/1 to /30): the first address names the network and the
  // last one is the broadcast, so neither can be assigned to a host.
  const result = {
    address,
    prefix,
    mask,
    wildcard,
    network,
    broadcast: lastAddress,
    firstUsable: network + 1,
    lastUsable: lastAddress - 1,
    totalAddresses,
    usableHosts: totalAddresses - 2,
  };

  if (prefix === 31) {
    // RFC 3021: on a point-to-point link both addresses are hosts.
    result.broadcast = null;
    result.firstUsable = network;
    result.lastUsable = lastAddress;
    result.usableHosts = 2;
  } else if (prefix === 32) {
    // A host route: the block is exactly one address.
    result.broadcast = null;
    result.firstUsable = network;
    result.lastUsable = network;
    result.usableHosts = 1;
  }

  return result;
}

/* ==========================================================================
   2. Input validation
   ========================================================================== */

/**
 * Parses "a.b.c.d" or "a.b.c.d/prefix".
 *
 * Returns { ok: true, address, prefix } where prefix is null if none was typed,
 * or { ok: false, error } with a message that says how to fix the input.
 */
function parseAddress(input) {
  const fail = (error) => ({ ok: false, error });
  const example = '192.168.1.10';
  const text = input.trim();

  if (text === '') return fail(`Enter an IPv4 address, for example ${example}.`);
  if (text.includes(':')) {
    return fail(`Only IPv4 is supported, without a port number. Try an address like ${example}.`);
  }

  const [addressText, prefixText, ...extra] = text.split('/').map((part) => part.trim());
  if (extra.length > 0) return fail(`Use one slash at most, as in ${example}/24.`);

  let prefix = null;
  if (prefixText !== undefined) {
    prefix = Number(prefixText);
    if (!/^\d{1,2}$/.test(prefixText) || prefix < 1 || prefix > 32) {
      return fail('The number after the slash must be a prefix from 1 to 32.');
    }
  }

  if (addressText === '') return fail(`Add an address before the slash, as in ${example}/24.`);
  if (addressText.includes(',')) return fail('Separate the numbers with dots, not commas.');
  if (/\s/.test(addressText)) return fail('Remove the spaces inside the address.');

  const parts = addressText.split('.');
  if (parts.length !== 4) {
    return fail(`An IPv4 address has 4 numbers separated by dots. This one has ${parts.length}.`);
  }

  for (const [index, part] of parts.entries()) {
    const name = `Octet ${index + 1}`;

    if (part === '') return fail(`${name} is empty. Check for a doubled or stray dot.`);
    if (!/^\d+$/.test(part)) return fail(`${name} (“${part}”) is not a whole number. Use digits 0–9 only.`);
    if (Number(part) > 255) return fail(`${name} is ${part}. Each octet must be between 0 and 255.`);
    // "010" is 10 to some tools and 8 (octal) to others, so reject it.
    if (part.length > 1 && part.startsWith('0')) {
      return fail(`${name} has a leading zero (“${part}”). Write ${Number(part)} instead.`);
    }
  }

  return { ok: true, address: octetsToInt(parts.map(Number)), prefix };
}

/* ==========================================================================
   3. User interface
   ========================================================================== */

const DEFAULT_PREFIX = 24;
const COPY_FEEDBACK_MS = 1500;
const BIT_WEIGHTS = [128, 64, 32, 16, 8, 4, 2, 1];

/** One sentence describing what the entered address is within its subnet. */
function describeAddress(subnet) {
  const ip = intToIp(subnet.address);

  if (subnet.prefix === 32) return `${ip} is the only address in this block.`;
  if (subnet.prefix === 31) return `${ip} is one of the two hosts on this point-to-point link.`;
  if (subnet.address === subnet.network) return `${ip} is the network address of this subnet.`;
  if (subnet.address === subnet.broadcast) return `${ip} is the broadcast address of this subnet.`;
  return `${ip} is a usable host in this subnet.`;
}

/**
 * Builds the text for every result field.
 * `text` is what is shown, `copy` is what goes on the clipboard (null when
 * there is nothing to copy) and `note` is the short explanation underneath.
 */
function buildFields(subnet) {
  const { prefix } = subnet;
  const hostBits = 32 - prefix;
  const block = `${intToIp(subnet.network)}/${prefix}`;

  const ip = (value, note) => ({ text: intToIp(value), copy: intToIp(value), note });
  // Counts are shown with separators but copied as plain digits.
  const count = (value, note) => ({ text: value.toLocaleString('en-US'), copy: String(value), note });

  // Explanations differ for the two special prefix lengths.
  const notes = {
    network: 'All host bits set to 0',
    firstUsable: 'Network address + 1',
    lastUsable: 'Broadcast address − 1',
    broadcast: 'All host bits set to 1',
    usableHosts: 'Total minus network and broadcast',
  };

  if (prefix === 31) {
    Object.assign(notes, {
      network: 'Also assignable to one end of the link',
      firstUsable: 'Same as the network address',
      lastUsable: 'The other end of the link',
      broadcast: 'A /31 has no broadcast (RFC 3021)',
      usableHosts: 'Both addresses are hosts (RFC 3021)',
    });
  } else if (prefix === 32) {
    Object.assign(notes, {
      network: 'The host address itself',
      firstUsable: 'The single host',
      lastUsable: 'The single host',
      broadcast: 'A /32 has no broadcast',
      usableHosts: 'One address, one host',
    });
  }

  return {
    block: { text: block, copy: block, note: '' },
    network: ip(subnet.network, notes.network),
    firstUsable: ip(subnet.firstUsable, notes.firstUsable),
    lastUsable: ip(subnet.lastUsable, notes.lastUsable),
    broadcast: subnet.broadcast === null
      ? { text: 'None', copy: null, note: notes.broadcast }
      : ip(subnet.broadcast, notes.broadcast),
    mask: ip(subnet.mask, `/${prefix} in dotted decimal`),
    wildcard: ip(subnet.wildcard, 'Inverted mask, used in ACLs and OSPF'),
    totalAddresses: count(subnet.totalAddresses, `2 to the power of ${hostBits}`),
    usableHosts: count(subnet.usableHosts, notes.usableHosts),
  };
}

/** Copies text, with a fallback for browsers that block the Clipboard API. */
async function copyToClipboard(text) {
  if (navigator.clipboard && window.isSecureContext) {
    try {
      await navigator.clipboard.writeText(text);
      return true;
    } catch {
      // Permission denied: try the older method below.
    }
  }

  const previousFocus = document.activeElement;
  const helper = document.createElement('textarea');
  helper.value = text;
  helper.setAttribute('readonly', '');
  helper.className = 'visually-hidden';
  helper.style.position = 'fixed';  // selecting it must not scroll the page
  document.body.appendChild(helper);
  helper.select();

  let copied = false;
  try {
    copied = document.execCommand('copy');
  } catch {
    copied = false;
  }

  helper.remove();
  previousFocus?.focus({ preventScroll: true });
  return copied;
}

function initApp() {
  const byId = (id) => document.getElementById(id);

  const form = byId('calc-form');
  const ipInput = byId('ip-input');
  const prefixSelect = byId('prefix-select');
  const errorMessage = byId('ip-error');
  const results = byId('results');
  const description = byId('block-description');
  const bitmap = byId('bitmap');
  const staleNotice = byId('stale-notice');
  const announcer = byId('announcer');
  const prefixDown = byId('prefix-down');
  const prefixUp = byId('prefix-up');
  const copyButtons = [...document.querySelectorAll('.copy-btn')];
  const emptyDescription = description.textContent;

  // The inputs behind the results on screen, or null when there are none.
  let shown = null;
  const copyValues = {};
  const copyTimers = new Map();

  /* ----- Rendering ----- */

  function fillPrefixOptions() {
    for (let prefix = 1; prefix <= 32; prefix++) {
      const label = `/${prefix}  (${intToIp(prefixToMask(prefix))})`;
      prefixSelect.add(new Option(label, String(prefix)));
    }
    prefixSelect.value = String(DEFAULT_PREFIX);
  }

  /** Dims the − and + buttons at the ends of the /1 to /32 range. */
  function syncStepper() {
    // aria-disabled, not disabled, so keyboard focus is not thrown away.
    prefixDown.setAttribute('aria-disabled', String(prefixSelect.value === '1'));
    prefixUp.setAttribute('aria-disabled', String(prefixSelect.value === '32'));
  }

  function stepPrefix(delta) {
    const next = Number(prefixSelect.value) + delta;
    if (next < 1 || next > 32) return;
    prefixSelect.value = String(next);
    syncStepper();
    checkStale();  // like the dropdown, this does not recalculate by itself
  }

  /** A small element with a class and text. */
  function element(tag, className, text = '') {
    const node = document.createElement(tag);
    node.className = className;
    node.textContent = text;
    return node;
  }

  /** Draws 32 bit cells. With no subnet, draws an empty placeholder grid. */
  function renderBitmap(subnet) {
    const binary = subnet ? subnet.address.toString(2).padStart(32, '0') : '';
    const octets = [];

    for (let octetIndex = 0; octetIndex < 4; octetIndex++) {
      const value = subnet ? parseInt(binary.slice(octetIndex * 8, octetIndex * 8 + 8), 2) : '–';
      const octet = element('div', 'octet');
      const head = element('div', 'octet-head');
      const weights = element('div', 'weights');
      const bits = element('div', 'bits');

      head.append(element('span', '', `Octet ${octetIndex + 1}`), element('span', 'octet-decimal', value));
      weights.append(...BIT_WEIGHTS.map((weight) => element('span', '', weight)));

      for (let i = 0; i < 8; i++) {
        const position = octetIndex * 8 + i;
        const bit = element('span', 'bit');
        if (subnet) {
          // The first `prefix` bits identify the network; the rest, the host.
          bit.classList.add(position < subnet.prefix ? 'bit-net' : 'bit-host');
          if (position === subnet.prefix) bit.classList.add('bit-boundary');
          bit.textContent = binary[position];
        }
        bits.append(bit);
      }

      octet.append(head, weights, bits);
      octets.push(octet);
    }

    bitmap.replaceChildren(...octets);

    bitmap.setAttribute('aria-label', subnet
      ? `Binary view of ${intToIp(subnet.address)}: ${binary.match(/.{8}/g).join('.')}. `
        + `The first ${subnet.prefix} bits are the network portion.`
      : 'Binary view of the address. No address calculated yet.');

    byId('prefix-badge').textContent = subnet ? `/${subnet.prefix}` : '/–';
    byId('network-bits').textContent = subnet ? subnet.prefix : '–';
    byId('host-bits').textContent = subnet ? 32 - subnet.prefix : '–';
  }

  function resetCopyButton(button) {
    clearTimeout(copyTimers.get(button));
    button.textContent = 'Copy';
    button.classList.remove('is-copied', 'is-failed');
  }

  /** Writes all result fields. Passing null returns to the empty state. */
  function render(subnet) {
    const fields = subnet ? buildFields(subnet) : null;

    for (const button of copyButtons) {
      const key = button.dataset.copy;
      const field = fields?.[key];

      resetCopyButton(button);
      copyValues[key] = field?.copy ?? null;
      button.disabled = copyValues[key] === null;

      byId(`value-${key}`).textContent = field?.text ?? '—';
      const note = byId(`note-${key}`);
      if (note) note.textContent = field?.note ?? '';
    }

    description.textContent = subnet ? describeAddress(subnet) : emptyDescription;
    results.classList.toggle('is-empty', !subnet);
    staleNotice.hidden = true;
    syncStepper();
    renderBitmap(subnet);
  }

  /* ----- Validation feedback ----- */

  function showError(message) {
    errorMessage.textContent = message;
    errorMessage.hidden = false;
    ipInput.setAttribute('aria-invalid', 'true');
  }

  function clearError() {
    errorMessage.textContent = '';
    errorMessage.hidden = true;
    ipInput.removeAttribute('aria-invalid');
  }

  /* ----- Actions ----- */

  function calculate() {
    const parsed = parseAddress(ipInput.value);

    if (!parsed.ok) {
      // Never leave old results next to input they do not belong to.
      shown = null;
      render(null);
      showError(parsed.error);
      announcer.textContent = '';
      ipInput.focus();
      return;
    }

    clearError();

    // A typed "/nn" wins over the dropdown; move it there so the two agree.
    if (parsed.prefix !== null) prefixSelect.value = String(parsed.prefix);
    ipInput.value = intToIp(parsed.address);

    const prefix = Number(prefixSelect.value);
    const subnet = calculateSubnet(parsed.address, prefix);
    shown = { ip: ipInput.value, prefix };
    render(subnet);

    // Restart the short "updated" animation (reading offsetWidth resets it).
    results.classList.remove('is-updated');
    void results.offsetWidth;
    results.classList.add('is-updated');
    announcer.textContent = `Results updated for ${intToIp(subnet.network)}/${prefix}.`;

    revealResults();
  }

  /** On narrow screens the results sit below the form, so scroll to them. */
  function revealResults() {
    if (results.getBoundingClientRect().top < window.innerHeight * 0.6) return;
    const reduceMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    results.scrollIntoView({ behavior: reduceMotion ? 'auto' : 'smooth', block: 'start' });
  }

  function reset() {
    ipInput.value = '';
    prefixSelect.value = String(DEFAULT_PREFIX);
    shown = null;
    clearError();
    render(null);
    announcer.textContent = 'Calculator cleared.';
    ipInput.focus();
  }

  /** Flags results that no longer match what is in the form. */
  function checkStale() {
    staleNotice.hidden = !shown
      || (ipInput.value.trim() === shown.ip && Number(prefixSelect.value) === shown.prefix);
  }

  async function handleCopy(button) {
    const value = copyValues[button.dataset.copy];
    if (value === null) return;

    const copied = await copyToClipboard(value);

    resetCopyButton(button);
    button.textContent = copied ? 'Copied' : 'Failed';
    button.classList.add(copied ? 'is-copied' : 'is-failed');
    announcer.textContent = copied ? `Copied ${value}.` : 'Copy failed. Select the value and copy it manually.';
    copyTimers.set(button, setTimeout(() => resetCopyButton(button), COPY_FEEDBACK_MS));
  }

  /* ----- Events ----- */

  form.addEventListener('submit', (event) => {
    event.preventDefault();
    calculate();
  });

  byId('reset-btn').addEventListener('click', reset);

  ipInput.addEventListener('input', () => {
    clearError();
    checkStale();
  });

  prefixSelect.addEventListener('change', () => {
    syncStepper();
    checkStale();
  });

  prefixDown.addEventListener('click', () => stepPrefix(-1));
  prefixUp.addEventListener('click', () => stepPrefix(1));

  for (const preset of document.querySelectorAll('.preset')) {
    preset.addEventListener('click', () => {
      ipInput.value = preset.dataset.ip;
      prefixSelect.value = preset.dataset.prefix;
      calculate();
    });
  }

  for (const button of copyButtons) {
    button.addEventListener('click', () => handleCopy(button));
  }

  fillPrefixOptions();
  render(null);
  byId('engine-status').hidden = false;
}

// Run the app in a browser. The export lets Node.js test the pure functions.
if (typeof document !== 'undefined') initApp();

if (typeof module !== 'undefined') {
  module.exports = { parseAddress, calculateSubnet, intToIp, prefixToMask };
}
