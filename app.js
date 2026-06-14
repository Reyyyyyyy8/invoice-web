/* ============================================================
   SOBATSIGN — LOGIKA APLIKASI (app.js)
   Butuh: config.js (API_URL) + library CDN (pdf.js, pdf-lib, signature_pad)
   ============================================================ */

if (window.pdfjsLib) {
  pdfjsLib.GlobalWorkerOptions.workerSrc =
    "https://cdnjs.cloudflare.com/ajax/libs/pdf.js/3.11.174/pdf.worker.min.js";
}

const $ = (s, r=document) => r.querySelector(s);
const app = $("#app");
const configured = () => API_URL && !API_URL.includes("PASTE_URL");
let adminFile = null;

function toast(msg, type="") {
  const t = $("#toast");
  t.className = "toast show " + type;
  t.innerHTML = (type==="ok"?"✅ ":type==="err"?"���️ ":"") + msg;
  clearTimeout(t._t); t._t = setTimeout(()=>t.className="toast", 3600);
}

/* ---------- API helpers (text/plain biar lolos CORS Apps Script) ---------- */
async function apiGet(params) {
  const qs = new URLSearchParams(params).toString();
  const res = await fetch(API_URL + "?" + qs);
  return res.json();
}
async function apiPost(payload) {
  const res = await fetch(API_URL, {
    method: "POST",
    headers: { "Content-Type": "text/plain;charset=utf-8" },
    body: JSON.stringify(payload),
  });
  return res.json();
}

