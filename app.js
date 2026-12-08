const grid = document.querySelector('#grid'), img = document.querySelector('#image');
const canvas = document.querySelector('#canvas'), ctx = canvas.getContext('2d', { willReadFrequently: true });
const overlay = document.querySelector('#overlay'), overlayCtx = overlay.getContext('2d');
const status = document.querySelector('#status');
const detectButton = document.querySelector('#detect');
const undoButton = document.createElement('button');
undoButton.type = 'button';
undoButton.className = 'secondary';
undoButton.textContent = '読み取り前に戻す';
undoButton.disabled = true;
detectButton.insertAdjacentElement('afterend', undoButton);
document.querySelector('#sensitivity').value = '10';
document.querySelector('#sensitivityValue').textContent = '10';
let cells = Array(100).fill(false), imageUrl = '', box = null, startPoint = null, previousCells = null;
let originalUrl = '', cropMode = false, cropBox = null, savedBox = null, loadVersion = 0;
const cropControls = document.createElement('div');
cropControls.className = 'actions crop-controls';
const cropHint = document.createElement('span');
cropHint.className = 'crop-controls-hint';
cropHint.textContent = '画像をなぞって範囲を選択';
cropControls.appendChild(cropHint);
const cropStyles = document.createElement('style');
cropStyles.textContent = 'html.crop-active,html.crop-active body{overscroll-behavior:none}.crop-controls-hint{display:none}.crop-controls.is-cropping{position:fixed;z-index:100;bottom:0;left:0;right:0;margin:0;padding:12px 16px calc(12px + env(safe-area-inset-bottom));background:white;box-shadow:0 -3px 18px #173b4840;justify-content:center;align-items:center}.crop-controls.is-cropping .crop-controls-hint{display:block;width:100%;text-align:center;font-size:.85rem;color:#172b3b}.crop-controls.is-cropping button{min-height:44px}.crop-controls.is-cropping button:last-child{display:none}';
document.head.appendChild(cropStyles);
const cropButton = document.createElement('button');
const applyCrop = document.createElement('button');
const resetCrop = document.createElement('button');
for (const button of [cropButton, applyCrop, resetCrop]) { button.type = 'button'; button.className = 'secondary'; button.disabled = true; cropControls.appendChild(button); }
cropButton.textContent = '写真をトリミング';
applyCrop.textContent = '切り抜きを適用';
resetCrop.textContent = '元の写真に戻す';
document.querySelector('#file').insertAdjacentElement('afterend', cropControls);

