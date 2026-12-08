// The projection is searched for eleven approximately equally spaced grid lines.
(function (root) {
  function findAxis(values) {
    const n = values.length;
    let best = null;
    for (let step = Math.max(4, Math.floor(n * .025)); step <= (n - 1) / 10; step += 0.5) {
      for (let start = 0; start + 10 * step < n; start += 1) {
        let score = 0, weakest = 1;
        for (let i = 0; i <= 10; i++) {
          const pos = Math.round(start + i * step);
          let peak = 0;
          for (let d = -1; d <= 1; d++) peak = Math.max(peak, values[Math.max(0, Math.min(n - 1, pos + d))]);
          score += peak; weakest = Math.min(weakest, peak);
        }
        score = score / 11 + weakest * .5;
        if (!best || score > best.score) best = { start, end: start + 10 * step, score, weakest };
      }
    }
    return best && best.weakest >= .07 ? best : null;
  }
  function findGrid(data, width, height) {
    const x = new Float32Array(width), y = new Float32Array(height);
    for (let row = 0; row < height; row++) for (let col = 0; col < width; col++) {
      const p = (row * width + col) * 4, alpha = data[p + 3] / 255;
      const light = (data[p] * .299 + data[p + 1] * .587 + data[p + 2] * .114) * alpha + 255 * (1 - alpha);
      if (light < 150) { x[col] += 1 / height; y[row] += 1 / width; }
    }
    const horizontal = findAxis(x), vertical = findAxis(y);
    if (!horizontal || !vertical) return null;
    return { x1: horizontal.start / width, x2: horizontal.end / width, y1: vertical.start / height, y2: vertical.end / height };
  }
  function readCells(data, width, height, box, sensitivity) {
    const result = [];
    for (let row = 0; row < 10; row++) for (let col = 0; col < 10; col++) {
      let dark = 0, total = 0;
      // Allow a little more room for thick or slightly misaligned grid lines.
      const x0 = Math.max(0, Math.ceil((box.x1 + (box.x2-box.x1)*(col+.25)/10)*width));
      const x1 = Math.min(width, Math.floor((box.x1 + (box.x2-box.x1)*(col+.75)/10)*width));
      const y0 = Math.max(0, Math.ceil((box.y1 + (box.y2-box.y1)*(row+.25)/10)*height));
      const y1 = Math.min(height, Math.floor((box.y1 + (box.y2-box.y1)*(row+.75)/10)*height));
      for (let y = y0; y < y1; y++) for (let x = x0; x < x1; x++) {
        const p = (y * width + x) * 4, a = data[p+3]/255;
        // Higher sensitivity also includes lighter pencil marks, not just smaller marks.
        if ((data[p]*.299+data[p+1]*.587+data[p+2]*.114)*a+255*(1-a) < 100 + 2*sensitivity) dark++;
        total++;
      }
      result.push(total > 0 && dark / total >= (41-sensitivity)/100);
    }
    return result;
  }
  root.GridDetection = { findGrid, readCells };
})(typeof globalThis === 'undefined' ? this : globalThis);