/* ---------- Router ---------- */
function parseHash() {
  const raw = location.hash.replace(/^#/, "");
  const [path, query] = raw.split("?");
  const params = Object.fromEntries(new URLSearchParams(query || ""));
  return { path: path || "admin", params };
}
function route() {
  const { path, params } = parseHash();
  if (path === "sign" && params.id) { $("#modeBadge").textContent = "Mode Tanda Tangan"; renderSign(params.id); }
  else { $("#modeBadge").textContent = "Admin"; renderAdmin(); }
}
window.addEventListener("hashchange", route);

/* ===========================================================
   ADMIN
   =========================================================== */
function renderAdmin() {
  app.innerHTML = `
    <section class="hero">
      <span class="kicker">Panel Admin</span>
      <h1>Kirim dokumen, dapatkan tanda tangan</h1>
      <p>Input SPK atau Invoice, generate link, lalu kirim ke customer. Mereka tinggal tanda tangan &amp; isi alamat — beres.</p>
    </section>

    ${configured() ? "" : `<div class="notice">⚙️ <b>Belum dikonfigurasi.</b> Buka file <b>index.html</b>, isi variabel <b>API_URL</b> dengan URL Web App Apps Script kamu (lihat panduan). Tombol di bawah belum akan berfungsi sebelum ini diisi.</div>`}

    <div class="card">
      <h2>Buat Dokumen Baru</h2>
      <p class="sub">Isi data di bawah lalu generate link tanda tangan.</p>
      <div class="grid2">
        <label class="fld"><span class="lab">Judul Dokumen <span>*</span></span>
          <input id="f_title" placeholder="cth: SPK Proyek Jaringan RT 05" /></label>
        <label class="fld"><span class="lab">Jenis</span>
          <select id="f_type"><option>SPK</option><option>Invoice</option><option>Surat Pernyataan</option><option>Lainnya</option></select></label>
      </div>
      <div class="fld"><span class="lab">Dokumen PDF <span>*</span></span>
        <div class="dropzone" id="dropzone">
          <div class="dz-ico">📎</div>
          <div class="dz-main">Drag &amp; drop file PDF ke sini</div>
          <div class="dz-sub">atau klik untuk pilih file dari komputer</div>
        </div>
        <input type="file" id="f_file" accept="application/pdf" hidden />
        <div class="dz-file" id="dzFile"><span class="name" id="dzName"></span><button class="rm" id="dzRemove" title="Hapus">✕</button></div>
        <div class="or-divider">atau pakai link</div>
        <input id="f_url" placeholder="https://... (link PDF / Google Drive)" />
        <span class="hint">Drag file PDF di atas, ATAU tempel link PDF di sini — pilih salah satu.</span></div>
      <div class="grid2">
        <label class="fld"><span class="lab">Nama Customer (opsional)</span>
          <input id="f_cust" placeholder="cth: Budi Santoso" /></label>
        <label class="fld"><span class="lab">Email Customer (opsional)</span>
          <input id="f_email" type="email" placeholder="customer@email.com" /></label>
      </div>
      <button class="btn btn-primary" id="genBtn">🔗 Generate Link Tanda Tangan</button>

      <div class="result" id="genResult">
        <strong>✅ Link berhasil dibuat!</strong>
        <div class="hint">Kirim link ini ke customer untuk ditandatangani:</div>
        <div class="linkrow">
          <input id="genLink" readonly />
          <button class="btn btn-blue small" id="copyBtn">Salin</button>
        </div>
        <div class="share">
          <a class="btn btn-ghost small" id="waBtn" target="_blank">�� Kirim via WhatsApp</a>
          <a class="btn btn-ghost small" id="openBtn" target="_blank">↗ Buka link</a>
        </div>
      </div>
    </div>

    <div class="card" style="margin-top:22px">
      <h2>Riwayat Dokumen</h2>
      <p class="sub">Status tanda tangan setiap dokumen yang kamu kirim.</p>
      <div id="listBox"><div class="center-state"><div class="spinner" style="margin:0 auto"></div></div></div>
    </div>
  `;

  $("#genBtn").onclick = handleGenerate;
  $("#copyBtn").onclick = () => { const i=$("#genLink"); i.select(); navigator.clipboard.writeText(i.value); toast("Link disalin!","ok"); };
  setupDropzone();
  loadList();
}

function setupDropzone(){
  const dz=$("#dropzone"), input=$("#f_file");
  if(!dz) return;
  dz.onclick=()=>input.click();
  input.onchange=()=>{ if(input.files[0]) setAdminFile(input.files[0]); };
  ["dragenter","dragover"].forEach(ev=>dz.addEventListener(ev,e=>{e.preventDefault();dz.classList.add("drag");}));
  ["dragleave","drop"].forEach(ev=>dz.addEventListener(ev,e=>{e.preventDefault();dz.classList.remove("drag");}));
  dz.addEventListener("drop",e=>{ const f=e.dataTransfer.files[0]; if(f) setAdminFile(f); });
  $("#dzRemove").onclick=(e)=>{ e.stopPropagation(); clearAdminFile(); };
}
function setAdminFile(f){
  if(f.type!=="application/pdf"){ toast("File harus berupa PDF.","err"); return; }
  if(f.size>15*1024*1024){ toast("Ukuran file maksimal 15MB.","err"); return; }
  adminFile=f;
  $("#dzName").textContent="📄 "+f.name+"  ("+(f.size/1048576).toFixed(2)+" MB)";
  $("#dzFile").classList.add("show");
  $("#dropzone").style.display="none";
  $("#f_url").value="";
}
function clearAdminFile(){ adminFile=null; const fi=$("#f_file"); if(fi)fi.value=""; const df=$("#dzFile"); if(df)df.classList.remove("show"); const dz=$("#dropzone"); if(dz)dz.style.display=""; }
function fileToBase64(file){ return new Promise((res,rej)=>{ const r=new FileReader(); r.onload=()=>res(r.result.split(",")[1]); r.onerror=rej; r.readAsDataURL(file); }); }

async function handleGenerate() {
  const title = $("#f_title").value.trim();
  const url = $("#f_url").value.trim();
  if (!title) return toast("Judul dokumen wajib diisi.","err");
  if (!url && !adminFile) return toast("Tambahkan file PDF (drag & drop) atau tempel URL dokumen.","err");
  if (!configured()) return toast("API_URL belum dikonfigurasi.","err");
  const btn = $("#genBtn"); const old = btn.innerHTML;
  btn.disabled = true; btn.innerHTML = '<span class="spinner"></span> Memproses...';
  try {
    const cemail = $("#f_email").value.trim();
    const payload = { action:"create", title, type:$("#f_type").value,
      docUrl:url, customerName:$("#f_cust").value.trim(), customerEmail:cemail,
      baseUrl: location.origin + location.pathname };
    if (adminFile) { payload.fileData = await fileToBase64(adminFile); payload.fileName = adminFile.name; payload.docUrl = ""; }
    const r = await apiPost(payload);
    if (!r.ok) throw new Error(r.error||"Gagal membuat dokumen");
    const link = location.origin + location.pathname + "#sign?id=" + r.docId;
    $("#genLink").value = link;
    $("#waBtn").href = "https://wa.me/?text=" + encodeURIComponent(`Halo, mohon tanda tangani dokumen "${title}" berikut: ${link}`);
    $("#openBtn").href = link;
    $("#genResult").classList.add("show");
    toast(cemail ? "Link dibuat & dokumen (kosong) terkirim ke email customer!" : "Link tanda tangan berhasil dibuat!","ok");
    ["f_title","f_url","f_cust","f_email"].forEach(id=>$("#"+id).value="");
    clearAdminFile();
    loadList();
  } catch(e){ toast(e.message,"err"); }
  finally { btn.disabled=false; btn.innerHTML=old; }
}

async function loadList() {
  const box = $("#listBox");
  if (!configured()) { box.innerHTML = '<div class="empty">Konfigurasikan API_URL untuk melihat riwayat.</div>'; return; }
  try {
    const r = await apiGet({ action:"list" });
    const rows = (r.docs||[]);
    if (!rows.length) { box.innerHTML = '<div class="empty">Belum ada dokumen. Buat yang pertama di atas 👆</div>'; return; }
    box.innerHTML = `<table><thead><tr><th>Dokumen</th><th>Customer</th><th>Status</th><th>Alamat (KTP)</th><th>Tanggal TTD</th><th></th></tr></thead><tbody>${
      rows.reverse().map(d=>`<tr>
        <td><strong>${esc(d.title)}</strong><br><span class="hint">${esc(d.type||"")}</span></td>
        <td>${esc(d.signerName||d.customerName||"-")}</td>
        <td><span class="status ${d.status==="Signed"?"signed":"pending"}">${d.status==="Signed"?"Ditandatangani":"Menunggu"}</span></td>
        <td style="max-width:220px;font-size:13px">${esc(d.address||"-")}</td>
        <td class="hint">${d.signedAt?fmt(d.signedAt):"-"}</td>
        <td>${d.signedUrl?`<a class="link" href="${d.signedUrl}" target="_blank">PDF ↗</a>`:`<a class="link" href="#sign?id=${d.docId}" target="_blank">Link ↗</a>`}</td>
      </tr>`).join("")
    }</tbody></table>`;
  } catch(e){ box.innerHTML = `<div class="empty">Gagal memuat: ${esc(e.message)}</div>`; }
}

/* ===========================================================
   HALAMAN TANDA TANGAN (CUSTOMER)
   =========================================================== */
let sigPad = null, currentDoc = null, pdfBytes = null;
let pdfPages = [], sigOverlay = null, _sig = null;

async function renderSign(docId) {
  app.innerHTML = `<div class="card"><div class="center-state"><div class="spinner" style="margin:0 auto 14px"></div>Memuat dokumen...</div></div>`;
  if (!configured()) { app.innerHTML = `<div class="card"><div class="empty">Aplikasi belum dikonfigurasi (API_URL kosong).</div></div>`; return; }
  try {
    const r = await apiGet({ action:"get", id:docId });
    if (!r.ok) throw new Error(r.error||"Dokumen tidak ditemukan");
    currentDoc = r.doc;
    if (currentDoc.status === "Signed") { renderAlreadySigned(); return; }
    pdfBytes = base64ToBytes(r.pdf);
    drawSignUI();
  } catch(e){
    app.innerHTML = `<div class="card"><div class="empty">⚠️ ${esc(e.message)}</div></div>`;
  }
}

function drawSignUI() {
  app.innerHTML = `
    <section class="hero" style="margin:14px 0 26px">
      <span class="kicker">${esc(currentDoc.type||"Dokumen")}</span>
      <h1 style="font-size:clamp(24px,4vw,36px)">${esc(currentDoc.title)}</h1>
      <p>Silakan periksa dokumen, lalu tanda tangani dan isi alamat sesuai KTP kamu.</p>
    </section>
    <div class="sign-wrap">
      <div class="card">
        <h2>📄 Dokumen</h2>
        <p class="sub">Periksa isi dokumen sebelum menandatangani.</p>
        <div class="pdfbox" id="pdfbox"><div class="center-state"><div class="spinner" style="margin:0 auto"></div></div></div>
      </div>
      <div class="card">
        <h2>✍️ Tanda Tangan &amp; Data</h2>
        <p class="sub">Isi semua kolom di bawah ini.</p>
        <label class="fld"><span class="lab">Nama Lengkap <span>*</span></span>
          <input id="s_name" placeholder="Sesuai KTP" /></label>
        <label class="fld"><span class="lab">Alamat sesuai KTP <span>*</span></span>
          <textarea id="s_addr" placeholder="Tulis alamat lengkap sesuai KTP"></textarea></label>
        <span class="lab" style="font-size:13px;font-weight:600;margin-bottom:7px;display:block;color:#cbd3e1">Tanda Tangan <span style="color:var(--orange-2)">*</span></span>
        <div class="sigpad-wrap">
          <canvas id="sigpad"></canvas>
          <div class="sigpad-line"></div>
          <div class="sigpad-ph" id="sigph">Coret tanda tangan kamu di sini ✍️</div>
        </div>
        <div style="display:flex;gap:8px;margin:10px 0 8px">
          <button class="btn btn-ghost small" id="clearSig">🗑 Hapus</button>
        </div>
        <p class="hint" style="margin:0 0 18px">📍 Setelah tanda tangan, dia muncul di atas dokumen — <b>geser</b> ke kotak TTD &amp; <b>tarik titik oranye</b> untuk atur ukuran.</p>
        <label class="check"><input type="checkbox" id="s_agree" />
          <span>Saya menyatakan bahwa data yang saya isi benar dan saya menyetujui isi dokumen ini.</span></label>
        <button class="btn btn-blue" id="submitBtn" disabled>🔒 Kirim Tanda Tangan</button>
      </div>
    </div>
  `;
  setupSignaturePad();
  renderPdfPreview();
  ["s_name","s_addr"].forEach(id=>$("#"+id).addEventListener("input", validateSign));
  $("#s_agree").addEventListener("change", validateSign);
  $("#clearSig").onclick = () => { sigPad.clear(); _sig=null; if(sigOverlay){ sigOverlay.remove(); sigOverlay=null; } $("#sigph").style.display="grid"; validateSign(); };
  $("#submitBtn").onclick = handleSubmitSign;
}

function setupSignaturePad() {
  const canvas = $("#sigpad");
  const ratio = Math.max(window.devicePixelRatio||1,1);
  const resize = () => {
    const w = canvas.offsetWidth, h = canvas.offsetHeight;
    canvas.width = w*ratio; canvas.height = h*ratio;
    canvas.getContext("2d").scale(ratio,ratio);
  };
  resize();
  sigPad = new SignaturePad(canvas, { penColor:"#0B1B4D", minWidth:1.2, maxWidth:2.6, backgroundColor:"rgba(255,255,255,0)" });
  sigPad.addEventListener("beginStroke", () => { $("#sigph").style.display="none"; });
  sigPad.addEventListener("endStroke", () => { refreshSignature(); validateSign(); });
  window.addEventListener("resize", () => { const d=sigPad.toData(); resize(); sigPad.fromData(d); });
}

async function renderPdfPreview() {
  const box = $("#pdfbox");
  try {
    const pdf = await pdfjsLib.getDocument({ data: pdfBytes.slice(0) }).promise;
    box.innerHTML = ""; pdfPages = []; sigOverlay = null;
    const cw = box.clientWidth - 28;
    for (let i=1; i<=pdf.numPages; i++){
      const page = await pdf.getPage(i);
      const base = page.getViewport({ scale: 1 });
      const scale = cw / base.width;
      const vp = page.getViewport({ scale });
      const wrap = document.createElement("div");
      wrap.className = "pdf-page"; wrap.dataset.page = i;
      wrap.style.width = vp.width + "px"; wrap.style.height = vp.height + "px";
      const c = document.createElement("canvas");
      c.width = vp.width; c.height = vp.height;
      wrap.appendChild(c); box.appendChild(wrap);
      await page.render({ canvasContext:c.getContext("2d"), viewport:vp }).promise;
      pdfPages.push({ wrap, ptW: base.width, ptH: base.height, w: vp.width, h: vp.height, num: i });
    }
    if (_sig) showOverlay();
  } catch(e){
    box.innerHTML = `<div class="empty">Tidak bisa menampilkan preview.<br><a class="link" href="${currentDoc.docUrl}" target="_blank">Buka dokumen ↗</a></div>`;
  }
}

/* Ambil tanda tangan yang sudah di-crop rapat (buang area kosong) */
function getTrimmedSignature(){
  if (!sigPad || sigPad.isEmpty()) return null;
  const data = sigPad.toData();
  let minX=Infinity,minY=Infinity,maxX=-Infinity,maxY=-Infinity;
  data.forEach(s => (s.points||[]).forEach(p => {
    minX=Math.min(minX,p.x); minY=Math.min(minY,p.y); maxX=Math.max(maxX,p.x); maxY=Math.max(maxY,p.y);
  }));
  if (!isFinite(minX)) return null;
  const pad=10; minX-=pad; minY-=pad; maxX+=pad; maxY+=pad;
  const w=Math.max(1,maxX-minX), h=Math.max(1,maxY-minY);
  const ratio=window.devicePixelRatio||1;
  const src=$("#sigpad");
  const tmp=document.createElement("canvas");
  tmp.width=Math.round(w*ratio); tmp.height=Math.round(h*ratio);
  tmp.getContext("2d").drawImage(src, minX*ratio, minY*ratio, w*ratio, h*ratio, 0, 0, w*ratio, h*ratio);
  return { dataUrl: tmp.toDataURL("image/png"), ratio: h/w };
}

function refreshSignature(){
  const t = getTrimmedSignature();
  if (!t) return;
  _sig = t;
  if (sigOverlay) updateOverlayImg();
  else if (pdfPages.length) showOverlay();
}

function updateOverlayImg(){
  if (!sigOverlay || !_sig) return;
  const img = sigOverlay.querySelector("#ovImg"); if (img) img.src=_sig.dataUrl;
  const w = sigOverlay.offsetWidth || 160;
  sigOverlay.style.height = (w*_sig.ratio) + "px";
}

function showOverlay(){
  const box=$("#pdfbox");
  if (!pdfPages.length || !_sig || sigOverlay) return;
  sigOverlay=document.createElement("div");
  sigOverlay.className="sig-overlay";
  sigOverlay.innerHTML=`<div class="sig-tag">Geser ke kotak TTD ✋</div><img id="ovImg" src="${_sig.dataUrl}"/><div class="sig-resize" id="ovResize"></div>`;
  box.appendChild(sigOverlay);
  const last=pdfPages[pdfPages.length-1];
  const w=Math.min(170, last.w*0.45), hh=w*_sig.ratio;
  sigOverlay.style.width=w+"px"; sigOverlay.style.height=hh+"px";
  sigOverlay.style.left=(last.wrap.offsetLeft + last.w - w - 24) + "px";
  sigOverlay.style.top=(last.wrap.offsetTop + last.h - hh - 30) + "px";
  initOverlayDrag();
}

function initOverlayDrag(){
  const box=$("#pdfbox");
  let mode=null, sx=0, sy=0, ox=0, oy=0, ow=0;
  const pt=(e)=>{ const r=box.getBoundingClientRect(); return { x:e.clientX-r.left+box.scrollLeft, y:e.clientY-r.top+box.scrollTop }; };
  const down=(e,resize)=>{ e.preventDefault(); mode=resize?"resize":"move"; sigOverlay.classList.add("dragging");
    const p=pt(e); sx=p.x; sy=p.y; ox=parseFloat(sigOverlay.style.left); oy=parseFloat(sigOverlay.style.top); ow=sigOverlay.offsetWidth;
    document.addEventListener("pointermove",move); document.addEventListener("pointerup",up); };
  const move=(e)=>{ const p=pt(e), dx=p.x-sx, dy=p.y-sy;
    if(mode==="move"){ sigOverlay.style.left=(ox+dx)+"px"; sigOverlay.style.top=(oy+dy)+"px"; }
    else { const nw=Math.max(40, ow+dx); sigOverlay.style.width=nw+"px"; sigOverlay.style.height=(nw*(_sig?_sig.ratio:0.4))+"px"; } };
  const up=()=>{ mode=null; if(sigOverlay) sigOverlay.classList.remove("dragging"); document.removeEventListener("pointermove",move); document.removeEventListener("pointerup",up); };
  sigOverlay.addEventListener("pointerdown",(e)=>{ if(e.target.id==="ovResize") return; down(e,false); });
  sigOverlay.querySelector("#ovResize").addEventListener("pointerdown",(e)=>{ e.stopPropagation(); down(e,true); });
}

/* Hitung posisi akhir tanda tangan dalam koordinat PDF (titik) */
function computePlacement(){
  const o=sigOverlay.getBoundingClientRect();
  const ocx=o.left+o.width/2, ocy=o.top+o.height/2;
  let best=null, nd=Infinity;
  pdfPages.forEach(pg=>{
    const r=pg.wrap.getBoundingClientRect();
    if (ocy>=r.top && ocy<=r.bottom && ocx>=r.left && ocx<=r.right) best={pg,r};
    const d=Math.abs((r.top+r.bottom)/2-ocy); if(d<nd){ nd=d; if(!best) best={pg,r}; }
  });
  if (!best){ const pg=pdfPages[pdfPages.length-1]; best={pg, r:pg.wrap.getBoundingClientRect()}; }
  const { pg, r } = best;
  const sX=pg.ptW/r.width, sY=pg.ptH/r.height;
  const wPt=o.width*sX, hPt=o.height*sY;
  const xPt=(o.left-r.left)*sX;
  const yPt=pg.ptH-((o.top-r.top)*sY)-hPt;
  return { pageIndex: pg.num-1, x:xPt, y:yPt, w:wPt, h:hPt };
}

function validateSign() {
  const ok = $("#s_name").value.trim() && $("#s_addr").value.trim() && $("#s_agree").checked && sigPad && !sigPad.isEmpty();
  $("#submitBtn").disabled = !ok;
}

async function handleSubmitSign() {
  const btn = $("#submitBtn"); const old = btn.innerHTML;
  btn.disabled = true; btn.innerHTML = '<span class="spinner"></span> Memproses tanda tangan...';
  try {
    const name = $("#s_name").value.trim();
    const addr = $("#s_addr").value.trim();
    const trimmed = _sig || getTrimmedSignature();
    const place = (sigOverlay && pdfPages.length) ? computePlacement() : null;
    const signedB64 = await stampSignature(pdfBytes, trimmed.dataUrl, name, place);
    const r = await apiPost({ action:"sign", docId:currentDoc.docId, signerName:name, address:addr, signedPdf:signedB64 });
    if (!r.ok) throw new Error(r.error||"Gagal mengirim");
    renderSuccess();
  } catch(e){ toast(e.message,"err"); btn.disabled=false; btn.innerHTML=old; }
}

/* Tempel tanda tangan ke PDF di posisi yang dipilih user (pakai pdf-lib) */
async function stampSignature(bytes, sigDataUrl, name, place) {
  const { PDFDocument, rgb, StandardFonts } = PDFLib;
  const doc = await PDFDocument.load(bytes);
  const png = await doc.embedPng(sigDataUrl);
  const font = await doc.embedFont(StandardFonts.Helvetica);
  const pages = doc.getPages();
  let page, x, y, w, h;
  if (place) {
    page = pages[place.pageIndex] || pages[pages.length-1];
    x = place.x; y = place.y; w = place.w; h = place.h;
  } else {
    page = pages[pages.length-1];
    w = 150; h = (png.height/png.width)*w;
    x = page.getSize().width - w - 50; y = 80;
  }
  page.drawImage(png, { x, y, width:w, height:h });
  const date = new Date().toLocaleDateString("id-ID",{day:"2-digit",month:"long",year:"numeric"});
  page.drawText(`${name} · ${date}`, { x, y: Math.max(4, y-9), size:6, font, color:rgb(0.32,0.32,0.32) });
  const out = await doc.save();
  return bytesToBase64(out);
}

function renderSuccess() {
  app.innerHTML = `<div class="card"><div class="success-screen">
    <div class="ico">✅</div>
    <h2>Tanda tangan terkirim!</h2>
    <p style="color:var(--muted);max-width:420px;margin:0 auto">Terima kasih. Dokumen "<strong>${esc(currentDoc.title)}</strong>" sudah berhasil ditandatangani dan dikirim. Kamu boleh menutup halaman ini.</p>
  </div></div>`;
}
function renderAlreadySigned() {
  app.innerHTML = `<div class="card"><div class="success-screen">
    <div class="ico" style="background:rgba(245,158,11,.16)">📌</div>
    <h2>Dokumen sudah ditandatangani</h2>
    <p style="color:var(--muted)">Dokumen "<strong>${esc(currentDoc.title)}</strong>" sudah selesai ditandatangani sebelumnya.</p>
  </div></div>`;
}

/* ---------- util ---------- */
function esc(s){ return String(s==null?"":s).replace(/[&<>"']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c])); }
function fmt(s){ try{ return new Date(s).toLocaleString("id-ID",{day:"2-digit",month:"short",year:"numeric",hour:"2-digit",minute:"2-digit"}); }catch(e){ return s; } }
function base64ToBytes(b64){ const bin=atob(b64); const a=new Uint8Array(bin.length); for(let i=0;i<bin.length;i++)a[i]=bin.charCodeAt(i); return a; }
function bytesToBase64(bytes){ let bin=""; const chunk=0x8000; for(let i=0;i<bytes.length;i+=chunk){ bin+=String.fromCharCode.apply(null,bytes.subarray(i,i+chunk)); } return btoa(bin); }

route();