function render() {
  grid.innerHTML = '';
  cells.forEach((on, i) => {
    const b = document.createElement('button');
    b.type = 'button'; b.className = 'cell' + (on ? ' on' : '');
    b.setAttribute('aria-label', `${Math.floor(i / 10) + 1}行 ${i % 10 + 1}列 ${on ? '陽性' : '陰性'}`);
    b.setAttribute('aria-pressed', on);
    b.onclick = () => { cells[i] = !cells[i]; render(); };
    grid.appendChild(b);
  });
  document.querySelector('#count').textContent = `${cells.filter(Boolean).length} / 100`;
}
function getPixels() {
  const scale = Math.min(1, 800 / Math.max(img.naturalWidth, img.naturalHeight));
  canvas.width = Math.max(1, Math.round(img.naturalWidth * scale));
  canvas.height = Math.max(1, Math.round(img.naturalHeight * scale));
  ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
  return ctx.getImageData(0, 0, canvas.width, canvas.height);
}
function drawOverlay() {
  if (!img.naturalWidth) return;
  const scale = Math.min(1, 1200 / Math.max(img.naturalWidth, img.naturalHeight));
  overlay.width = Math.max(1, Math.round(img.naturalWidth * scale));
  overlay.height = Math.max(1, Math.round(img.naturalHeight * scale));
  overlayCtx.clearRect(0, 0, overlay.width, overlay.height);
  const selected = cropMode ? cropBox : box;
  if (!selected) return;
  const x = selected.x1 * overlay.width, y = selected.y1 * overlay.height;
  const w = (selected.x2-selected.x1) * overlay.width, h = (selected.y2-selected.y1) * overlay.height;
  overlayCtx.strokeStyle = '#008cff'; overlayCtx.lineWidth = Math.max(2, overlay.width / 400);
  if (cropMode) {
    overlayCtx.fillStyle = 'rgba(0,0,0,.45)';
    overlayCtx.fillRect(0,0,overlay.width,y); overlayCtx.fillRect(0,y+h,overlay.width,overlay.height-y-h);
    overlayCtx.fillRect(0,y,x,h); overlayCtx.fillRect(x+w,y,overlay.width-x-w,h);
    overlayCtx.strokeRect(x,y,w,h);
    return;
  }
  for (let i = 0; i <= 10; i++) {
    overlayCtx.beginPath(); overlayCtx.moveTo(x + w*i/10, y); overlayCtx.lineTo(x + w*i/10, y+h); overlayCtx.stroke();
    overlayCtx.beginPath(); overlayCtx.moveTo(x, y + h*i/10); overlayCtx.lineTo(x+w, y + h*i/10); overlayCtx.stroke();
  }
}
function point(e) {
  const rect = overlay.getBoundingClientRect();
  return { x: Math.max(0, Math.min(1, (e.clientX-rect.left)/rect.width)), y: Math.max(0, Math.min(1, (e.clientY-rect.top)/rect.height)) };
}
// iOS and embedded browsers can still initiate scrolling for a downward swipe.
// Block the default touch gesture only when it began on the image in crop mode.
let cropTouchId = null;
overlay.addEventListener('touchstart', e => {
  if (cropMode && cropTouchId === null && e.changedTouches.length === 1) cropTouchId = e.changedTouches[0].identifier;
}, { passive: true });
document.addEventListener('touchmove', e => {
  if (cropTouchId !== null && Array.from(e.changedTouches).some(t => t.identifier === cropTouchId) && e.cancelable) e.preventDefault();
}, { passive: false, capture: true });
function endCropTouch(e) {
  if (cropTouchId !== null && Array.from(e.changedTouches).some(t => t.identifier === cropTouchId)) cropTouchId = null;
}
document.addEventListener('touchend', endCropTouch, true);
document.addEventListener('touchcancel', endCropTouch, true);
overlay.onpointerdown = e => { if (!img.naturalWidth) return; if (cropMode) e.preventDefault(); startPoint = point(e); overlay.setPointerCapture(e.pointerId); };
overlay.onpointermove = e => {
  if (!startPoint) return;
  if (cropMode) e.preventDefault();
  const p = point(e); const selection = {x1:Math.min(startPoint.x,p.x), x2:Math.max(startPoint.x,p.x), y1:Math.min(startPoint.y,p.y), y2:Math.max(startPoint.y,p.y)}; if (cropMode) cropBox = selection; else box = selection; drawOverlay();
};
overlay.onpointerup = e => {
  if (!startPoint) return;
  const p = point(e); const selection = {x1:Math.min(startPoint.x,p.x), x2:Math.max(startPoint.x,p.x), y1:Math.min(startPoint.y,p.y), y2:Math.max(startPoint.y,p.y)}; startPoint = null;
  if (cropMode) {
    cropBox = selection.x2-selection.x1 >= .05 && selection.y2-selection.y1 >= .05 ? selection : null;
    applyCrop.disabled = !cropBox;
    status.textContent = cropBox ? '青い枠が残す範囲です。「切り抜きを適用」を押してください。' : '範囲が小さすぎます。写真上をなぞって、残す範囲を指定してください。';
    drawOverlay(); return;
  }
  box = selection;
  if (box.x2-box.x1 < .05 || box.y2-box.y1 < .05) { box = null; status.textContent = '範囲が小さすぎます。格子の左上から右下までなぞってください。'; }
  else status.textContent = '指定した青い線が格子に合っているか確認し、読み取りボタンを押してください。';
  document.querySelector('#detect').disabled = !box; drawOverlay();
};
overlay.onpointercancel = () => { startPoint = null; if (cropMode) { cropBox = null; applyCrop.disabled = true; status.textContent = '切り抜く範囲をもう一度指定してください。'; } else { box = null; detectButton.disabled = true; status.textContent = '格子の範囲をもう一度指定してください。'; } drawOverlay(); };
function loadImage(url, label) {
  const version = ++loadVersion;
  box = null; detectButton.disabled = true; cropButton.disabled = true; applyCrop.disabled = true; resetCrop.disabled = true;
  img.onload = () => {
    if (version !== loadVersion) return;
    img.style.display = 'block'; img.parentElement.style.minHeight = '0'; document.querySelector('#placeholder').style.display = 'none';
    const pixels = getPixels(); box = GridDetection.findGrid(pixels.data, pixels.width, pixels.height);
    status.textContent = label + (box ? '格子の候補を青い線で表示しています。位置を確認し、ずれていれば画像上で範囲を指定してください。' : '格子を検出できませんでした。画像上で格子の左上から右下までなぞって指定してください。');
    detectButton.disabled = !box; cropButton.disabled = false; resetCrop.disabled = imageUrl === originalUrl; drawOverlay();
  };
  img.onerror = () => { if (version !== loadVersion) return; box = null; img.removeAttribute('src'); img.style.display = 'none'; document.querySelector('#placeholder').style.display = 'block'; detectButton.disabled = true; cropButton.disabled = true; status.textContent = '画像を読み込めませんでした。別の画像を選んでください。'; };
  img.src = url;
}
cropButton.onclick = () => {
  if (cropMode) {
    cropMode = false; cropTouchId = null; document.documentElement.classList.remove('crop-active'); cropControls.classList.remove('is-cropping'); box = savedBox; cropBox = null; cropButton.textContent = '写真をトリミング'; applyCrop.disabled = true; resetCrop.disabled = imageUrl === originalUrl; detectButton.disabled = !box; status.textContent = 'トリミングを取り消しました。'; drawOverlay(); return;
  }
  savedBox = box; cropMode = true; document.documentElement.classList.add('crop-active'); cropControls.classList.add('is-cropping'); cropBox = null; cropButton.textContent = 'トリミングをやめる'; applyCrop.disabled = true; resetCrop.disabled = true; detectButton.disabled = true;
  status.textContent = '写真上で残したい範囲の左上から右下へ、指またはマウスでなぞってください。'; drawOverlay();
  overlay.scrollIntoView({ block: 'center' });
};
applyCrop.onclick = () => {
  if (!cropBox || !cropMode) return;
  const selection = cropBox, source = imageUrl, version = loadVersion;
  const x = Math.floor(selection.x1 * img.naturalWidth), y = Math.floor(selection.y1 * img.naturalHeight);
  const w = Math.max(1, Math.round((selection.x2 - selection.x1) * img.naturalWidth));
  const h = Math.max(1, Math.round((selection.y2 - selection.y1) * img.naturalHeight));
  const cropCanvas = document.createElement('canvas'); cropCanvas.width = w; cropCanvas.height = h;
  cropCanvas.getContext('2d').drawImage(img, x, y, w, h, 0, 0, w, h);
  applyCrop.disabled = true; cropButton.disabled = true;
  cropCanvas.toBlob(blob => {
    if (version !== loadVersion || source !== imageUrl) return;
    if (!blob) { cropButton.disabled = false; applyCrop.disabled = false; status.textContent = '切り抜けませんでした。もう一度お試しください。'; return; }
    if (imageUrl !== originalUrl) URL.revokeObjectURL(imageUrl);
    imageUrl = URL.createObjectURL(blob); cropMode = false; cropTouchId = null; document.documentElement.classList.remove('crop-active'); cropControls.classList.remove('is-cropping'); cropBox = null; cropButton.textContent = '写真をトリミング';
    loadImage(imageUrl, '写真を切り抜きました。');
  }, 'image/png');
};
resetCrop.onclick = () => {
  if (!originalUrl || imageUrl === originalUrl) return;
  URL.revokeObjectURL(imageUrl); imageUrl = originalUrl; cropMode = false; cropBox = null; cropButton.textContent = '写真をトリミング'; loadImage(imageUrl, '元の写真に戻しました。');
};
document.querySelector('#file').onchange = e => {
  const file = e.target.files[0]; if (!file) return;
  // Clearing the file input lets the same file be selected again after a retry.
  e.target.value = '';
  if (imageUrl && imageUrl !== originalUrl) URL.revokeObjectURL(imageUrl);
  if (originalUrl) URL.revokeObjectURL(originalUrl);
  originalUrl = URL.createObjectURL(file); imageUrl = originalUrl; cropMode = false; cropTouchId = null; document.documentElement.classList.remove('crop-active'); cropControls.classList.remove('is-cropping'); cropBox = null; cropButton.textContent = '写真をトリミング';
  detectButton.textContent = '読み取る';
  loadImage(imageUrl, `選択した画像：${file.name}。`);
};
document.querySelector('#sensitivity').oninput = e => {
  document.querySelector('#sensitivityValue').textContent = e.target.value;
  if (box) status.textContent = '感度を変更しました。読み取りボタンを押すと、新しい感度で結果を更新します。';
};
detectButton.onclick = () => {
  if (!box) return;
  const pixels = getPixels();
  const sensitivity = Number(document.querySelector('#sensitivity').value);
  const result = GridDetection.readCells(pixels.data, pixels.width, pixels.height, box, sensitivity);
  previousCells = cells.slice();
  undoButton.disabled = false;
  cells = result; render();
  detectButton.textContent = '読み取る';
  status.textContent = `感度 ${sensitivity} で読み取りました（陽性 ${cells.filter(Boolean).length} マス）。直前の結果には「読み取り前に戻す」で戻せます。`;
};
undoButton.onclick = () => {
  if (!previousCells) return;
  cells = previousCells; previousCells = null; undoButton.disabled = true; render();
  status.textContent = '読み取り前の結果に戻しました。';
};
document.querySelector('#clear').onclick = () => {
  const hadCells = cells.some(Boolean);
  cells.fill(false);
  render();
  status.textContent = hadCells ? '結果の塗りつぶしをすべて消しました。' : '消す塗りつぶしはありません。';
};
const exportPanel = document.createElement('section');
exportPanel.hidden = true;
exportPanel.className = 'notice';
exportPanel.style.marginTop = '18px';
const exportTitle = document.createElement('h2');
exportTitle.textContent = '保存する画像';
const exportHelp = document.createElement('p');
exportHelp.textContent = '「画像を共有・保存」から写真やファイルに保存できます。うまくいかない場合は、下の画像を長押しして保存してください。';
const exportImage = document.createElement('img');
exportImage.alt = '保存用の10×10の記録画像';
exportImage.style.cssText = 'display:block;width:100%;max-width:420px;height:auto;background:white;';
const exportActions = document.createElement('div');
exportActions.className = 'actions';
const shareButton = document.createElement('button');
shareButton.type = 'button';
shareButton.textContent = '画像を共有・保存';
const downloadLink = document.createElement('a');
downloadLink.textContent = 'PNGをダウンロード';
downloadLink.style.cssText = 'display:inline-block;padding:11px 14px;color:#164b50;background:#e6f0f0;border-radius:8px;font-weight:700;';
exportActions.append(shareButton, downloadLink);
exportPanel.append(exportTitle, exportHelp, exportImage, exportActions);
document.querySelector('#download').parentElement.insertAdjacentElement('afterend', exportPanel);
let exportFile = null;
shareButton.onclick = async () => {
  if (!exportFile || !navigator.share) return;
  try { await navigator.share({ files: [exportFile] }); }
  catch (error) {
    if (error.name !== 'AbortError') exportHelp.textContent = '共有画面を開けませんでした。画像を長押しするか、「PNGをダウンロード」を押して保存してください。';
  }
};
document.querySelector('#download').onclick = () => {
  canvas.width = 800; canvas.height = 880; ctx.fillStyle = '#fff'; ctx.fillRect(0,0,800,880);
  ctx.fillStyle = '#173b48'; ctx.font = 'bold 28px sans-serif'; ctx.fillText(document.querySelector('#kind').value+'　10×10 記録',30,48);
  const size=72, ox=40, oy=100;
  cells.forEach((on,i) => { if (on) { ctx.fillStyle='#172c2a'; ctx.fillRect(ox+(i%10)*size,oy+Math.floor(i/10)*size,size,size); } });
  ctx.strokeStyle='#000';
  for (let i=0;i<=10;i++) { ctx.lineWidth=i%2===0?7:3; ctx.beginPath(); ctx.moveTo(ox+i*size,oy); ctx.lineTo(ox+i*size,oy+10*size); ctx.stroke(); ctx.beginPath(); ctx.moveTo(ox,oy+i*size); ctx.lineTo(ox+10*size,oy+i*size); ctx.stroke(); }
  const dataUrl = canvas.toDataURL('image/png');
  const filename = document.querySelector('#kind').value + '-10x10.png';
  const bytes = Uint8Array.from(atob(dataUrl.split(',')[1]), char => char.charCodeAt(0));
  exportFile = new File([bytes], filename, { type: 'image/png' });
  exportImage.src = dataUrl;
  downloadLink.href = dataUrl;
  downloadLink.download = filename;
  shareButton.hidden = !(navigator.share && navigator.canShare && navigator.canShare({ files: [exportFile] }));
  exportHelp.textContent = shareButton.hidden ? '下の画像を長押しするか、「PNGをダウンロード」を押して保存してください。' : '「画像を共有・保存」から写真やファイルに保存できます。うまくいかない場合は、下の画像を長押しして保存してください。';
  exportPanel.hidden = false;
  exportPanel.scrollIntoView({ behavior: 'smooth', block: 'start' });
};
render();
