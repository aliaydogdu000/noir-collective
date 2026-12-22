const deriler = {
  kroko: ['Gümüş kroko', 'Metalik yüzeyde timsah dokusu. Işığı en çok yakalayan seçenek.'],
  bordo: ['Bordo kroko', 'Koyu bordo üzerinde derin kabartma. Loş ve koyu tonlu mekânlara yakışır.'],
  holo: ['Holografik gümüş', 'Pürüzsüz yüzey, baktığınız açıya göre değişen pastel yansımalar.'],
  gumus: ['Düz gümüş', 'Desensiz metalik deri ve belirgin dikiş. Krom ayakla aynı tonda.'],
  ozel: ['Başka bir renk istiyorum', 'Kroko dokuda dilediğiniz rengi deneyin. Hangi tonların üretilebildiğini mesajda netleştiririz.'],
};
const $ = id => document.getElementById(id);
const deri = $('f-deri'), adet = $('f-adet'), yer = $('f-yer'), mesaj = $('f-mesaj'), durum = $('durum'), renk = $('ozel-renk');
const radyolar = [...document.querySelectorAll('input[name=deri]')];
let renkSecildi = false;

function mesajYaz() {
  const ad = deriler[deri.value][0] + (deri.value === 'ozel' && renkSecildi ? ` (örnek renk: ${renk.value})` : '');
  mesaj.value = `Merhaba, profesyonel çalışma taburesi siparişi vermek istiyorum.
Deri: ${ad}
Adet: ${Math.max(1, parseInt(adet.value, 10) || 1)}
Çalışma alanı: ${yer.value}`;
}
function deriSec(k) {
  deri.value = k;
  radyolar.find(r => r.value === k).checked = true;
  $('deri-aciklama').textContent = deriler[k][1];
  $('ozel-alan').hidden = k !== 'ozel';
  window.tabure?.setLeather(k, renk.value);
  mesajYaz();
}
radyolar.forEach(r => r.addEventListener('change', () => deriSec(r.value)));
deri.addEventListener('change', () => deriSec(deri.value));
renk.addEventListener('input', () => { renkSecildi = true; deriSec('ozel'); });
document.addEventListener('tabure-hazir', () => { if (deri.value !== 'bordo') deriSec(deri.value); });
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
deriSec(radyolar.find(r => r.checked)?.value || 'bordo');
