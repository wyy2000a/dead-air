// Touch build only. The desktop renderer and its asset pipeline are unchanged.
(() => {
  'use strict';
  if (!window.Mobile || !Mobile.enabled) return;

  // The source atlas stores one 2D rectangle for every layer of a volume,
  // including all the empty space around each pose. Pack the occupied span
  // of each row instead. Keep both original RGBA8 texels, including normals.
  // Index layout: frame -> layer bounds -> row bounds -> two texel arrays.
  const W = 2048, PAGE = W * W, MB = 1024 * 1024;
  // 242 MiB on the GPU. Of 28 Mi texels, 26 Mi hold the current map and
  // boss (peak 23.6 Mi). Two independent 1 Mi slots hold changing outfits.
  const VOLUME = 7 * PAGE, ROWS = 2 * MB, SLICES = 128 * 1024;
  const WEAR = [MB, 128 * 1024, 16 * 1024];
  const STATIC = [VOLUME, ROWS, SLICES].map((n, i) => n - 2 * WEAR[i]);
  const mobileAtlas = new WeakMap();
  const largeAsset = () => new Error(Mobile.en ? 'Model data exceeds the mobile atlas capacity.' : '模型数据超出移动端图集容量。');

  function texture(gl, rows, type, array = false) {
    const target = array ? gl.TEXTURE_2D_ARRAY : gl.TEXTURE_2D;
    const t = gl.createTexture();
    gl.bindTexture(target, t);
    if (array) gl.texStorage3D(target, 1, type, W, W, rows / PAGE);
    else gl.texStorage2D(target, 1, type, W, rows / W);
    gl.texParameteri(target, gl.TEXTURE_MIN_FILTER, gl.NEAREST);
    gl.texParameteri(target, gl.TEXTURE_MAG_FILTER, gl.NEAREST);
    return t;
  }

  // Fixed-size upload buffers keep CPU memory independent of map size.
  // Checkpoints are aligned to a complete texture row so switching a map,
  // boss, or outfit never overwrites a preceding frame's last texels.
  class Stream {
    constructor(gl, textures, start, end, words, rowCount) {
      this.gl = gl;
      this.textures = textures;
      this.words = words;
      this.end = end;
      this.data = textures.map(() => new Uint32Array(W * words * rowCount));
      this.capacity = W * rowCount;
      this.rewind(start);
    }
    rewind(at) { this.pos = at; this.used = 0; }
    get next() { return this.pos + this.used; }
    flush() {
      if (!this.used) return;
      const gl = this.gl, count = Math.ceil(this.used / W) * W;
      if (this.pos + count > this.end) throw largeAsset();
      for (let i = 0; i < this.textures.length; ++i) {
        if (this.words === 1) {
          const t = gl.TEXTURE_2D_ARRAY, bytes = new Uint8Array(this.data[i].buffer);
          gl.bindTexture(t, this.textures[i]);
          for (let d = 0; d < count;) {
            const at = this.pos + d, y = at % PAGE, n = Math.min(PAGE - y, count - d);
            gl.texSubImage3D(t, 0, 0, y / W, Math.floor(at / PAGE), W, n / W, 1, gl.RGBA, gl.UNSIGNED_BYTE, bytes, d * 4);
            d += n;
          }
        } else {
          gl.bindTexture(gl.TEXTURE_2D, this.textures[i]);
          gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, this.pos / W, W, count / W, this.words === 2 ? gl.RG_INTEGER : gl.RGBA_INTEGER, gl.UNSIGNED_INT, this.data[i]);
        }
      }
      this.rewind(this.pos + count);
    }
    write(x, y, width, depth) {
      const i = this.words * this.used++, buf = this.data[0];
      buf[i] = x; buf[i + 1] = y;
      if (this.words === 4) { buf[i + 2] = width; buf[i + 3] = depth; }
      if (this.used === this.capacity) this.flush();
    }
    copy(a, b, start, count) {
      while (count > 0) {
        const n = Math.min(this.capacity - this.used, count);
        this.data[0].set(a.subarray(start, start + n), this.used);
        this.data[1].set(b.subarray(start, start + n), this.used);
        start += n; count -= n; this.used += n;
        if (this.used === this.capacity) this.flush();
      }
    }
  }

  // Let the original voxel shader preparation compute all surface data.
  // A one-column scratch atlas makes its layers contiguous in memory.
  const scratch = new Atlas();
  const addFrame = Atlas.prototype.add;
  scratch._alloc = function (w, d, h) {
    const n = w * d * h * 4;
    let p = this.pages[0];
    if (!p || p.a.length < n) {
      p = this.pages[0] = {a: new Uint8Array(n), b: new Uint8Array(n)};
      p.A = new Uint32Array(p.a.buffer); p.B = new Uint32Array(p.b.buffer);
    } else {
      p.a.fill(0, 0, n); p.b.fill(0, 0, n);
    }
    this.size = w;
    return {page: 0, x: 0, y: 0, cols: 1};
  };
  function pack(atlas, vol, opts) {
    const {pixels, rows, slices} = mobileAtlas.get(atlas);
    scratch.frames.length = 0;
    const f = addFrame.call(scratch, vol, opts), p = scratch.pages[0];
    const {w, d, h} = f;
    f.x = slices.next;
    f.id = atlas.frames.length;
    f.bucket = bucketOf(h);
    for (let z = 0; z < h; ++z) {
      let x0 = w, x1 = 0, y0 = d, y1 = 0;
      const rowBase = rows.next;
      for (let y = 0; y < d; ++y) {
        const off = (z * d + y) * w;
        let l = 0, r = w;
        while (l < w && !p.a[4 * (off + l) + 3]) ++l;
        if (l === w) continue;
        while (r > l && !p.a[4 * (off + r - 1) + 3]) --r;
        if (y0 === d) y0 = y;
        else while (y1 < y) { rows.write(0, 0); ++y1; }
        x0 = Math.min(x0, l); x1 = Math.max(x1, r); y1 = y + 1;
        rows.write(pixels.next, l | (r << 16));
        pixels.copy(p.A, p.B, off + l, r - l);
      }
      if (!y1) slices.write(0, 0, 0, 0);
      else slices.write(x0, y0, (x1 - x0) | ((y1 - y0) << 16), rowBase);
    }
    atlas.frames.push(f);
    return f;
  }

  function attach(atlas, slot) {
    const gl = R.gl;
    const make = (i, textures, words, height) => {
      const start = slot < 0 ? 0 : STATIC[i] + slot * WEAR[i];
      return new Stream(gl, textures, start, start + (slot < 0 ? STATIC[i] : WEAR[i]), words, height);
    };
    const pixels = make(0, [R.tA, R.tB], 1, slot < 0 ? 128 : 32);
    const rows = make(1, [R.mobileRows], 2, 8), slices = make(2, [R.mobileSlices], 4, 2);
    const streams = [pixels, rows, slices], base = streams.map(s => s.pos);
    const flush = () => streams.forEach(s => s.flush());
    const rewind = mark => streams.forEach((s, i) => s.rewind(mark[i]));
    mobileAtlas.set(atlas, {pixels, rows, slices, flush});
    if (slot < 0) {
      const markers = new Map();
      atlas.pin = function () {
        flush();
        Atlas.prototype.pin.call(this);
        markers.set(this.keep, streams.map(s => s.pos));
      };
      atlas.unpin = function () {
        Atlas.prototype.unpin.call(this);
        rewind(markers.get(this.keep));
        R.smKeep = null;
      };
    } else {
      atlas.add = function (v, opts) {
        if (!this.frames.length) rewind(base);
        return pack(this, v, opts);
      };
    }
  }

  Atlas.prototype.add = function (v, opts) {
    if (this !== Main.atlas) return addFrame.call(this, v, opts);
    if (!mobileAtlas.has(this)) {
      const gl = R.gl;
      R.tA = texture(gl, VOLUME, gl.RGBA8, true);
      R.tB = texture(gl, VOLUME, gl.RGBA8, true);
      R.mobileRows = texture(gl, ROWS, gl.RG32UI);
      R.mobileSlices = texture(gl, SLICES, gl.RGBA32UI);
      if (gl.getError() !== gl.NO_ERROR) throw largeAsset();
      R.layers = VOLUME / PAGE;
      attach(this, -1);
    }
    return pack(this, v, opts);
  };
  Renderer.prototype.setAtlas = Renderer.prototype.upPages = function (a) {
    mobileAtlas.get(a).flush();
    scratch.pages.length = 0;
  };
  const initWear = Wear.init, makeWear = Wear.make;
  let displayedSlot = 0;
  Wear.init = function (atlas) {
    initWear.call(this, atlas);
    this.at.forEach((o, i) => attach(o.a, i));
  };
  Wear.make = function* (...args) {
    // When another equip action interrupts a job, reuse the unfinished slot.
    // The visible outfit must stay intact until all its replacements upload.
    this.buf = displayedSlot;
    yield* makeWear.apply(this, args);
    mobileAtlas.get(this.at[this.buf].a).flush();
    displayedSlot = this.buf;
  };

  // Crop each slice before rasterization, preserving the original local
  // coordinates used by lighting, snow, hit flashes and dissolve patterns.
  // ANGLE/D3D11 cannot reliably translate discard in a non-void helper
  // when the depth-only shader is specialized at the first draw.
  const lookup = `
    uniform highp usampler2D uRows;
    ivec3 packedCoord(ivec2 t) {
      if (t.y < vS.y || t.y >= vS.z) return ivec3(-1);
      int row = vS.x + t.y;
      uvec2 info = texelFetch(uRows, ivec2(row & 2047, row >> 11), 0).rg;
      int left = int(info.y & 65535u);
      if (t.x < left || t.x >= int(info.y >> 16u)) return ivec3(-1);
      int p = int(info.x) + t.x - left;
      return ivec3(p & 2047, (p >> 11) & 2047, p >> 22);
    }
  `;
  SH.stackV = SH.stackV
    .replace('void main()', 'uniform highp usampler2D uSlices;\nvoid main()')
    .replace('vec2 uv=q*a2.xy;', `
      int idx = int(a1.y) + layer;
      uvec4 rect = texelFetch(uSlices, ivec2(idx & 2047, idx >> 11), 0);
      if (rect.z == 0u) { gl_Position=vec4(2,2,2,1); return; }
      ivec2 span = ivec2(rect.z & 65535u, rect.z >> 16u);
      vec2 uv = vec2(rect.xy) + q * vec2(span);`)
    .replace(/vS=ivec4\([^;]+;/, 'vS=ivec4(int(rect.w)-int(rect.y),int(rect.y),int(rect.y)+span.y,layer);');
  for (const k of ['stackF', 'shadowF']) {
    SH[k] = SH[k].replace('void main()', lookup + '\nvoid main()')
      .replace('ivec3(vS.xy+t,vS.z)', 'addr')
      .replace('sz-1);', 'sz-1); ivec3 addr=packedCoord(t); if(addr.x<0) discard;');
  }
  const use = Renderer.prototype._use;
  Renderer.prototype._use = function (name) {
    const u = use.call(this, name);
    if (name === 'stack' || name === 'shadow') {
      this._bind(u, 'uSlices', 6, this.mobileSlices);
      this._bind(u, 'uRows', 7, this.mobileRows);
    }
    return u;
  };

  // Gear portraits are rendered into horizontal strips. Some phones allow
  // only 4096 texels across, less than the initial list of 80 icons.
  const portraitBatch = Renderer.prototype.portraits;
  Renderer.prototype.portraits = function (list, w, h) {
    const cap = Math.max(1, Math.floor(4096 / w));
    if (list.length <= cap) return portraitBatch.call(this, list, w, h);
    const out = [];
    for (let i = 0; i < list.length; i += cap) out.push(...portraitBatch.call(this, list.slice(i, i + cap), w, h));
    return out;
  };

  // Do not render at 90/120/144 Hz just because the panel supports it.
  // Use rAF timestamps and keep the fractional remainder, never run a
  // catch-up burst after a background tab or a map transition.
  const loop = Main.loop;
  let next = 0, prevRate = 0;
  const again = t => Main.loop(t);
  document.addEventListener('visibilitychange', () => {
    next = 0;
    Main.last = performance.now();
  });
  Main.loop = function (now) {
    const rate = Game.state === 'play' || Game.state === 'camp' ? 60 : 30;
    if (rate !== prevRate) { next = 0; prevRate = rate; }
    if (document.hidden || now < next - 1) {
      requestAnimationFrame(again);
      return;
    }
    const step = 1000 / rate;
    next = now - next > step ? now + step : next + step;
    loop.call(this, now);
  };
})();
