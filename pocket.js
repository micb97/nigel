/* Stands in for the Android app's bridge, so the same Nigel page runs as an iPhone Home Screen app. */
(() => {
  const read = k => { try { return localStorage.getItem(k); } catch (e) { return null; } };
  const write = (k, v) => { try { v === null ? localStorage.removeItem(k) : localStorage.setItem(k, v); return true; } catch (e) { return false; } };
  const LINK = /^https:\/\/script\.google\.com\/macros\/s\/[\w-]+\/exec$/, KEY = /^[0-9a-f]{64}$/;
  const SR = window.SpeechRecognition || window.webkitSpeechRecognition;
  let rec = null, aloud = false, badKey = false, heardAt = 0, turn = 0;
  /* iPhones only let a page talk once a tap has started its voice, so every tap starts it with a silent word. */
  const wake = () => { if (!('speechSynthesis' in window)) return; try { const u = new SpeechSynthesisUtterance(' '); u.volume = 0; speechSynthesis.speak(u); } catch (e) {} };
  addEventListener('touchend', wake, {capture:true, passive:true}); addEventListener('click', wake, {capture:true});

  /* The setup code puts the link and key after the # of the address, which browsers never send to a server. */
  function fromAddress() {
    const g = /^#n=([\w-]+)\.([0-9a-f]{64})$/.exec(location.hash);
    if (g && !read('link') && !read('unlinked')) connect('https://script.google.com/macros/s/' + g[1] + '/exec', g[2]);
  }
  function connect(link, key) {
    link = link.trim(); key = key.trim().replace(/^key:\s*/i, '');
    if (!LINK.test(link)) return "That isn't the web app link. It starts with https://script.google.com/macros/s/ and ends in /exec.";
    if (!KEY.test(key)) return "That key doesn't look complete. It has 64 letters and numbers.";
    if (!write('link', link) || !write('key', key)) return "This iPhone isn't letting Nigel save anything. Turn off Private Browsing and try again.";
    write('unlinked', null); badKey = false; return '';
  }

  function typeInstead() {
    onHeard(null, 'Tap the microphone on the keyboard and talk, then tap Add.');
    document.getElementById('text').focus();
  }

  window.Phone = {
    pocket: true,
    load: () => read('items') || '[]',
    save: s => { write('items', s); },
    hasGoogle: () => !!(read('link') && read('key')),
    forgetGoogle: () => { write('link', null); write('key', null); write('unlinked', '1'); },
    async syncGoogle(text) {
      const stop = new AbortController(), timer = setTimeout(() => stop.abort(), 45000); let answer = '';
      try {
        // Sent as plain text: Google's scripts can't answer the extra check browsers make for other kinds.
        const r = await fetch(read('link'), {method:'POST', body:JSON.stringify(Object.assign(JSON.parse(text), {key:read('key')})), signal:stop.signal, credentials:'omit', referrerPolicy:'no-referrer'});
        const t = await r.text(), o = JSON.parse(t); badKey = o.error === 'key'; if (r.ok && !o.error) answer = t;
      } catch (e) {}
      clearTimeout(timer); onGoogle(answer);
      if (badKey) document.getElementById('say').textContent = 'Google did not accept the key. Type "disconnect Google" and set me up again.';
    },
    /* He answers out loud only when he was spoken to. */
    speak(text, id) {
      if (!aloud || !('speechSynthesis' in window)) return false;
      const u = new SpeechSynthesisUtterance(text), all = speechSynthesis.getVoices();
      u.lang = 'en-GB'; u.voice = all.find(v => /daniel|arthur/i.test(v.name) && /^en/.test(v.lang)) || all.find(v => v.lang === 'en-GB') || null;
      u.volume = 1; u.onend = u.onerror = () => onSpoken(id);
      // Right after listening the iPhone is still switching from the microphone to the speaker; speaking at once can come out silent.
      const my = ++turn; setTimeout(() => { if (my !== turn) return; speechSynthesis.cancel(); speechSynthesis.resume(); speechSynthesis.speak(u); }, Math.max(0, 700 - (Date.now() - heardAt)));
      return true;
    },
    hush() { turn++; if ('speechSynthesis' in window) speechSynthesis.cancel(); },
    listen() {
      if (!SR || read('novoice')) return typeInstead();
      let text = null, wrong = '';
      try {
        rec = new SR(); rec.lang = 'en-US';
        rec.onresult = e => { text = e.results[0][0].transcript; };
        rec.onerror = e => { wrong = e.error; };
        rec.onend = () => { rec = null; aloud = !!text; heardAt = Date.now();
          if (text) return onHeard(text, '');
          if (/not-allowed|audio-capture|language-not/.test(wrong)) { write('novoice', '1'); return onHeard(null, "I can't hear you in here. Tap the box below, then the microphone on the keyboard."); }
          onHeard(null, wrong === 'network' ? 'I need the internet to understand speech. Type to me instead.' : "I didn't catch that. Try again?"); };
        rec.start();
      } catch (e) { rec = null; write('novoice', '1'); typeInstead(); }
    },
    stopListening() { if (rec) rec.stop(); else onHeard(null, "I didn't catch that. Try again?"); },
    attend: () => false, remind() {}, night() {}, dismiss() {}, open() {}, forgetCalendar() {}, refreshCalendar() {}, apps: () => '[]'
  };

  fromAddress();
  addEventListener('DOMContentLoaded', () => {
    const $ = id => document.getElementById(id), box = $('setup');
    const show = () => { box.hidden = window.Phone.hasGoogle(); };
    $('form').addEventListener('submit', () => { aloud = false; setTimeout(show, 50); }, true);
    $('setupForm').onsubmit = e => { e.preventDefault(); const bad = connect($('setLink').value, $('setKey').value); $('setupSay').textContent = bad;
      if (!bad) { $('setLink').value = $('setKey').value = ''; show(); syncGoogle(true); } };
    show();
    // Keep the typing box above the keyboard.
    // iPhones report the upright screen size even when sideways.
    const full = () => matchMedia('(orientation:landscape)').matches && v.width > 560 ? Math.min(screen.width, screen.height) : Math.max(screen.width, screen.height);
    const v = window.visualViewport, fit = () => { document.documentElement.style.setProperty('--high', v.height + 'px'); document.body.classList.toggle('typing', v.height < full() * .75); scrollTo(0, 0); };
    if (v) { v.addEventListener('resize', fit); fit(); }
    document.addEventListener('visibilitychange', () => { if (!document.hidden) { syncAt = 0; render(); } });
  });
  if ('serviceWorker' in navigator) addEventListener('load', () => navigator.serviceWorker.register('sw.js').catch(() => {}));
})();
