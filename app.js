const renkler = {
  bordo: ['Bordo', 'Koyu ve sıcak bir ton. Loş ve koyu tonlu mekânlara yakışır.'],
  siyah: ['Siyah', 'Her mekâna uyar, parlak metal ayakla güçlü bir kontrast kurar.'],
  gumus: ['Gümüş', 'Işığı en çok yakalayan metalik yüzey. Metal ayakla aynı tonda.'],
  holo: ['Holografik', 'Baktığınız açıya göre değişen pastel yansımalar. Yalnızca düz dokuda üretilir.'],
  ozel: ['Başka bir renk', 'Dilediğiniz rengi deneyin. Hangi tonların üretilebildiğini mesajda netleştiririz.'],
};
const dokular = { kroko: 'Kroko', duz: 'Düz' };
const $ = id => document.getElementById(id);
const deri = $('f-deri'), doku = $('f-doku'), adet = $('f-adet'), yer = $('f-yer'), mesaj = $('f-mesaj'), durum = $('durum'), renk = $('ozel-renk');
const radyolar = [...document.querySelectorAll('input[name=deri]')], dokuRadyo = [...document.querySelectorAll('input[name=doku]')];
let renkSecildi = false, dokuTercih = 'kroko';

function mesajYaz() {
  const ad = renkler[deri.value][0] + (deri.value === 'ozel' && renkSecildi ? ` (örnek renk: ${renk.value})` : '');
  mesaj.value = `Merhaba, profesyonel çalışma taburesi siparişi vermek istiyorum.
Renk: ${ad}
Doku: ${dokular[doku.value]}
Adet: ${Math.max(1, parseInt(adet.value, 10) || 1)}
Çalışma alanı: ${yer.value}`;
}
// Holographic leather only comes smooth; the other colours go back to the grain picked before.
function deriSec(k, tercih) {
  if (tercih) dokuTercih = tercih;
  const holo = k === 'holo', d = holo ? 'duz' : dokuTercih;
  dokuRadyo.find(r => r.value === 'kroko').disabled = doku.querySelector('[value=kroko]').disabled = holo;
  deri.value = k; doku.value = d;
  radyolar.find(r => r.value === k).checked = true;
  dokuRadyo.find(r => r.value === d).checked = true;
  document.querySelectorAll('.picker img[data-renk]').forEach(i => { i.src = `img/doku-${i.dataset.renk}-${dokuTercih}.webp`; });
  $('deri-aciklama').textContent = renkler[k][1];
  $('ozel-alan').hidden = k !== 'ozel';
  window.tabure?.setLeather(k, d, renk.value);
  mesajYaz();
}
dokuRadyo.forEach(r => r.addEventListener('change', () => deriSec(deri.value, r.value)));
doku.addEventListener('change', () => deriSec(deri.value, doku.value));
radyolar.forEach(r => r.addEventListener('change', () => deriSec(r.value)));
deri.addEventListener('change', () => deriSec(deri.value));
renk.addEventListener('input', () => { renkSecildi = true; deriSec('ozel'); });
document.addEventListener('tabure-hazir', () => deriSec(deri.value));
adet.addEventListener('input', mesajYaz);
yer.addEventListener('change', mesajYaz);

const serit = $('serit');
document.querySelectorAll('[data-yon]').forEach(b => b.addEventListener('click', () => {
  serit.scrollBy({ left: b.dataset.yon * (serit.firstElementChild.offsetWidth + 20), behavior: 'smooth' });
}));
$('form').addEventListener('submit', e => e.preventDefault());

// Copy first; the link itself opens the Instagram chat in a new tab.
$('gonder').addEventListener('click', () => {
  const tamam = () => { durum.textContent = 'Mesaj kopyalandı. Instagram sohbetine yapıştırıp gönderin.'; };
  const olmadi = () => { mesaj.select(); durum.textContent = 'Kopyalanamadı. Mesajı seçip elle kopyalayın.'; };
  // In-app browsers (Instagram's included) often block the clipboard API, so try the older way first.
  mesaj.focus({ preventScroll: true });
  mesaj.select();
  let oldu = false;
  try { oldu = document.execCommand('copy'); } catch {}
  if (oldu) tamam();
  else if (navigator.clipboard) navigator.clipboard.writeText(mesaj.value).then(tamam, olmadi);
  else olmadi();
});

// Browsers may restore form choices after a reload, so sync once.
deriSec(radyolar.find(r => r.checked)?.value || 'bordo', dokuRadyo.find(r => r.checked)?.value || 'kroko');
