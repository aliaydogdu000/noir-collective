const deriler = {
  kroko: ['Gümüş kroko', 'Metalik yüzeyde timsah dokusu. Işığı en çok yakalayan seçenek.'],
  bordo: ['Bordo kroko', 'Koyu bordo üzerinde derin kabartma. Loş ve koyu tonlu mekânlara yakışır.'],
  holo: ['Holografik gümüş', 'Pürüzsüz yüzey, baktığınız açıya göre değişen pastel yansımalar.'],
  gumus: ['Düz gümüş', 'Desensiz metalik deri ve belirgin dikiş. Krom ayakla aynı tonda.'],
  ozel: ['Başka bir renk istiyorum'],
};
const $ = id => document.getElementById(id);
const sahne = $('deri'), deri = $('f-deri'), adet = $('f-adet'), yer = $('f-yer'), mesaj = $('f-mesaj'), durum = $('durum');
const radyolar = [...document.querySelectorAll('input[name=deri]')];

function mesajYaz() {
  mesaj.value = `Merhaba, profesyonel çalışma taburesi için sipariş bilgisi almak istiyorum.
Deri: ${deriler[deri.value][0]}
Adet: ${Math.max(1, parseInt(adet.value, 10) || 1)}
Çalışma alanı: ${yer.value}`;
}
function sahneKur(k) {
  sahne.dataset.leather = k;
  $('deri-aciklama').textContent = deriler[k][1];
}
radyolar.forEach(r => r.addEventListener('change', () => { sahneKur(r.value); deri.value = r.value; mesajYaz(); }));
deri.addEventListener('change', () => {
  const r = radyolar.find(r => r.value === deri.value);
  if (r) { r.checked = true; sahneKur(r.value); }
  mesajYaz();
});
$('ozel-renk').addEventListener('click', () => { deri.value = 'ozel'; mesajYaz(); });
adet.addEventListener('input', mesajYaz);
yer.addEventListener('change', mesajYaz);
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
const secili = radyolar.find(r => r.checked);
if (secili) { sahneKur(secili.value); deri.value = secili.value; }
mesajYaz();
