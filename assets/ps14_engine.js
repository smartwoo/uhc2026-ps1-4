/* ==========================================================================
   UHC 2026 · ห้องย่อย PS1.4 — Standalone Stage, Screensaver & Live Q&A Engine
   Default Theme: Official UHC 2026 Ice-Aqua & Deep Petrol Teal ("uhc-light")
   Toggleable Mode: Petrol Cinema Backdrop ("uhc-cinema")
   ========================================================================== */
(function () {
  "use strict";

  const CFG = window.UHC2026_PS14_CONFIG || {};
  const DECK = window.UHC2026_PS14_DECK;
  if (!DECK) return;

  const ASSET_VER = CFG.assetVer || "20261201ps14v2";
  const IMG_DIR = CFG.imgDir || "assets/images";
  const PROD_BASE_URL = CFG.prodBaseUrl || "https://smartwoo.github.io/uhc2026-ps1-4/";
  const QA_HASH_SLUG = CFG.qaHashSlug || "qa";
  const QA_BC_NAME = CFG.qaBcName || "uhc2026_ps14_live_qa_v1";
  const QA_MQTT_NS = CFG.qaMqttNs || "uhc2026/ps1_4/live_qa/v1";
  const MQTT_BROKERS = [
    "wss://broker.emqx.io:8084/mqtt",
    "wss://test.mosquitto.org:8081/mqtt"
  ];
  const PEER_HOST_IDS = CFG.peerHostIds || [
    "uhc2026-ps14-qa-host-1",
    "uhc2026-ps14-qa-host-2",
    "uhc2026-ps14-qa-host-3"
  ];
  const QA_TARGET_OPTIONS = CFG.qaTargets || ["วิทยากรทุกท่าน"];
  const STALE_QA_MS = 14 * 24 * 60 * 60 * 1000;
  const IDLE_HIDE_MS = 3800;
  const AMBIENT_CYCLE_MS = 14000;

  /* ---------- Pure-JS ISO/IEC 18004 QR Code SVG Generator (Versions 1..10, ECC-M) ---------- */
  const QR_ECC_M = [
    null,
    [10, 1, 16, 0, 0],
    [16, 1, 28, 0, 0],
    [26, 1, 44, 0, 0],
    [18, 2, 32, 0, 0],
    [24, 2, 43, 0, 0],
    [16, 4, 27, 0, 0],
    [18, 4, 31, 0, 0],
    [22, 2, 38, 2, 39],
    [22, 3, 36, 2, 37],
    [26, 4, 43, 1, 44]
  ];
  const QR_ALIGN = [[], [], [6, 18], [6, 22], [6, 26], [6, 30], [6, 34], [6, 22, 38], [6, 24, 42], [6, 26, 46], [6, 28, 50]];
  const GF_EXP = new Uint8Array(512);
  const GF_LOG = new Uint8Array(256);
  (function initGf() {
    let x = 1;
    for (let i = 0; i < 255; i += 1) {
      GF_EXP[i] = x;
      GF_LOG[x] = i;
      x <<= 1;
      if (x & 0x100) x ^= 0x11d;
    }
    for (let i = 255; i < 512; i += 1) GF_EXP[i] = GF_EXP[i - 255];
  })();

  function gfMul(a, b) {
    return a === 0 || b === 0 ? 0 : GF_EXP[GF_LOG[a] + GF_LOG[b]];
  }

  function rsRemainder(data, degree) {
    let poly = [1];
    for (let i = 0; i < degree; i += 1) {
      const nxt = new Array(poly.length + 1).fill(0);
      const root = GF_EXP[i];
      for (let j = 0; j < poly.length; j += 1) {
        nxt[j] ^= poly[j];
        nxt[j + 1] ^= gfMul(poly[j], root);
      }
      poly = nxt;
    }
    const rem = new Array(degree).fill(0);
    for (let i = 0; i < data.length; i += 1) {
      const factor = data[i] ^ rem[0];
      rem.shift();
      rem.push(0);
      for (let j = 0; j < degree; j += 1) rem[j] ^= gfMul(poly[j + 1], factor);
    }
    return rem;
  }

  function qrMaskBit(maskId, r, c) {
    if (maskId === 0) return (r + c) % 2 === 0;
    if (maskId === 1) return r % 2 === 0;
    if (maskId === 2) return c % 3 === 0;
    if (maskId === 3) return (r + c) % 3 === 0;
    if (maskId === 4) return (Math.floor(r / 2) + Math.floor(c / 3)) % 2 === 0;
    if (maskId === 5) return ((r * c) % 2) + ((r * c) % 3) === 0;
    if (maskId === 6) return (((r * c) % 2) + ((r * c) % 3)) % 2 === 0;
    return (((r + c) % 2) + ((r * c) % 3)) % 2 === 0;
  }

  const qrSvgCache = new Map();
  function buildQrSvg(text) {
    const key = String(text || "");
    if (qrSvgCache.has(key)) return qrSvgCache.get(key);
    const bytes = Array.from(new TextEncoder().encode(key));
    let ver = 10;
    for (let v = 1; v <= 10; v += 1) {
      const [, b1, d1, b2, d2] = QR_ECC_M[v];
      const totalData = b1 * d1 + b2 * d2;
      const lenBits = v <= 9 ? 8 : 16;
      if (4 + lenBits + bytes.length * 8 <= totalData * 8) {
        ver = v;
        break;
      }
    }
    const [ecCw, b1, d1, b2, d2] = QR_ECC_M[ver];
    const totalData = b1 * d1 + b2 * d2;
    const bits = [];
    const pushBits = (val, n) => {
      for (let i = n - 1; i >= 0; i -= 1) bits.push((val >>> i) & 1);
    };
    pushBits(0b0100, 4);
    pushBits(bytes.length, ver <= 9 ? 8 : 16);
    bytes.forEach((b) => pushBits(b, 8));
    for (let i = 0; i < 4 && bits.length < totalData * 8; i += 1) bits.push(0);
    while (bits.length % 8 !== 0) bits.push(0);

    const codewords = [];
    for (let i = 0; i < bits.length; i += 8) {
      let byte = 0;
      for (let j = 0; j < 8; j += 1) byte = (byte << 1) | bits[i + j];
      codewords.push(byte);
    }
    let padToggle = true;
    while (codewords.length < totalData) {
      codewords.push(padToggle ? 0xec : 0x11);
      padToggle = !padToggle;
    }

    const blocksData = [];
    const blocksEc = [];
    let offset = 0;
    for (let b = 0; b < b1 + b2; b += 1) {
      const len = b < b1 ? d1 : d2;
      const slice = codewords.slice(offset, offset + len);
      offset += len;
      blocksData.push(slice);
      blocksEc.push(rsRemainder(slice, ecCw));
    }
    const interleaved = [];
    const maxDataLen = Math.max(d1, d2);
    for (let i = 0; i < maxDataLen; i += 1) {
      for (let bi = 0; bi < blocksData.length; bi += 1) {
        if (i < blocksData[bi].length) interleaved.push(blocksData[bi][i]);
      }
    }
    for (let i = 0; i < ecCw; i += 1) {
      for (let bi = 0; bi < blocksEc.length; bi += 1) interleaved.push(blocksEc[bi][i]);
    }

    const size = ver * 4 + 17;
    const modules = Array.from({ length: size }, () => new Array(size).fill(false));
    const isFunc = Array.from({ length: size }, () => new Array(size).fill(false));
    const setFunc = (r, c, dark) => {
      modules[r][c] = dark;
      isFunc[r][c] = true;
    };
    const drawFinder = (top, left) => {
      for (let dy = -1; dy <= 7; dy += 1) {
        for (let dx = -1; dx <= 7; dx += 1) {
          const r = top + dy;
          const c = left + dx;
          if (r >= 0 && r < size && c >= 0 && c < size) {
            const inOuter = dy >= 0 && dy <= 6 && dx >= 0 && dx <= 6;
            const inWhite = dy >= 1 && dy <= 5 && dx >= 1 && dx <= 5;
            const inCore = dy >= 2 && dy <= 4 && dx >= 2 && dx <= 4;
            setFunc(r, c, inOuter && (!inWhite || inCore));
          }
        }
      }
    };
    drawFinder(0, 0);
    drawFinder(0, size - 7);
    drawFinder(size - 7, 0);
    for (let i = 8; i < size - 8; i += 1) {
      setFunc(6, i, i % 2 === 0);
      setFunc(i, 6, i % 2 === 0);
    }
    const apos = QR_ALIGN[ver];
    for (let ai = 0; ai < apos.length; ai += 1) {
      for (let aj = 0; aj < apos.length; aj += 1) {
        const cy = apos[ai];
        const cx = apos[aj];
        if ((cy === 6 && cx === 6) || (cy === 6 && cx === size - 7) || (cy === size - 7 && cx === 6)) continue;
        for (let dy = -2; dy <= 2; dy += 1) {
          for (let dx = -2; dx <= 2; dx += 1) {
            setFunc(cy + dy, cx + dx, Math.max(Math.abs(dy), Math.abs(dx)) !== 1);
          }
        }
      }
    }
    for (let i = 0; i < 9; i += 1) {
      if (i !== 6) {
        setFunc(8, i, false);
        setFunc(i, 8, false);
      }
    }
    for (let i = 0; i < 8; i += 1) {
      setFunc(8, size - 1 - i, false);
      setFunc(size - 1 - i, 8, false);
    }
    setFunc(size - 8, 8, true);
    if (ver >= 7) {
      let rem = ver;
      for (let i = 0; i < 12; i += 1) rem = (rem << 1) ^ ((rem >> 11) & 1 ? 0x1f25 : 0);
      const vbits = (ver << 12) | rem;
      for (let i = 0; i < 18; i += 1) {
        const bit = ((vbits >> i) & 1) === 1;
        const a = size - 11 + (i % 3);
        const b = Math.floor(i / 3);
        setFunc(a, b, bit);
        setFunc(b, a, bit);
      }
    }

    const allBits = [];
    for (let i = 0; i < interleaved.length; i += 1) {
      for (let b = 7; b >= 0; b -= 1) allBits.push((interleaved[i] >>> b) & 1);
    }
    let bitIdx = 0;
    let upward = true;
    for (let col = size - 1; col >= 1; col -= 2) {
      if (col === 6) col -= 1;
      for (let step = 0; step < size; step += 1) {
        const r = upward ? size - 1 - step : step;
        for (let dc = 0; dc >= -1; dc -= 1) {
          const c = col + dc;
          if (!isFunc[r][c]) {
            modules[r][c] = bitIdx < allBits.length ? allBits[bitIdx] === 1 : false;
            bitIdx += 1;
          }
        }
      }
      upward = !upward;
    }

    const writeFormat = (mat, msk) => {
      const data = (0b00 << 3) | msk;
      let rem = data;
      for (let i = 0; i < 10; i += 1) rem = (rem << 1) ^ ((rem >> 9) & 1 ? 0x537 : 0);
      const bits15 = ((data << 10) | rem) ^ 0x5412;
      for (let i = 0; i < 6; i += 1) mat[i][8] = ((bits15 >> i) & 1) === 1;
      mat[7][8] = ((bits15 >> 6) & 1) === 1;
      mat[8][8] = ((bits15 >> 7) & 1) === 1;
      mat[8][7] = ((bits15 >> 8) & 1) === 1;
      for (let i = 9; i < 15; i += 1) mat[8][14 - i] = ((bits15 >> i) & 1) === 1;
      for (let i = 0; i < 8; i += 1) mat[8][size - 1 - i] = ((bits15 >> i) & 1) === 1;
      for (let i = 8; i < 15; i += 1) mat[size - 15 + i][8] = ((bits15 >> i) & 1) === 1;
      mat[size - 8][8] = true;
    };

    const calcPenalty = (mat) => {
      let score = 0;
      for (let r = 0; r < size; r += 1) {
        let run = 1;
        for (let c = 1; c < size; c += 1) {
          if (mat[r][c] === mat[r][c - 1]) {
            run += 1;
            if (run === 5) score += 3;
            else if (run > 5) score += 1;
          } else run = 1;
        }
      }
      for (let c = 0; c < size; c += 1) {
        let run = 1;
        for (let r = 1; r < size; r += 1) {
          if (mat[r][c] === mat[r - 1][c]) {
            run += 1;
            if (run === 5) score += 3;
            else if (run > 5) score += 1;
          } else run = 1;
        }
      }
      let darkCnt = 0;
      for (let r = 0; r < size; r += 1) {
        for (let c = 0; c < size; c += 1) {
          if (mat[r][c]) darkCnt += 1;
          if (r < size - 1 && c < size - 1) {
            const v = mat[r][c];
            if (v === mat[r][c + 1] && v === mat[r + 1][c] && v === mat[r + 1][c + 1]) score += 3;
          }
        }
      }
      const total = size * size;
      score += Math.floor(Math.abs(darkCnt * 20 - total * 10) / total) * 10;
      return score;
    };

    let bestMat = modules;
    let bestScore = 1e9;
    for (let msk = 0; msk < 8; msk += 1) {
      const cand = modules.map((row) => row.slice());
      for (let r = 0; r < size; r += 1) {
        for (let c = 0; c < size; c += 1) {
          if (!isFunc[r][c] && qrMaskBit(msk, r, c)) cand[r][c] = !cand[r][c];
        }
      }
      writeFormat(cand, msk);
      const sc = calcPenalty(cand);
      if (sc < bestScore) {
        bestScore = sc;
        bestMat = cand;
      }
    }

    const qz = 3;
    const vb = size + qz * 2;
    let path = "";
    for (let r = 0; r < size; r += 1) {
      for (let c = 0; c < size; c += 1) {
        if (bestMat[r][c]) path += `M${c + qz},${r + qz}h1v1h-1z`;
      }
    }
    const svg = `<svg viewBox="0 0 ${vb} ${vb}" shape-rendering="crispEdges" role="img" aria-label="QR Code ส่งคำถามสด"><rect width="${vb}" height="${vb}" fill="#ffffff"/><path d="${path}" fill="#073B4C"/></svg>`;
    qrSvgCache.set(key, svg);
    return svg;
  }

  function esc(str) {
    return String(str == null ? "" : str)
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;");
  }

  function escHl(str, phrases, tier) {
    let html = esc(str);
    if (!Array.isArray(phrases) || !phrases.length) return html;
    const t = esc(tier || "1");
    phrases.forEach((ph) => {
      const target = esc(ph);
      if (target && html.includes(target)) {
        html = html.split(target).join(`<mark class="psv-loop-hl" data-loop-tier="${t}">${target}</mark>`);
      }
    });
    return html;
  }

  /* ---------- Runtime State ---------- */
  const urlParamsInit = new URLSearchParams(window.location.search);
  const savedTheme = localStorage.getItem("uhc2026_ps14_theme");
  const state = {
    isOpen: false,
    isModerator: urlParamsInit.get("mod") === "1" || (window.location.hash || "").includes("mod"),
    slideIdx: 0,
    qaFocusIdx: 0,
    qaViewedIds: new Set(),
    qaComposerOpen: false,
    qaComposerStandalone: false,
    qaSelectedTarget: QA_TARGET_OPTIONS[0],
    qaToastTimer: null,
    themeMode: savedTheme === "uhc-cinema" ? "uhc-cinema" : "uhc-light",
    ambientCycle: false,
    idleClean: false,
    qrLightboxOpen: false,
    modDrawerOpen: false,
    fontScale: parseFloat(localStorage.getItem("uhc2026_ps14_font_scale") || "1") || 1,
    activeFigIdx: 0,
    figFullscreenOpen: false,
    activeBgSlot: 0,
    currentBgUrl: "",
    idleTimer: null,
    cycleTimer: null,
    clockTimer: null,
    sessionSec: 0,
    sessionRunning: false,
    sessionTimer: null,
    resizeRaf: 0
  };

  document.body.setAttribute("data-theme", state.themeMode);

  /* ---------- Preload Images ---------- */
  const preloadedSet = new Set();
  function preloadImageOnce(relName) {
    if (!relName || preloadedSet.has(relName)) return;
    preloadedSet.add(relName);
    const img = new Image();
    img.src = relName.includes("/") ? relName : `${IMG_DIR}/${relName}?v=${ASSET_VER}`;
  }

  function preloadSlideAssets(sl) {
    if (!sl) return;
    preloadImageOnce(sl.bg);
    preloadImageOnce(sl.figImg);
    preloadImageOnce(sl.dicutImg);
    preloadImageOnce(sl.qrImg);
    if (Array.isArray(sl.figBlocks)) sl.figBlocks.forEach((fb) => preloadImageOnce(fb && fb.img));
    if (Array.isArray(sl.haloLogos)) sl.haloLogos.forEach((hl) => preloadImageOnce(hl && hl.logo));
    if (Array.isArray(sl.wallPhotos)) sl.wallPhotos.forEach((wp) => preloadImageOnce(wp && wp.img));
    if (Array.isArray(sl.milestones)) {
      sl.milestones.forEach((m) => {
        if (m) {
          preloadImageOnce(m.bg);
          preloadImageOnce(m.logo);
        }
      });
    }
  }

  function preloadDeckImages() {
    const slides = DECK.slides || [];
    const total = slides.length;
    if (!total) return;
    for (let d = -1; d <= 3; d += 1) {
      const idx = (state.slideIdx + d + total) % total;
      preloadSlideAssets(slides[idx]);
    }
    slides.forEach((sl) => {
      if (sl && sl.dicutImg) preloadImageOnce(sl.dicutImg);
    });
  }

  /* ---------- Real-Time Floor Q&A Engine (MQTT WSS + PeerJS + BroadcastChannel) ---------- */
  let qaBc = null;
  const mqttClients = [];
  const connectedBrokers = new Set();
  const pendingQaPublishes = [];
  let peerInst = null;
  let peerHostSlotIdx = 0;
  let peerReconnectTimer = null;
  const peerConns = new Map();
  const pendingPeerPublishes = [];
  const qaBucket = {
    items: new Map(),
    hiddenIds: new Set(),
    likes: new Map(),
    clearedBeforeTs: 0,
    loaded: false
  };

  function getDeviceId() {
    try {
      let id = localStorage.getItem("uhc2026_ps14_dev_id");
      if (!id) {
        id = "dev_" + Date.now().toString(36) + "_" + Math.random().toString(36).slice(2, 8);
        localStorage.setItem("uhc2026_ps14_dev_id", id);
      }
      return id;
    } catch (_) {
      return "dev_anon";
    }
  }

  function getSavedQaAuthor() {
    try {
      return localStorage.getItem("uhc2026_ps14_qa_author") || "";
    } catch (_) {
      return "";
    }
  }

  function saveQaAuthor(name) {
    try {
      localStorage.setItem("uhc2026_ps14_qa_author", String(name || "").trim());
    } catch (_) {}
  }

  function getQaScanUrl() {
    try {
      const host = window.location.hostname || "";
      if (host === "localhost" || host === "127.0.0.1") {
        return `${window.location.origin}${window.location.pathname}?qa=1#${QA_HASH_SLUG}`;
      }
    } catch (_) {}
    return `${PROD_BASE_URL}?qa=1#${QA_HASH_SLUG}`;
  }

  function ensureQaBucketLoaded() {
    if (qaBucket.loaded) return qaBucket;
    qaBucket.loaded = true;
    try {
      const raw = localStorage.getItem("uhc2026_ps14_qa_store_v1");
      if (raw) {
        const parsed = JSON.parse(raw);
        if (parsed && typeof parsed === "object") {
          if (typeof parsed.clearedBeforeTs === "number") qaBucket.clearedBeforeTs = parsed.clearedBeforeTs;
          if (Array.isArray(parsed.hiddenIds)) parsed.hiddenIds.forEach((id) => id && qaBucket.hiddenIds.add(String(id)));
          if (Array.isArray(parsed.items)) {
            parsed.items.forEach((it) => {
              if (it && it.id && it.text) qaBucket.items.set(String(it.id), it);
            });
          }
          if (parsed.likes && typeof parsed.likes === "object") {
            Object.keys(parsed.likes).forEach((qId) => {
              if (Array.isArray(parsed.likes[qId])) qaBucket.likes.set(qId, new Set(parsed.likes[qId]));
            });
          }
        }
      }
    } catch (_) {}
    return qaBucket;
  }

  function persistQaBucket() {
    ensureQaBucketLoaded();
    try {
      const likesObj = {};
      qaBucket.likes.forEach((set, qId) => {
        likesObj[qId] = Array.from(set);
      });
      localStorage.setItem(
        "uhc2026_ps14_qa_store_v1",
        JSON.stringify({
          clearedBeforeTs: qaBucket.clearedBeforeTs,
          hiddenIds: Array.from(qaBucket.hiddenIds),
          items: Array.from(qaBucket.items.values()).slice(-150),
          likes: likesObj
        })
      );
    } catch (_) {}
  }

  function getVisibleQaList() {
    ensureQaBucketLoaded();
    const now = Date.now();
    const myId = getDeviceId();
    const out = [];
    qaBucket.items.forEach((it) => {
      if (!it || !it.id || !it.text) return;
      if (qaBucket.hiddenIds.has(it.id)) return;
      const ts = Number(it.ts) || 0;
      if (qaBucket.clearedBeforeTs && ts <= qaBucket.clearedBeforeTs) return;
      if (ts > 0 && now - ts > STALE_QA_MS) return;
      const likeSet = qaBucket.likes.get(it.id);
      out.push({
        id: String(it.id),
        text: String(it.text).trim(),
        target: String(it.target || QA_TARGET_OPTIONS[0]).trim(),
        author: String(it.author || "").trim(),
        senderId: String(it.senderId || ""),
        ts,
        likeCount: likeSet ? likeSet.size : 0,
        likedByMe: Boolean(likeSet && likeSet.has(myId))
      });
    });
    out.sort((a, b) => a.ts - b.ts || a.id.localeCompare(b.id));
    return out;
  }

  function formatBangkokClock(ts) {
    try {
      return (
        new Intl.DateTimeFormat("th-TH", {
          timeZone: "Asia/Bangkok",
          hour: "2-digit",
          minute: "2-digit",
          hour12: false
        }).format(ts ? new Date(ts) : new Date()) + " น."
      );
    } catch (_) {
      return "";
    }
  }

  function publishQaMqtt(subtopic, obj, retain) {
    const fullTopic = `${QA_MQTT_NS}/${subtopic}`;
    const str = JSON.stringify(obj);
    let sentAny = false;
    mqttClients.forEach((cl) => {
      if (cl && cl.connected) {
        try {
          cl.publish(fullTopic, str, { qos: 0, retain: Boolean(retain) });
          sentAny = true;
        } catch (_) {}
      }
    });
    if (!sentAny) {
      pendingQaPublishes.push({ topic: fullTopic, payload: str, retain: Boolean(retain) });
      if (pendingQaPublishes.length > 80) pendingQaPublishes.shift();
    }
  }

  function sendPeerPacket(pkt, excludePeerId) {
    let sentAny = false;
    peerConns.forEach((conn, pid) => {
      if (excludePeerId && pid === excludePeerId) return;
      if (conn && conn.open) {
        try {
          conn.send(pkt);
          sentAny = true;
        } catch (_) {}
      }
    });
    if (!sentAny && pkt && pkt.type === "qa_pkt") {
      pendingPeerPublishes.push(pkt);
      if (pendingPeerPublishes.length > 80) pendingPeerPublishes.shift();
    }
  }

  function ingestQaPacket(kind, data) {
    if (!data || typeof data !== "object") return false;
    ensureQaBucketLoaded();
    const prevList = getVisibleQaList();
    const prevCurrentId = prevList[state.qaFocusIdx] ? prevList[state.qaFocusIdx].id : "";
    let changed = false;

    if (kind === "question" && data.id && data.text) {
      const cleanText = String(data.text).trim().slice(0, 420);
      if (!cleanText) return false;
      const existing = qaBucket.items.get(String(data.id));
      if (!existing || existing.text !== cleanText) {
        qaBucket.items.set(String(data.id), {
          id: String(data.id),
          text: cleanText,
          target: String(data.target || QA_TARGET_OPTIONS[0]).trim().slice(0, 60),
          author: String(data.author || "").trim().slice(0, 60),
          senderId: String(data.senderId || ""),
          ts: Number(data.ts) || Date.now()
        });
        changed = true;
      }
    } else if (kind === "mod" && data.id) {
      const qId = String(data.id);
      if (data.hidden && !qaBucket.hiddenIds.has(qId)) {
        qaBucket.hiddenIds.add(qId);
        changed = true;
      }
    } else if (kind === "like" && data.id && data.voterId) {
      const qId = String(data.id);
      const voter = String(data.voterId);
      let set = qaBucket.likes.get(qId);
      if (!set) {
        set = new Set();
        qaBucket.likes.set(qId, set);
      }
      if (data.liked && !set.has(voter)) {
        set.add(voter);
        changed = true;
      } else if (!data.liked && set.has(voter)) {
        set.delete(voter);
        changed = true;
      }
    }

    if (!changed) return false;
    persistQaBucket();
    refreshQaComposerFeedOnly();
    refreshQrModalCountOnly();

    if (state.isOpen && getCurrentSlide().type === "qa") {
      const nextList = getVisibleQaList();
      if (prevList.length === 0 && nextList.length > 0) {
        state.qaFocusIdx = 0;
        state.qaViewedIds.add(nextList[0].id);
        updateStageView();
      } else if (nextList.length === 0) {
        state.qaFocusIdx = 0;
        updateStageView();
      } else {
        const preservedIdx = prevCurrentId ? nextList.findIndex((x) => x.id === prevCurrentId) : -1;
        if (preservedIdx >= 0) {
          state.qaFocusIdx = preservedIdx;
          refreshLiveQaStageChromeInPlace(nextList);
        } else {
          state.qaFocusIdx = Math.max(0, Math.min(nextList.length - 1, state.qaFocusIdx));
          if (nextList[state.qaFocusIdx]) state.qaViewedIds.add(nextList[state.qaFocusIdx].id);
          updateStageView();
        }
      }
    }
    return true;
  }

  function initLiveSync() {
    ensureQaBucketLoaded();
    if (typeof BroadcastChannel !== "undefined" && !qaBc) {
      try {
        qaBc = new BroadcastChannel(QA_BC_NAME);
        qaBc.onmessage = (ev) => {
          if (ev && ev.data && ev.data.kind) ingestQaPacket(ev.data.kind, ev.data.data);
        };
      } catch (_) {}
    }
    if (window.mqtt && typeof window.mqtt.connect === "function" && mqttClients.length === 0) {
      MQTT_BROKERS.forEach((brokerUrl, bIdx) => {
        try {
          const tag = `b${bIdx + 1}`;
          const client = window.mqtt.connect(brokerUrl, {
            clientId: `uhc26_ps14_${tag}_` + Math.random().toString(36).slice(2, 10),
            clean: true,
            connectTimeout: 7000,
            reconnectPeriod: 5000,
            keepalive: 45
          });
          client.on("connect", () => {
            connectedBrokers.add(tag);
            try {
              client.subscribe(`${QA_MQTT_NS}/#`, { qos: 0 });
            } catch (_) {}
            if (pendingQaPublishes.length > 0) {
              const batch = pendingQaPublishes.splice(0, pendingQaPublishes.length);
              batch.forEach((item) => {
                try {
                  client.publish(item.topic, item.payload, { qos: 0, retain: item.retain });
                } catch (_) {}
              });
            }
            refreshQaConnBadge();
          });
          client.on("close", () => {
            connectedBrokers.delete(tag);
            refreshQaConnBadge();
          });
          client.on("error", () => {
            connectedBrokers.delete(tag);
            refreshQaConnBadge();
          });
          client.on("message", (topic, payload) => {
            try {
              const rawStr = payload ? payload.toString() : "";
              if (!rawStr || !topic.startsWith(`${QA_MQTT_NS}/`)) return;
              const sub = topic.slice(QA_MQTT_NS.length + 1);
              const kindKey = sub.split("/")[0];
              const parsed = JSON.parse(rawStr);
              if (kindKey === "q") ingestQaPacket("question", parsed);
              else if (kindKey === "mod") ingestQaPacket("mod", parsed);
              else if (kindKey === "like") ingestQaPacket("like", parsed);
            } catch (_) {}
          });
          mqttClients.push(client);
        } catch (_) {}
      });
    }
    initPeerBridge();
  }

  function wirePeerConnection(conn) {
    if (!conn || !conn.peer) return;
    const pid = String(conn.peer);
    const onOpen = () => {
      peerConns.set(pid, conn);
      connectedBrokers.add(`peer:${pid}`);
      refreshQaConnBadge();
      try {
        ensureQaBucketLoaded();
        const likesObj = {};
        qaBucket.likes.forEach((set, qId) => {
          likesObj[qId] = Array.from(set);
        });
        conn.send({
          type: "qa_snapshot",
          items: Array.from(qaBucket.items.values()).slice(-120),
          hiddenIds: Array.from(qaBucket.hiddenIds),
          likes: likesObj
        });
      } catch (_) {}
      if (pendingPeerPublishes.length > 0) {
        pendingPeerPublishes.splice(0).forEach((pkt) => {
          try { conn.send(pkt); } catch (_) {}
        });
      }
    };
    if (conn.open) onOpen();
    else conn.on("open", onOpen);
    conn.on("data", (msg) => {
      if (!msg || typeof msg !== "object") return;
      if (msg.type === "qa_pkt" && msg.kind && msg.data) {
        const changed = ingestQaPacket(msg.kind, msg.data);
        if (state.isModerator && changed) sendPeerPacket(msg, pid);
      } else if (msg.type === "qa_snapshot" && Array.isArray(msg.items)) {
        msg.items.forEach((it) => ingestQaPacket("question", it));
      }
    });
    const onClose = () => {
      peerConns.delete(pid);
      connectedBrokers.delete(`peer:${pid}`);
      refreshQaConnBadge();
    };
    conn.on("close", onClose);
    conn.on("error", onClose);
  }

  function initPeerBridge() {
    if (typeof window.Peer !== "function" || (peerInst && !peerInst.destroyed)) return;
    try {
      const desiredId = state.isModerator && peerHostSlotIdx < PEER_HOST_IDS.length ? PEER_HOST_IDS[peerHostSlotIdx] : undefined;
      const p = desiredId ? new window.Peer(desiredId, { debug: 0 }) : new window.Peer(undefined, { debug: 0 });
      peerInst = p;
      p.on("open", () => {
        connectedBrokers.add("peer:sig");
        refreshQaConnBadge();
        PEER_HOST_IDS.forEach((hostId) => {
          if (p.id !== hostId && !peerConns.has(hostId)) {
            try { wirePeerConnection(p.connect(hostId, { reliable: true })); } catch (_) {}
          }
        });
      });
      p.on("connection", (conn) => wirePeerConnection(conn));
      p.on("error", (err) => {
        if (state.isModerator && err && err.type === "unavailable-id" && peerHostSlotIdx < PEER_HOST_IDS.length) {
          peerHostSlotIdx += 1;
          try { p.destroy(); } catch (_) {}
          peerInst = null;
          setTimeout(initPeerBridge, 140);
        }
      });
      if (!peerReconnectTimer) {
        peerReconnectTimer = setInterval(() => {
          if (peerInst && peerInst.open) {
            PEER_HOST_IDS.forEach((hostId) => {
              if (peerInst.id !== hostId && !peerConns.has(hostId)) {
                try { wirePeerConnection(peerInst.connect(hostId, { reliable: true })); } catch (_) {}
              }
            });
          }
        }, 9000);
      }
    } catch (_) {}
  }

  function submitLiveFloorQuestion(rawText, rawAuthor, rawTarget) {
    const text = String(rawText || "").replace(/\s+/g, " ").trim().slice(0, 420);
    if (text.length < 2) return null;
    const author = String(rawAuthor || "").trim().slice(0, 50);
    const target = String(rawTarget || QA_TARGET_OPTIONS[0]).trim().slice(0, 50);
    saveQaAuthor(author);
    const qObj = {
      id: "fq_" + Date.now().toString(36) + "_" + Math.random().toString(36).slice(2, 7),
      text,
      target,
      author,
      senderId: getDeviceId(),
      ts: Date.now()
    };
    initLiveSync();
    ingestQaPacket("question", qObj);
    if (qaBc) {
      try { qaBc.postMessage({ kind: "question", data: qObj }); } catch (_) {}
    }
    publishQaMqtt(`q/${qObj.id}`, qObj, true);
    sendPeerPacket({ type: "qa_pkt", kind: "question", data: qObj });
    return qObj;
  }

  function toggleLikeFloorQuestion(qId) {
    ensureQaBucketLoaded();
    const myId = getDeviceId();
    const set = qaBucket.likes.get(qId);
    const nextLiked = !(set && set.has(myId));
    const pkt = { id: qId, voterId: myId, liked: nextLiked, ts: Date.now() };
    initLiveSync();
    ingestQaPacket("like", pkt);
    if (qaBc) {
      try { qaBc.postMessage({ kind: "like", data: pkt }); } catch (_) {}
    }
    publishQaMqtt(`like/${qId}/${myId}`, pkt, true);
    sendPeerPacket({ type: "qa_pkt", kind: "like", data: pkt });
  }

  function hideFloorQuestion(qId) {
    if (!qId) return;
    const pkt = { id: qId, hidden: true, ts: Date.now() };
    initLiveSync();
    ingestQaPacket("mod", pkt);
    if (qaBc) {
      try { qaBc.postMessage({ kind: "mod", data: pkt }); } catch (_) {}
    }
    publishQaMqtt(`mod/${qId}`, pkt, true);
    sendPeerPacket({ type: "qa_pkt", kind: "mod", data: pkt });
  }

  function getCurrentSlide() {
    const idx = Math.max(0, Math.min(DECK.slides.length - 1, state.slideIdx));
    return DECK.slides[idx];
  }

  function formatElapsed(sec, limitMin) {
    const m = Math.floor(sec / 60);
    const s = sec % 60;
    return `${String(m).padStart(2, "0")}:${String(s).padStart(2, "0")} / ${limitMin || 120}:00`;
  }

  /* ---------- Timer, Idle Detection & Screensaver Cycle ---------- */
  function toggleSessionTimer() {
    if (state.sessionRunning) {
      state.sessionRunning = false;
      if (state.sessionTimer) {
        clearInterval(state.sessionTimer);
        state.sessionTimer = null;
      }
    } else {
      state.sessionRunning = true;
      state.sessionTimer = setInterval(() => {
        state.sessionSec += 1;
        const el = document.getElementById("psvTimerBtn");
        if (el) el.textContent = `⏱ ${formatElapsed(state.sessionSec, DECK.sessionLimitMin)}`;
      }, 1000);
    }
    syncHudButtonsOnly();
  }

  function clearIdleTimer() {
    if (state.idleTimer) {
      clearTimeout(state.idleTimer);
      state.idleTimer = null;
    }
  }

  function resetIdleActivity() {
    if (!state.isOpen) return;
    if (state.idleClean) {
      state.idleClean = false;
      const modal = document.getElementById("panelDeckModal");
      if (modal) modal.classList.remove("is-idle-clean");
    }
    clearIdleTimer();
    if (state.modDrawerOpen || state.qrLightboxOpen || state.qaComposerOpen) return;
    state.idleTimer = setTimeout(() => {
      if (!state.isOpen || state.modDrawerOpen || state.qrLightboxOpen || state.qaComposerOpen) return;
      const tag = document.activeElement && document.activeElement.tagName;
      if (tag === "INPUT" || tag === "TEXTAREA" || tag === "SELECT") return;
      state.idleClean = true;
      const modal = document.getElementById("panelDeckModal");
      if (modal) modal.classList.add("is-idle-clean");
    }, IDLE_HIDE_MS);
  }

  function forceCleanScreenNow() {
    clearIdleTimer();
    state.modDrawerOpen = false;
    state.qrLightboxOpen = false;
    state.idleClean = true;
    const modal = document.getElementById("panelDeckModal");
    if (modal) {
      modal.classList.add("is-idle-clean");
      const dr = document.getElementById("psvModDrawer");
      if (dr) dr.hidden = true;
      const qm = document.getElementById("psvQrModal");
      if (qm) qm.hidden = true;
    }
  }

  function clearCycleTimer() {
    if (state.cycleTimer) {
      clearTimeout(state.cycleTimer);
      state.cycleTimer = null;
    }
  }

  function scheduleNextAmbientTick() {
    clearCycleTimer();
    const modal = document.getElementById("panelDeckModal");
    if (modal) {
      modal.classList.toggle("is-ambient-cycling", Boolean(state.isOpen && state.ambientCycle));
      modal.style.setProperty("--psv-cycle-ms", `${AMBIENT_CYCLE_MS}ms`);
    }
    if (!state.isOpen || !state.ambientCycle) return;
    const bar = document.getElementById("psvAmbientProgressBar");
    if (bar) {
      bar.style.animation = "none";
      void bar.offsetWidth;
      bar.style.animation = "";
    }
    state.cycleTimer = setTimeout(() => {
      if (!state.isOpen || !state.ambientCycle) return;
      goToSlide((state.slideIdx + 1) % DECK.slides.length, true);
    }, AMBIENT_CYCLE_MS);
  }

  function toggleThemeMode() {
    state.themeMode = state.themeMode === "uhc-light" ? "uhc-cinema" : "uhc-light";
    try {
      localStorage.setItem("uhc2026_ps14_theme", state.themeMode);
    } catch (_) {}
    document.body.setAttribute("data-theme", state.themeMode);
    if (state.isOpen) updateStageView();
  }

  /* ---------- Bidirectional Auto-Fit & Font Scale ---------- */
  function setFontScale(nextScale) {
    const clamped = Math.max(0.78, Math.min(1.36, Math.round(nextScale * 100) / 100));
    state.fontScale = clamped;
    try {
      localStorage.setItem("uhc2026_ps14_font_scale", String(clamped));
    } catch (_) {}
    const modal = document.getElementById("panelDeckModal");
    if (modal) modal.style.setProperty("--psv-font-scale", String(clamped));
    const ro = document.getElementById("psvFontReadout");
    if (ro) ro.textContent = `${Math.round(clamped * 100)}%`;
    scheduleFitSlideBody();
  }

  function fitLiveQaSpotlightText() {
    const viewportEl = document.getElementById("psvQaTextViewport");
    const textEl = document.getElementById("psvQaSpotlightText");
    if (!viewportEl || !textEl) return;
    const scale = state.fontScale || 1;
    const len = (textEl.textContent || "").trim().length;
    if (window.innerWidth <= 960) {
      const mobPx = len <= 70 ? 23 : len <= 160 ? 19 : 16.5;
      textEl.style.fontSize = `${Math.round(mobPx * scale)}px`;
      textEl.style.lineHeight = "1.4";
      return;
    }
    const availH = viewportEl.clientHeight - 8;
    const availW = viewportEl.clientWidth - 4;
    if (availH < 48 || availW < 120) return;
    const maxCeil = len <= 60 ? 48 : len <= 120 ? 42 : len <= 200 ? 36 : 30;
    let lo = 15;
    let hi = Math.max(18, Math.round(maxCeil * scale));
    for (let i = 0; i < 10; i += 1) {
      const mid = (lo + hi) * 0.5;
      textEl.style.fontSize = `${mid.toFixed(1)}px`;
      textEl.style.lineHeight = mid >= 36 ? "1.28" : "1.38";
      if (textEl.scrollHeight <= availH && textEl.scrollWidth <= availW + 2) lo = mid;
      else hi = mid;
    }
    const finalPx = Math.max(15, lo * 0.97);
    textEl.style.fontSize = `${finalPx.toFixed(1)}px`;
  }

  function measureSingleCardMaxScale(card, maxCeil) {
    const targetH = card.clientHeight;
    const targetW = card.clientWidth;
    if (targetH < 44 || targetW < 90) return 1;

    const prevH = card.style.height;
    const prevMaxH = card.style.maxHeight;
    const prevW = card.style.width;
    const prevOv = card.style.overflow;

    card.setAttribute("data-card-measuring", "1");
    card.style.height = `${targetH}px`;
    card.style.maxHeight = `${targetH}px`;
    card.style.width = `${targetW}px`;
    card.style.overflow = "hidden";

    let lo = 1.0;
    let hi = maxCeil || 1.9;
    for (let i = 0; i < 9; i += 1) {
      const mid = (lo + hi) * 0.5;
      card.style.setProperty("--psv-card-scale", mid.toFixed(4));
      if (card.scrollHeight <= targetH + 1 && card.scrollWidth <= targetW + 2) {
        lo = mid;
      } else {
        hi = mid;
      }
    }

    card.style.height = prevH;
    card.style.maxHeight = prevMaxH;
    card.style.width = prevW;
    card.style.overflow = prevOv;
    card.removeAttribute("data-card-measuring");
    card.style.setProperty("--psv-card-scale", "1");
    return lo;
  }

  function fitIndividualStretchCards(body) {
    const soloSelectors = [
      ".psv-pb-box",
      ".psv-qsyn-quote-card",
      ".psv-qsyn-essence-card",
      ".psv-cta-spotlight-box",
      ".psv-semi-q-item",
      ".psv-outline-card.is-qa-bridge",
      ".psv-outline-card.is-q5-finale",
      ".psv-emp-table-wrap",
      ".psv-cpb-table-box"
    ];
    soloSelectors.forEach((sel) => {
      body.querySelectorAll(sel).forEach((card) => {
        const rawMax = measureSingleCardMaxScale(card, 1.92);
        const applied = rawMax > 1.06 ? Math.max(1, Math.min(1.85, rawMax * 0.945)) : 1;
        card.style.setProperty("--psv-card-scale", applied.toFixed(4));
      });
    });

    const groupSpecs = [
      [".psv-lo-grid", ".psv-lo-card", 1.75],
      [".psv-policy-rail", ".psv-pol-card", 1.65],
      [".psv-statute-pillars", ".psv-statute-card", 1.65],
      [".psv-ltcwin-grid", ".psv-ltcwin-card", 1.8],
      [".psv-ltc4m-grid", ".psv-ltc4m-card", 1.75],
      [".psv-loops-grid", ".psv-loop-card", 1.85],
      [".psv-emp-msg-grid", ".psv-emp-msg-card", 1.75],
      [".psv-cta-clauses-grid", ".psv-cta-clause-card", 1.75],
      [".psv-cta-steps-grid", ".psv-cta-step-card", 1.75],
      [".psv-pbo-list", ".psv-pbo-pill-card", 1.6],
      [".psv-cpb-reasons-grid", ".psv-cpb-card", 1.75],
      [".psv-cpb-chan-stack", ".psv-cpb-chan-card", 1.7],
      [".psv-qsyn-grid", ".psv-qsyn-card", 1.7],
      [".psv-pacing-grid", ".psv-pace-card", 1.75],
      [".psv-outline-q-grid", ".psv-outline-card", 1.65],
      [".psv-spk-matrix", ".psv-spkm-card", 1.65],
      [".psv-sources-grid", ".psv-source-col", 1.65]
    ];

    groupSpecs.forEach(([gridSel, cardSel, ceil]) => {
      const grid = body.querySelector(gridSel);
      if (!grid) return;
      const cards = Array.from(grid.querySelectorAll(cardSel));
      if (!cards.length) return;
      const maxes = cards.map((c) => measureSingleCardMaxScale(c, ceil));
      const minGroup = Math.min.apply(null, maxes);
      cards.forEach((c, idx) => {
        const cap = Math.min(maxes[idx], Math.max(1, minGroup) * 1.15);
        const applied = cap > 1.06 ? Math.max(1, Math.min(ceil, cap * 0.94)) : 1;
        c.style.setProperty("--psv-card-scale", applied.toFixed(4));
      });
    });

    // Post-fit safety clamp: guarantee zero internal card overflow
    body.querySelectorAll("[style*='--psv-card-scale']").forEach((c) => {
      let cur = parseFloat(c.style.getPropertyValue("--psv-card-scale")) || 1;
      let guard = 0;
      while (cur > 1.005 && guard < 8 && (c.scrollHeight > c.clientHeight + 2 || c.scrollWidth > c.clientWidth + 3)) {
        cur = Math.max(1, cur * 0.93);
        c.style.setProperty("--psv-card-scale", cur.toFixed(4));
        guard += 1;
      }
    });
  }

  let thWordSeg = null;
  try {
    if (typeof Intl !== "undefined" && Intl.Segmenter) {
      thWordSeg = new Intl.Segmenter("th", { granularity: "word" });
    }
  } catch (_) {}

  function glueTrailingThaiWords(text) {
    if (!text || text.length < 12 || text.indexOf("\u2060") >= 0) return text;
    if (!/[\u0E00-\u0E7F]/.test(text)) return text;
    if (thWordSeg) {
      const segs = Array.from(thWordSeg.segment(text));
      if (segs.length < 4) return text;
      // Glue the last 2 word-like segments and any trailing closing quotes/punctuation with U+2060
      let wordCount = 0;
      let cutIdx = segs.length;
      for (let i = segs.length - 1; i >= 0; i -= 1) {
        if (segs[i].isWordLike) {
          wordCount += 1;
          if (wordCount === 2) {
            cutIdx = i;
            break;
          }
        }
      }
      if (cutIdx > 0 && cutIdx < segs.length) {
        const head = segs.slice(0, cutIdx).map((s) => s.segment).join("");
        const tailRaw = segs.slice(cutIdx).map((s) => s.segment).join("");
        if (tailRaw.length <= 22 && !/\s{2,}/.test(tailRaw)) {
          const gluedTail = segs
            .slice(cutIdx)
            .map((s) => (/\s+/.test(s.segment) ? "\u00A0" : s.segment))
            .join("\u2060");
          return head + gluedTail;
        }
      }
    }
    return text;
  }

  function preventThaiOrphanWords(root) {
    if (!root) return;
    const targets = root.querySelectorAll(
      "h1, h2, h3, p, blockquote, .psv-loop-val, .psv-law-desc, .psv-qsyn-aim-box, .psv-qsyn-essence-body, .psv-semi-q-text, .psv-emp-table-wrap td"
    );
    targets.forEach((el) => {
      if (el.getAttribute("data-orphan-glued") === "1") return;
      // Find last non-empty text node inside element
      const walker = document.createTreeWalker(el, NodeFilter.SHOW_TEXT, null);
      let lastTxt = null;
      let n = walker.nextNode();
      while (n) {
        if (n.nodeValue && n.nodeValue.trim().length > 0) lastTxt = n;
        n = walker.nextNode();
      }
      if (lastTxt && (el.textContent || "").trim().length >= 16) {
        lastTxt.nodeValue = glueTrailingThaiWords(lastTxt.nodeValue);
      }
      el.setAttribute("data-orphan-glued", "1");
    });
  }

  function eliminateHeadingOrphans(body) {
    if (!body) return;
    const headings = body.querySelectorAll(".psv-hero-title");
    headings.forEach((h) => {
      h.style.removeProperty("font-size");
      const boxW = h.clientWidth;
      if (boxW < 180) return;
      const cs = window.getComputedStyle(h);
      const lh = parseFloat(cs.lineHeight) || parseFloat(cs.fontSize) * 1.24 || 32;
      const lines = Math.round(h.scrollHeight / lh);
      if (lines < 2) return;
      // Measure width of last visual line using Range over a temporary inline wrapper or text rects
      const range = document.createRange();
      range.selectNodeContents(h);
      const rects = Array.from(range.getClientRects()).filter((r) => r.width > 1 && r.height > 4);
      if (rects.length < 2) return;
      // Group rects by line (bottom coordinate within 8px)
      const lineGroups = [];
      rects.forEach((r) => {
        const lastG = lineGroups[lineGroups.length - 1];
        if (lastG && Math.abs(r.top - lastG.top) < lh * 0.55) {
          lastG.left = Math.min(lastG.left, r.left);
          lastG.right = Math.max(lastG.right, r.right);
        } else {
          lineGroups.push({ top: r.top, left: r.left, right: r.right });
        }
      });
      if (lineGroups.length < 2) return;
      const lastLineW = lineGroups[lineGroups.length - 1].right - lineGroups[lineGroups.length - 1].left;
      if (lastLineW / boxW < 0.34) {
        const basePx = parseFloat(cs.fontSize) || 28;
        const origLines = lineGroups.length;
        for (let factor = 0.96; factor >= 0.84; factor -= 0.02) {
          h.style.fontSize = `${(basePx * factor).toFixed(2)}px`;
          const newLines = Math.round(h.scrollHeight / (lh * factor));
          if (newLines < origLines) break;
          if (factor <= 0.85) h.style.removeProperty("font-size");
        }
      }
    });
  }

  function fitCurrentSlideBody() {
    const modal = document.getElementById("panelDeckModal");
    const viewport = document.getElementById("psvStageViewport");
    const body = document.getElementById("psvSlideBody");
    if (!modal || modal.hidden || !viewport || !body) return;

    const topStrip = document.getElementById("psvUhcTopStrip");
    const topH = topStrip ? Math.ceil(topStrip.offsetHeight || 34) : 34;
    modal.style.setProperty("--psv-top-clear", `${topH + 8}px`);

    body.querySelectorAll("[style*='--psv-card-scale']").forEach((el) => {
      el.style.setProperty("--psv-card-scale", "1");
    });
    body.querySelectorAll(".psv-hero-title").forEach((h) => h.style.removeProperty("font-size"));

    if (window.innerWidth <= 960) {
      modal.style.setProperty("--psv-fit-scale", "1");
      if (body.classList.contains("is-qa-live-mode")) fitLiveQaSpotlightText();
      return;
    }

    if (
      body.classList.contains("is-qa-live-mode") ||
      body.classList.contains("is-embedded-slide-mode") ||
      body.classList.contains("is-full-visual-mode")
    ) {
      modal.style.setProperty("--psv-fit-scale", "1");
      if (body.classList.contains("is-qa-live-mode")) fitLiveQaSpotlightText();
      return;
    }

    const availH = body.clientHeight;
    const availW = body.clientWidth;
    if (availH < 110 || availW < 240) return;

    const isRail = body.classList.contains("is-railway-mode");
    const textCol = body.querySelector(".psv-half169-text-col");

    body.setAttribute("data-measuring", "1");
    let lo = isRail ? 0.48 : 0.54;
    let hi = isRail ? 1.24 : 1.48;

    const fitsAtCurrentScale = () => {
      if (body.scrollHeight > availH + 2 || body.scrollWidth > availW + 3) return false;
      if (textCol) {
        if (textCol.scrollHeight > textCol.clientHeight + 2 || textCol.scrollWidth > textCol.clientWidth + 3) {
          return false;
        }
      }
      return true;
    };

    for (let i = 0; i < 12; i += 1) {
      const mid = (lo + hi) * 0.5;
      modal.style.setProperty("--psv-fit-scale", mid.toFixed(4));
      if (fitsAtCurrentScale()) lo = mid;
      else hi = mid;
    }

    const safeScale = Math.max(isRail ? 0.48 : 0.54, Math.min(isRail ? 1.2 : 1.44, lo * 0.968));
    modal.style.setProperty("--psv-fit-scale", safeScale.toFixed(4));
    body.removeAttribute("data-measuring");

    eliminateHeadingOrphans(body);
    fitIndividualStretchCards(body);
  }

  function scheduleFitSlideBody() {
    if (state.resizeRaf) cancelAnimationFrame(state.resizeRaf);
    state.resizeRaf = requestAnimationFrame(() => {
      state.resizeRaf = 0;
      fitCurrentSlideBody();
    });
  }

  /* ---------- Backdrop Update ---------- */
  function isFullStageSlide(slide) {
    if (!slide) return false;
    return Boolean(slide.type === "embedded-slide" || slide.type === "full-visual" || slide.fullStage);
  }

  function updateBackdropForSlide(slide) {
    const modal = document.getElementById("panelDeckModal");
    if (!modal || !slide) return;
    modal.setAttribute("data-theme", state.themeMode);
    modal.setAttribute("data-slide-type", slide.type || "");
    modal.setAttribute("data-backdrop", "cinema");

    const isTimeline = Boolean(slide.type === "timeline" && Array.isArray(slide.milestones) && slide.milestones.length);
    modal.classList.toggle("is-multi-station-bg", isTimeline);
    modal.classList.toggle("is-qa-stage", slide.type === "qa");
    modal.classList.toggle("is-fullstage-slide", isFullStageSlide(slide));

    const multiWall = document.getElementById("psvMultiBgWall");
    if (multiWall) {
      if (isTimeline && state.themeMode === "uhc-cinema") {
        const wallItems = Array.isArray(slide.wallPhotos) && slide.wallPhotos.length ? slide.wallPhotos : [];
        multiWall.hidden = false;
        multiWall.style.setProperty("--psv-wall-cols", String(Math.max(1, wallItems.length)));
        multiWall.innerHTML = wallItems
          .map(
            (wp, wIdx) => `
            <div class="psv-mbg-col" data-wall-col="${wIdx}" data-wall-pin="${typeof wp.pinIdx === "number" ? wp.pinIdx : wIdx}">
              <div class="psv-mbg-photo" style="background-image:url('${IMG_DIR}/${esc(wp.img)}?v=${ASSET_VER}')"></div>
              ${wp.label ? `<span class="psv-mbg-cap">${esc(wp.label)}</span>` : ""}
            </div>
          `
          )
          .join("");
      } else {
        multiWall.hidden = true;
      }
    }

    const bgFile = slide.bg || "bg_ps14_caring_home.jpg";
    const kbCls = slide.kb || "kb-a";
    const nextUrl = `${IMG_DIR}/${bgFile}?v=${ASSET_VER}`;
    const slot0 = document.getElementById("psvBgSlot0");
    const slot1 = document.getElementById("psvBgSlot1");
    if (slot0 && slot1 && state.currentBgUrl !== nextUrl) {
      state.currentBgUrl = nextUrl;
      const nextSlotIdx = state.activeBgSlot === 0 ? 1 : 0;
      const incoming = nextSlotIdx === 0 ? slot0 : slot1;
      const outgoing = nextSlotIdx === 0 ? slot1 : slot0;
      incoming.className = `psv-bg-slot ${kbCls}`;
      incoming.style.backgroundImage = `url("${nextUrl}")`;
      void incoming.offsetWidth;
      incoming.classList.add("is-active");
      outgoing.classList.remove("is-active");
      state.activeBgSlot = nextSlotIdx;
    }
  }

  /* ---------- Slide Archetype HTML Renderers (All Images Auto-Fit to Top-Half 16:9) ---------- */
  function buildQaSpotTopHtml(qList, focusIdx) {
    const total = qList.length;
    if (total === 0) {
      return `
        <div class="psv-qa-spot-meta-left">
          <span class="psv-qa-live-pill"><span class="psv-qa-live-dot"></span>LIVE DIALOGUE</span>
          <span class="psv-qa-author-badge">กำลังเปิดรับคำถามและข้อเสนอจากฟลอร์ (0 ข้อ)</span>
        </div>
        <span class="psv-qa-clicker-status is-all-done">🖱️ คลิกเมาส์ หรือกด Clicker (→) เพื่อไป Key Takeaway</span>
      `;
    }
    const cur = qList[focusIdx] || qList[0];
    const remaining = Math.max(0, total - 1 - focusIdx);
    const authorTxt = cur.author ? `👤 ${cur.author}` : "👤 ผู้เข้าร่วมห้องย่อย PS1.4";
    const timeTxt = formatBangkokClock(cur.ts);
    const likeBadge = cur.likeCount > 0 ? `<span class="psv-qa-author-badge">❤️ ${cur.likeCount}</span>` : "";
    const statusHtml =
      remaining > 0
        ? `<span class="psv-qa-clicker-status">🕹️ Clicker (→) ข้อถัดไป · เหลืออีก ${remaining} ข้อ</span>`
        : `<span class="psv-qa-clicker-status is-all-done">✓ ครบทุกข้อแล้ว · Clicker (→) ไป Key Takeaway</span>`;

    return `
      <div class="psv-qa-spot-meta-left">
        <span class="psv-qa-live-pill"><span class="psv-qa-live-dot"></span>LIVE</span>
        <span class="psv-qa-counter-pill">ประเด็นที่ ${focusIdx + 1} / ${total}</span>
        ${cur.target ? `<span class="psv-qa-target-badge">🎤 ถึง: ${esc(cur.target)}</span>` : ""}
        <span class="psv-qa-author-badge">${esc(authorTxt)}${timeTxt ? ` · ${esc(timeTxt)}` : ""}</span>
        ${likeBadge}
      </div>
      ${statusHtml}
    `;
  }

  function buildQaSpotFootHtml(qList, focusIdx) {
    const total = qList.length;
    const pillsHtml =
      total > 0
        ? qList
            .map((q, idx) => {
              const isCur = idx === focusIdx;
              const isViewed = state.qaViewedIds.has(q.id);
              const cls = isCur ? " is-current" : isViewed ? " is-viewed" : " is-unread";
              return `<button type="button" class="psv-qa-q-pill${cls}" data-psv-qa-idx="${idx}" title="${esc(q.text.slice(0, 80))}">#${idx + 1}${isViewed && !isCur ? " ✓" : ""}</button>`;
            })
            .join("")
        : `<span style="font-size:12.5px;color:#cbd5e1;font-weight:600">สแกน QR ขวามือ หรือกดปุ่ม ✍️ ส่งคำถามสด เพื่อส่งประเด็นแรกขึ้นจอเวที</span>`;

    const cur = total > 0 ? qList[focusIdx] : null;
    const stepBtnsHtml =
      total > 1
        ? `
          <button type="button" class="psv-qa-step-btn" data-psv-act="qa-prev-item" ${focusIdx <= 0 ? "disabled" : ""}>‹ ก่อนหน้า</button>
          <button type="button" class="psv-qa-step-btn" data-psv-act="qa-next-item" ${focusIdx >= total - 1 ? "disabled" : ""}>ถัดไป ›</button>
        `
        : "";
    const hideBtnHtml =
      cur && (state.isModerator || state.modDrawerOpen)
        ? `<button type="button" class="psv-qa-step-btn" data-psv-act="hide-current-qa" title="ซ่อนข้อความนี้">✕ ซ่อน</button>`
        : "";

    return `
      <div class="psv-qa-queue-strip" id="psvQaQueueStrip">${pillsHtml}</div>
      <div class="psv-qa-mouse-actions">
        ${stepBtnsHtml}
        <button type="button" class="psv-qa-step-btn psv-qa-ask-btn" data-psv-act="open-qa-composer">✍️ ส่งคำถามสด</button>
        ${hideBtnHtml}
        <button type="button" class="psv-qa-skip-slide-btn" data-psv-act="force-next-slide">🖱️ ไป Key Takeaway ›</button>
      </div>
    `;
  }

  function refreshLiveQaStageChromeInPlace(qList) {
    const topEl = document.getElementById("psvQaSpotTop");
    const footEl = document.getElementById("psvQaSpotFoot");
    if (topEl) topEl.innerHTML = buildQaSpotTopHtml(qList, state.qaFocusIdx);
    if (footEl) footEl.innerHTML = buildQaSpotFootHtml(qList, state.qaFocusIdx);
  }

  function renderSpeakerDicutRightColHtml(slide) {
    const md = slide.medallion || {};
    const haloList = Array.isArray(slide.haloLogos) ? slide.haloLogos.slice(0, 4) : [];
    const haloHtml = haloList
      .map(
        (hl, hIdx) => `
        <button type="button" class="psv-dicut-halo-chip" data-halo-pos="${hIdx}" data-org-key="${esc(hl.key || "")}" title="คลิกดูสถานี: ${esc(hl.label || "")}">
          <img src="${IMG_DIR}/${esc(hl.logo)}?v=${ASSET_VER}" alt="${esc(hl.label || "")}" />
          <span>${esc(hl.label || "")}</span>
        </button>
      `
      )
      .join("");

    if (slide.dicutImg) {
      const dicutSrc = `${IMG_DIR}/${esc(slide.dicutImg)}?v=${ASSET_VER}`;
      return `
        <aside class="psv-spk-dicut-col" aria-label="${esc(slide.title)}">
          <div class="psv-spk-dicut-aura" aria-hidden="true"></div>
          <div class="psv-spk-dicut-orbit" aria-hidden="true"></div>
          ${haloHtml ? `<div class="psv-spk-dicut-halos">${haloHtml}</div>` : ""}
          <div class="psv-dicut-media-fit">
            <img class="psv-dicut-fit-img" src="${dicutSrc}" alt="${esc(slide.title)}" decoding="async" />
          </div>
          <div class="psv-spk-dicut-caption">
            <span class="psv-spk-dicut-slot">🕒 ${esc(md.slot || "")}</span>
            <strong class="psv-spk-dicut-lens">${esc(md.lens || "")}</strong>
          </div>
        </aside>
      `;
    }

    const loopsHtml = (md.loops || [])
      .map((lp) => `<span class="psv-spk-med-loop-chip">${esc(lp)}</span>`)
      .join("");
    return `
      <aside class="psv-spk-dicut-col is-medallion-fallback">
        <div class="psv-spk-medallion">
          <div class="psv-spk-med-avatar">${
            md.photo ? `<img src="${esc(md.photo)}" alt="${esc(slide.title)}" />` : esc(md.initials || "SP")
          }</div>
          <span class="psv-spk-med-slot">🕒 ${esc(md.slot || "")}</span>
          <div class="psv-spk-med-lens">${esc(md.lens || "")}</div>
          <div class="psv-spk-med-org">${esc(md.org || "")}</div>
          ${loopsHtml ? `<div class="psv-spk-med-loops">${loopsHtml}</div>` : ""}
        </div>
      </aside>
    `;
  }

  function renderSlideInnerHtml(slide) {
    if (slide.type === "cover") {
      const castHtml = (slide.cast || [])
        .map((c) => {
          const avatarHtml = c.photo
            ? `<img class="psv-cast-avatar" src="${esc(c.photo)}" alt="${esc(c.name)}" />`
            : `<span class="psv-cast-avatar">${esc(c.initials || "SP")}</span>`;
          const modCls = c.isModerator ? " is-moderator" : "";
          return `
            <div class="psv-cast-chip${modCls}">
              ${avatarHtml}
              <div class="psv-cast-meta">
                ${c.groupTag ? `<span class="psv-cast-tag">${esc(c.groupTag)}</span>` : ""}
                <span class="psv-cast-name">${esc(c.name)}</span>
                <span class="psv-cast-role">${esc(c.role)}</span>
              </div>
            </div>
          `;
        })
        .join("");

      return `
        <div class="psv-half169-split is-cover-split">
          <div class="psv-half169-text-col">
            <div class="psv-kicker-row">
              <span class="psv-kicker-badge"><span class="psv-k-bar"></span>${esc(slide.kicker)}</span>
              ${slide.kickerSub ? `<span class="psv-kicker-sub">${esc(slide.kickerSub)}</span>` : ""}
            </div>
            <div style="display:flex;flex-direction:column;gap:calc(6px * var(--psv-eff-scale))">
              <h2 class="psv-hero-title is-bilingual-cover">${esc(slide.title)}</h2>
              ${slide.enSubtitle ? `<p class="psv-en-subtitle">${esc(slide.enSubtitle)}</p>` : ""}
            </div>
            <div class="psv-cast-strip">${castHtml}</div>
          </div>
          <figure class="psv-half169-fig-card is-uhc-emblem-card">
            <div class="psv-sf-media-box">
              <img class="psv-sf-img" src="${IMG_DIR}/uhc2026_hands_real.png?v=${ASSET_VER}" alt="UHC 2026 Shared Ownership" />
            </div>
            <figcaption class="psv-emblem-logos-bar">
              <img src="${IMG_DIR}/uhc_conference_logo.png?v=${ASSET_VER}" alt="National UHC Conference" />
              <img src="${IMG_DIR}/logo_ihpp25.png?v=${ASSET_VER}" alt="IHPP 25" />
              <img src="${IMG_DIR}/logo_rama_hpsr.png?v=${ASSET_VER}" alt="HPSR Ramathibodi" />
              <img src="${IMG_DIR}/logo_nhf_real.png?v=${ASSET_VER}" alt="มูลนิธิสาธารณสุขแห่งชาติ (มสช.)" />
            </figcaption>
          </figure>
        </div>
      `;
    }

    if (slide.type === "objectives") {
      const loHtml = (slide.objectives || [])
        .map(
          (o) => `
          <div class="psv-lo-card">
            <div class="psv-lo-head">
              <span class="psv-lo-num">${esc(o.num)}</span>
              ${o.tag ? `<span class="psv-lo-tag">${esc(o.tag)}</span>` : ""}
            </div>
            <p class="psv-lo-text">${esc(o.text)}</p>
          </div>
        `
        )
        .join("");
      return `
        <div class="psv-kicker-row">
          <span class="psv-kicker-badge"><span class="psv-k-bar"></span>${esc(slide.kicker)}</span>
          ${slide.kickerSub ? `<span class="psv-kicker-sub">${esc(slide.kickerSub)}</span>` : ""}
        </div>
        ${slide.stemLead ? `<p class="psv-lo-stem">${esc(slide.stemLead)}</p>` : ""}
        <div class="psv-lo-grid">${loHtml}</div>
      `;
    }

    if (slide.type === "policy-story") {
      const periodsHtml = (slide.periods || [])
        .map(
          (p, idx) => `
          <article class="psv-pol-card${p.highlight ? " is-highlight" : ""}" data-psv-pol-zoom="${idx}" title="คลิกเพื่อขยายอ่านจังหวะ ${esc(p.year)}">
            <div style="display:flex;flex-direction:column;gap:calc(5px * var(--psv-eff-scale))">
              <div class="psv-pol-yr">
                <span>พ.ศ. ${esc(p.year)}</span>
                <span class="psv-pol-budget">${esc(p.budget)}</span>
              </div>
              <p class="psv-pol-decision">${esc(p.decision)}</p>
            </div>
            <p class="psv-pol-problem">${esc(p.problem)}</p>
          </article>
        `
        )
        .join("");

      const lawsHtml = (slide.laws || [])
        .map(
          (lw) => `
          <div class="psv-law-pill${lw.isGap ? " is-gap" : ""}">
            <span class="psv-law-code">${esc(lw.code)}</span>
            <span class="psv-law-desc">${esc(lw.desc)}</span>
          </div>
        `
        )
        .join("");

      const headerLogosHtml = Array.isArray(slide.headerLogos) && slide.headerLogos.length
        ? `<div class="psv-policy-logos">${slide.headerLogos
            .map(
              (lg) =>
                `<span class="psv-policy-logo-badge is-${esc(lg.kind || "rect")}"><img src="${IMG_DIR}/${esc(lg.img)}?v=${ASSET_VER}" alt="${esc(lg.alt || "")}" /></span>`
            )
            .join("")}</div>`
        : "";

      return `
        <div class="psv-policy-top-bar">
          <div class="psv-policy-head-left">
            <div class="psv-kicker-row">
              <span class="psv-kicker-badge"><span class="psv-k-bar"></span>${esc(slide.kicker)}</span>
              ${slide.kickerSub ? `<span class="psv-kicker-sub">${esc(slide.kickerSub)}</span>` : ""}
            </div>
            <h2 class="psv-hero-title is-compact-title">${esc(slide.title)}</h2>
          </div>
          ${headerLogosHtml}
        </div>
        <div class="psv-policy-wrap">
          <div class="psv-policy-rail">${periodsHtml}</div>
          <div class="psv-law-strip">${lawsHtml}</div>
        </div>
      `;
    }

    if (slide.type === "loops-matrix") {
      const fBlocks = Array.isArray(slide.figBlocks) && slide.figBlocks.length
        ? slide.figBlocks
        : [{ id: "main", pill: "กรอบ 4PW & 3 Loops", img: slide.figImg || "fig_loops_all.png", caption: slide.captionTh || "" }];
      const fIdx = Math.max(0, Math.min(fBlocks.length - 1, state.activeFigIdx || 0));
      const curFig = fBlocks[fIdx];
      const activeLoopNum = fIdx === 1 ? "1" : fIdx === 2 ? "2" : fIdx === 3 ? "3" : "";
      const stepBannerMap = {
        "": "ขั้นที่ 1/4 · ภาพรวมทั้ง 3 ระดับ (คลิก ถัดไป › เพื่อเจาะทีละ Loop)",
        "1": "ขั้นที่ 2/4 · เน้นระดับที่ 1: Single-Loop (Reacting · ม.47)",
        "2": "ขั้นที่ 3/4 · เน้นระดับที่ 2: Double-Loop (Reframing · ม.18(8))",
        "3": "ขั้นที่ 4/4 · เน้นระดับที่ 3: Triple-Loop (Transforming · ม.18(9))"
      };
      const stepHintTxt = fIdx <= 3 ? stepBannerMap[activeLoopNum] : curFig.pill;

      const loopsHtml = (slide.loops || [])
        .map((lp) => {
          const isSpot = activeLoopNum !== "" && String(lp.loop) === activeLoopNum;
          const isDim = activeLoopNum !== "" && String(lp.loop) !== activeLoopNum;
          const cardCls = `psv-loop-card${isSpot ? " is-loop-spotlight" : ""}${isDim ? " is-loop-dimmed" : ""}`;
          return `
          <article class="${cardCls}" data-loop="${esc(lp.loop)}" data-psv-loop-step="${esc(lp.loop)}" title="คลิกเพื่อเน้นระดับที่ ${esc(lp.loop)}">
            <div class="psv-loop-top">
              <span class="psv-loop-badge">${esc(lp.badge)}</span>
              <div class="psv-loop-law-wrap">
                <span class="psv-loop-law">${esc(lp.law)}</span>
                ${
                  typeof lp.targetSlideIdx === "number"
                    ? `<button type="button" class="psv-loop-jump-chip" data-psv-idx="${lp.targetSlideIdx}" title="ข้ามไปดูโจทย์สังเคราะห์ระดับที่ ${esc(lp.loop)}">ระดับ ${esc(lp.loop)} ↗</button>`
                    : ""
                }
              </div>
            </div>
            <h3 class="psv-loop-title">${esc(lp.title)}</h3>
            <div class="psv-loop-row">
              <span class="psv-loop-lbl">คำถามหลัก</span>
              <span class="psv-loop-val">${escHl(lp.question, lp.hlPhrases)}</span>
            </div>
            <div class="psv-loop-row">
              <span class="psv-loop-lbl">สิ่งที่เปลี่ยน</span>
              <span class="psv-loop-val">${escHl(lp.changes, lp.hlPhrases)}</span>
            </div>
          </article>
        `;
        })
        .join("");

      const figTabsHtml = fBlocks
        .map(
          (fb, idx) =>
            `<button type="button" class="psv-sf-ev-pill${idx === fIdx ? " is-active" : ""}" data-psv-fig-tab="${idx}">${esc(fb.pill)}</button>`
        )
        .join("");

      return `
        <div class="psv-half169-split is-loops-split" data-active-loop="${esc(activeLoopNum)}">
          <div class="psv-half169-text-col">
            <div class="psv-kicker-row">
              <span class="psv-kicker-badge${activeLoopNum ? " is-loop-kicker" : ""}" ${activeLoopNum ? `data-loop-tier="${esc(activeLoopNum)}"` : ""}><span class="psv-k-bar"></span>${esc(slide.kicker)}</span>
              <span class="psv-loop-step-indicator" data-loop-tier="${esc(activeLoopNum || "0")}">${esc(stepHintTxt)}</span>
            </div>
            <h2 class="psv-hero-title is-compact-title">${esc(slide.title)}</h2>
            <div class="psv-loops-grid">${loopsHtml}</div>
          </div>
          <figure class="psv-half169-fig-card is-loop-fig" ${activeLoopNum ? `data-loop-tier="${esc(activeLoopNum)}"` : ""}>
            <div class="psv-sf-ev-bar">
              ${figTabsHtml}
              <button type="button" class="psv-sf-ev-pill" data-psv-act="zoom-takeaway-fig" title="ขยายดูแผนภาพเต็มจอ">🔍 ขยาย</button>
            </div>
            <div class="psv-sf-media-box" data-psv-act="zoom-takeaway-fig" title="คลิกเพื่อขยายแผนภาพเต็มจอ">
              <img class="psv-sf-img" src="${IMG_DIR}/${esc(curFig.img)}?v=${ASSET_VER}" alt="${esc(curFig.caption || slide.title)}" />
            </div>
            ${curFig.caption ? `<figcaption class="psv-sf-caption">${esc(curFig.caption)}</figcaption>` : ""}
          </figure>
        </div>
      `;
    }

    if (slide.type === "timeline") {
      const milestones = slide.milestones || [];
      const totalSt = Math.max(1, milestones.length);
      const zzCols = totalSt === 5 ? 15 : totalSt * 2 + 1;
      const pinCols5 = [2, 5, 8, 11, 14];
      const cardSpans5 = ["1 / span 5", "3 / span 5", "6 / span 5", "9 / span 5", "11 / span 5"];

      let pinCellsHtml = "";
      let cardsHtml = "";
      milestones.forEach((m, i) => {
        const isTop = i % 2 === 0;
        const posCls = isTop ? "is-top" : "is-bottom";
        const pinCol = totalSt === 5 ? pinCols5[i] : i * 2 + 2;
        const cardSpan = totalSt === 5 ? cardSpans5[i] : `${Math.max(1, pinCol - 1)} / span 4`;
        const numStr = String(i + 1).padStart(2, "0");

        pinCellsHtml += `
          <div class="psv-zz-pin-cell ${posCls}" data-pin-cell="${i}" style="--pin-col:${pinCol}">
            <div class="psv-zz-stem" aria-hidden="true"></div>
            <button type="button" class="psv-zz-node" data-psv-zoom-pin="${i}">📍 ${numStr}</button>
          </div>
        `;
        const logoBadge = m.logo
          ? `<span class="psv-pin-logo-pill"><img src="${IMG_DIR}/${esc(m.logo)}?v=${ASSET_VER}" alt="${esc(m.logoLabel || "")}" /></span>`
          : "";
        const quoteHtml = m.quote
          ? `<blockquote class="psv-pin-quote">${m.quoteLabel ? `<span class="psv-pin-quote-lbl">${esc(m.quoteLabel)}</span>` : ""}${esc(m.quote)}</blockquote>`
          : "";

        cardsHtml += `
          <article class="psv-pin-card ${posCls}" data-psv-zoom-pin="${i}" data-pin-org="${esc(m.orgKey || "")}" style="--card-col:${cardSpan};--mob-order:${i}">
            <div class="psv-pin-head">
              <span class="psv-pin-yr-badge">📍 ${numStr} · ${esc(m.year || "")}${m.shortStop ? ` · ${esc(m.shortStop)}` : ""}</span>
              ${logoBadge}
            </div>
            ${m.headline ? `<h3 class="psv-pin-headline">${esc(m.headline)}</h3>` : ""}
            <p class="psv-pin-text">${esc(m.text || "")}</p>
            ${quoteHtml}
          </article>
        `;
      });

      return `
        <div class="psv-half169-split is-spk-timeline-split">
          <div class="psv-half169-text-col">
            <div class="psv-kicker-row">
              <span class="psv-kicker-badge"><span class="psv-k-bar"></span>${esc(slide.kicker)}</span>
              ${slide.kickerSub ? `<span class="psv-kicker-sub">${esc(slide.kickerSub)}</span>` : ""}
            </div>
            <div class="psv-spk-head-bar" style="display:flex;align-items:center;justify-content:space-between;gap:10px;flex-wrap:wrap">
              <div style="display:flex;flex-direction:column;gap:2px;min-width:0">
                <h2 class="psv-hero-title is-compact-title">${esc(slide.title)}</h2>
                ${slide.roleSubtitle ? `<p class="psv-spk-role-sub">${esc(slide.roleSubtitle)}</p>` : ""}
              </div>
              ${
                typeof slide.extraDeckIdx === "number"
                  ? `<button type="button" class="psv-sf-ev-pill is-active" data-psv-idx="${slide.extraDeckIdx}" title="เปิดสไลด์ประกอบการนำเสนอ">${esc(slide.extraDeckLabel || "📊 เปิดสไลด์นำเสนอ")}</button>`
                  : ""
              }
            </div>
            <div class="psv-pin-zigzag" style="--psv-zz-cols:${zzCols}">
              <div class="psv-zz-track-bar" aria-hidden="true"></div>
              ${pinCellsHtml}
              ${cardsHtml}
            </div>
            ${slide.footnote ? `<div class="psv-footnote-whisper">${esc(slide.footnote)}</div>` : ""}
          </div>
          ${renderSpeakerDicutRightColHtml(slide)}
        </div>
      `;
    }

    if (slide.type === "pb-overview") {
      const gapCls = slide.isGapTraps ? " is-gap-trap" : "";
      const itemsHtml = (slide.items || [])
        .map((it) => {
          const hasJump = typeof it.targetSlideIdx === "number";
          const tag = hasJump ? "button" : "div";
          const attrs = hasJump
            ? `type="button" class="psv-pbo-pill-card${gapCls}" data-psv-idx="${it.targetSlideIdx}"`
            : `class="psv-pbo-pill-card${gapCls}" style="cursor:default"`;
          return `
          <${tag} ${attrs}>
            <span class="psv-pbo-num">${esc(it.num)}</span>
            <div class="psv-pbo-copy">
              <strong>${esc(it.title)}</strong>
              <span>${esc(it.sub)}</span>
            </div>
          </${tag}>
        `;
        })
        .join("");

      return `
        <div class="psv-half169-split is-pbo-split">
          <div class="psv-half169-text-col">
            <div class="psv-kicker-row">
              <span class="psv-kicker-badge"><span class="psv-k-bar"></span>${esc(slide.kicker)}</span>
            </div>
            <h2 class="psv-hero-title is-compact-title">${esc(slide.title)}</h2>
            <p class="psv-pbo-lead">${esc(slide.leadParagraph || "")}</p>
            ${slide.leadParagraph2 ? `<p class="psv-pbo-lead is-pbo-lead2">${esc(slide.leadParagraph2)}</p>` : ""}
            <div class="psv-pbo-list">${itemsHtml}</div>
          </div>
          <figure class="psv-half169-fig-card">
            <div class="psv-sf-ev-bar">
              <span class="psv-sf-ev-pill is-active">${slide.isGapTraps ? "Synthesized CLD · Status Quo" : "ภาพความเชื่อมโยงระบบ (CLD)"}</span>
              <button type="button" class="psv-sf-ev-pill" data-psv-act="zoom-takeaway-fig">🔍 ขยายเต็มจอ</button>
            </div>
            <div class="psv-sf-media-box" data-psv-act="zoom-takeaway-fig" title="คลิกเพื่อขยายแผนภาพเต็มจอ">
              <img class="psv-sf-img" src="${IMG_DIR}/${esc(slide.figImg || "fig_4pw_cld.png")}?v=${ASSET_VER}" alt="${esc(slide.captionTh || slide.title)}" />
            </div>
            ${slide.captionTh ? `<figcaption class="psv-sf-caption">${esc(slide.captionTh)}</figcaption>` : ""}
          </figure>
        </div>
      `;
    }

    if (slide.type === "pb-pathway") {
      const total = slide.totalSteps || 5;
      const cur = slide.stepNum || 1;
      const baseIdx = typeof slide.firstStepSlideIdx === "number" ? slide.firstStepSlideIdx : 9;
      let stepBtns = `<button type="button" class="psv-pb-step-chip" data-psv-idx="${slide.overviewSlideIdx || 8}">← ภาพรวม CLD</button>`;
      for (let s = 1; s <= total; s += 1) {
        stepBtns += `<button type="button" class="psv-pb-step-chip${s === cur ? " is-active" : ""}" data-psv-idx="${baseIdx + s - 1}">แนวทาง ${s}</button>`;
      }

      return `
        <div class="psv-kicker-row" style="justify-content:space-between">
          <div style="display:flex;align-items:center;gap:8px;flex-wrap:wrap">
            <span class="psv-kicker-badge"><span class="psv-k-bar"></span>${esc(slide.kicker)}</span>
            ${slide.kickerSub ? `<span class="psv-kicker-sub">${esc(slide.kickerSub)}</span>` : ""}
          </div>
          <div class="psv-pb-step-bar">${stepBtns}</div>
        </div>
        <h2 class="psv-hero-title is-pb-pathway-title">${esc(slide.title)}</h2>
        ${slide.lead ? `<p class="psv-pb-dynamic-lead">🔄 ${esc(slide.lead)}</p>` : ""}
        <div class="psv-pb-compare-grid">
          <article class="psv-pb-box is-risk">
            <div class="psv-pb-box-head">⚖️ ${esc(slide.riskTitle || "ผลข้างเคียงที่ต้องระวังเมื่อกติกาและระบบรองรับยังไม่ขยับตาม")}</div>
            ${slide.paradoxQuote ? `<blockquote class="psv-pb-paradox-quote">${esc(slide.paradoxQuote)}</blockquote>` : ""}
            <p class="psv-pb-box-text">${esc(slide.riskText || "")}</p>
          </article>
          <article class="psv-pb-box is-enable">
            <div class="psv-pb-box-head">🌱 ${esc(slide.enableTitle || "เงื่อนไขที่ควรส่งเสริมเพื่อพลิกเป็นพลังหนุนเสริม")}</div>
            <p class="psv-pb-box-text">${esc(slide.enableText || "")}</p>
          </article>
        </div>
      `;
    }

    if (slide.type === "key-charter-pb-1") {
      const reasonsHtml = (slide.reasons || [])
        .map(
          (r) => `
          <article class="psv-cpb-card">
            <div class="psv-cpb-head">
              <span class="psv-lo-num">${esc(r.num)}</span>
              <span class="psv-lo-tag">${esc(r.tag)}</span>
            </div>
            <h3 class="psv-cpb-title">${esc(r.title)}</h3>
            <p class="psv-cpb-desc">${esc(r.desc)}</p>
          </article>
        `
        )
        .join("");

      return `
        <div class="psv-kicker-row">
          <span class="psv-kicker-badge"><span class="psv-k-bar"></span>${esc(slide.kicker)}</span>
          ${slide.kickerSub ? `<span class="psv-kicker-sub">${esc(slide.kickerSub)}</span>` : ""}
        </div>
        <h2 class="psv-hero-title is-compact-title">${esc(slide.title)}</h2>
        <div class="psv-cpb-thesis-banner">${esc(slide.coreThesis || "")}</div>
        <div class="psv-cpb-reasons-grid">${reasonsHtml}</div>
      `;
    }

    if (slide.type === "key-charter-pb-2") {
      const rowsHtml = (slide.pairingRows || [])
        .map(
          (r) => `
          <tr>
            <td><strong>${esc(r.mech)}</strong></td>
            <td><span class="psv-cpb-role-pill">${esc(r.role)}</span></td>
            <td>${esc(r.example)}</td>
          </tr>
        `
        )
        .join("");

      const chHtml = (slide.channels || [])
        .map(
          (ch, idx) => `
          <article class="psv-cpb-chan-card${idx === 0 ? " is-featured" : ""}">
            <span class="psv-cpb-chan-badge">${esc(ch.badge)}</span>
            <h3 class="psv-cpb-chan-title">${esc(ch.title)}</h3>
            <p class="psv-cpb-chan-desc">${esc(ch.desc)}</p>
          </article>
        `
        )
        .join("");

      return `
        <div class="psv-kicker-row">
          <span class="psv-kicker-badge"><span class="psv-k-bar"></span>${esc(slide.kicker)}</span>
          ${slide.kickerSub ? `<span class="psv-kicker-sub">${esc(slide.kickerSub)}</span>` : ""}
        </div>
        <h2 class="psv-hero-title is-compact-title">${esc(slide.title)}</h2>
        <div class="psv-cpb-two-col">
          <div class="psv-cpb-table-box">
            <div class="psv-cpb-sec-lbl">🔗 แนวทางการเชื่อม 2 เครื่องมือเข้าด้วยกันในระดับพื้นที่</div>
            <table class="psv-cpb-table">
              <thead>
                <tr><th>กลไก</th><th>บทบาทหน้าที่</th><th>ตัวอย่างการนำไปใช้จริง</th></tr>
              </thead>
              <tbody>${rowsHtml}</tbody>
            </table>
          </div>
          <div class="psv-cpb-chan-stack">
            <div class="psv-cpb-sec-lbl">🚀 ช่องทางงบประมาณในไทยที่เชื่อม Agenda Setting × PB ได้ทันที</div>
            ${chHtml}
          </div>
        </div>
      `;
    }

    if (slide.type === "q-synthesis-overview") {
      const lvCards = (slide.levels || [])
        .map(
          (lv) => `
          <article class="psv-qsyn-card" data-loop-tier="${esc(lv.level)}" data-psv-idx="${lv.targetSlideIdx}" title="คลิกเพื่ออ่านประโยคคำถามสังเคราะห์ฉบับเต็มระดับที่ ${esc(lv.level)}">
            <div class="psv-qsyn-card-top">
              <div style="display:flex;align-items:center;gap:6px;flex-wrap:wrap">
                <span class="psv-lo-num">ระดับ ${esc(lv.level)}</span>
                ${lv.loopTag ? `<span class="psv-loop-tier-pill" data-loop-tier="${esc(lv.level)}">${esc(lv.loopTag)}</span>` : ""}
              </div>
              <span class="psv-qsyn-law-tag">${esc(lv.badge.replace(/^ระดับที่ \d+\s*·\s*/, ""))}</span>
            </div>
            <h3 class="psv-qsyn-card-title">${esc(lv.title)}</h3>
            <p class="psv-qsyn-aim"><strong>🎯 มุ่งถามว่า:</strong> ${esc(lv.aim)}</p>
            <div class="psv-qsyn-constraint">${esc(lv.constraints)}</div>
          </article>
        `
        )
        .join("");

      if (slide.figImg) {
        return `
          <div class="psv-half169-split is-loops-split">
            <div class="psv-half169-text-col">
              <div class="psv-kicker-row">
                <span class="psv-kicker-badge"><span class="psv-k-bar"></span>${esc(slide.kicker)}</span>
              </div>
              <h2 class="psv-hero-title is-compact-title">${esc(slide.title)}</h2>
              <div class="psv-qsyn-grid is-stacked-3">${lvCards}</div>
            </div>
            <figure class="psv-half169-fig-card">
              <div class="psv-sf-ev-bar" style="justify-content:space-between">
                <span class="psv-sf-ev-pill is-active">วงจร 3 Loops · What / How / Who</span>
                <button type="button" class="psv-sf-ev-pill" data-psv-act="zoom-takeaway-fig">🔍 ขยายเต็มจอ</button>
              </div>
              <div class="psv-sf-media-box" data-psv-act="zoom-takeaway-fig" title="คลิกเพื่อขยายแผนภาพเต็มจอ">
                <img class="psv-sf-img" src="${IMG_DIR}/${esc(slide.figImg)}?v=${ASSET_VER}" alt="${esc(slide.captionTh || slide.title)}" />
              </div>
              ${slide.captionTh ? `<figcaption class="psv-sf-caption">${esc(slide.captionTh)}</figcaption>` : ""}
            </figure>
          </div>
        `;
      }

      return `
        <div class="psv-kicker-row">
          <span class="psv-kicker-badge"><span class="psv-k-bar"></span>${esc(slide.kicker)}</span>
          ${slide.kickerSub ? `<span class="psv-kicker-sub">${esc(slide.kickerSub)}</span>` : ""}
        </div>
        <h2 class="psv-hero-title is-compact-title">${esc(slide.title)}</h2>
        ${slide.leadParagraph ? `<p class="psv-pbo-lead">${esc(slide.leadParagraph)}</p>` : ""}
        <div class="psv-qsyn-grid">${lvCards}</div>
      `;
    }

    if (slide.type === "q-synthesis-level") {
      const total = slide.totalLevels || 3;
      const cur = slide.levelNum || 1;
      const tier = slide.loopTier || cur;
      const baseIdx = typeof slide.firstLevelSlideIdx === "number" ? slide.firstLevelSlideIdx : 32;
      let stepBtns = `<button type="button" class="psv-pb-step-chip" data-psv-idx="${slide.overviewSlideIdx || 31}">← ภาพรวม</button>`;
      for (let s = 1; s <= total; s += 1) {
        stepBtns += `<button type="button" class="psv-pb-step-chip${s === cur ? " is-active" : ""}" data-psv-idx="${baseIdx + s - 1}">ระดับ ${s}</button>`;
      }
      if (typeof slide.ps14PromptIdx === "number") {
        stepBtns += `<button type="button" class="psv-pb-step-chip" data-psv-idx="${slide.ps14PromptIdx}">คำถามเสวนา ข้อ ${cur} →</button>`;
      }

      if (slide.figImg) {
        return `
          <div class="psv-half169-split is-statute-split" data-loop-tier="${tier}">
            <div class="psv-half169-text-col">
              <div class="psv-kicker-row" style="justify-content:space-between">
                <span class="psv-kicker-badge is-loop-kicker" data-loop-tier="${tier}"><span class="psv-k-bar"></span>${esc(slide.loopBadge || slide.kicker)}</span>
                <div class="psv-pb-step-bar">${stepBtns}</div>
              </div>
              <h2 class="psv-hero-title is-compact-title">${esc(slide.title)}</h2>
              <div class="psv-qsyn-aim-bar" data-loop-tier="${tier}">🎯 <strong>มุ่งถามว่า:</strong> ${esc(slide.aim || "")}</div>
              <div class="psv-qsyn-detail-stack">
                <article class="psv-qsyn-quote-card" data-loop-tier="${tier}">
                  <div class="psv-qsyn-sec-lbl">💬 โจทย์สังเคราะห์หลัก &amp; กรอบข้อจำกัด (Literature Review &amp; FGD)</div>
                  <p class="psv-qsyn-quote-text">${escHl(slide.coreQuestion || "", slide.hlPhrases, tier)}</p>
                </article>
                <article class="psv-qsyn-essence-card" data-loop-tier="${tier}">
                  <div class="psv-qsyn-sec-lbl">🔑 แก่นของการเรียนรู้ระดับที่ ${cur}</div>
                  <p class="psv-qsyn-essence-text">${escHl(slide.essence || "", slide.hlPhrases, tier)}</p>
                </article>
              </div>
            </div>
            <figure class="psv-half169-fig-card is-loop-fig-card" data-loop-tier="${tier}">
              <div class="psv-sf-ev-bar" style="justify-content:space-between">
                <span class="psv-sf-ev-pill is-active">★ Loop ระดับที่ ${cur} ที่ทำงาน</span>
                <div style="display:flex;gap:5px;align-items:center">
                  <button type="button" class="psv-sf-ev-pill" data-psv-act="next">ถัดไป ›</button>
                  <button type="button" class="psv-sf-ev-pill" data-psv-act="zoom-takeaway-fig">🔍 ขยายเต็มจอ</button>
                </div>
              </div>
              <div class="psv-sf-media-box" data-psv-act="zoom-takeaway-fig" title="คลิกเพื่อขยายแผนภาพ Loop ระดับที่ ${cur} เต็มจอ">
                <img class="psv-sf-img" src="${IMG_DIR}/${esc(slide.figImg)}?v=${ASSET_VER}" alt="${esc(slide.captionTh || slide.title)}" />
              </div>
              ${slide.captionTh ? `<figcaption class="psv-sf-caption">${esc(slide.captionTh)}</figcaption>` : ""}
            </figure>
          </div>
        `;
      }

      return `
        <div class="psv-kicker-row" style="justify-content:space-between">
          <div style="display:flex;align-items:center;gap:8px;flex-wrap:wrap">
            <span class="psv-kicker-badge"><span class="psv-k-bar"></span>${esc(slide.kicker)}</span>
          </div>
          <div class="psv-pb-step-bar">${stepBtns}</div>
        </div>
        <h2 class="psv-hero-title is-pb-pathway-title">${esc(slide.title)}</h2>
        <div class="psv-qsyn-aim-bar">🎯 <strong>มุ่งถามว่า:</strong> ${esc(slide.aim || "")}</div>
        <div class="psv-qsyn-detail-grid">
          <article class="psv-qsyn-quote-card">
            <div class="psv-qsyn-sec-lbl">💬 โจทย์สังเคราะห์หลัก &amp; กรอบข้อจำกัด (จากการทบทวนวรรณกรรมและ Focus Group Discussion)</div>
            <p class="psv-qsyn-quote-text">${esc(slide.coreQuestion || "")}</p>
          </article>
          <article class="psv-qsyn-essence-card">
            <div class="psv-qsyn-sec-lbl">🔑 แก่นของระดับนี้</div>
            <p class="psv-qsyn-essence-text">${esc(slide.essence || "")}</p>
          </article>
        </div>
      `;
    }

    if (slide.type === "embedded-slide") {
      const total = slide.totalPages || 1;
      const cur = slide.pageNum || 1;
      const baseIdx = typeof slide.firstPageIdx === "number" ? slide.firstPageIdx : state.slideIdx - (cur - 1);
      let pagePills = "";
      for (let p = 1; p <= total; p += 1) {
        pagePills += `<button type="button" class="psv-emb-page-pill${p === cur ? " is-active" : ""}" data-psv-idx="${baseIdx + p - 1}" title="ไปหน้าที่ ${p}/${total}">${p}</button>`;
      }

      return `
        <div class="psv-embedded-slide-wrap">
          <div class="psv-emb-head">
            <div class="psv-emb-head-left">
              <span class="psv-kicker-badge"><span class="psv-k-bar"></span>${esc(slide.deckBadge || slide.kicker)}</span>
              <span class="psv-emb-title" title="${esc(slide.title)}">${esc(slide.title)}</span>
            </div>
            <div class="psv-emb-head-right">
              <button type="button" class="psv-sf-ev-pill" data-psv-act="prev" title="หน้าก่อนหน้า (←)">‹</button>
              <div class="psv-emb-pips">${pagePills}</div>
              <button type="button" class="psv-sf-ev-pill is-active" data-psv-act="next" title="หน้าถัดไป (→)">ถัดไป ›</button>
              <button type="button" class="psv-sf-ev-pill" data-psv-act="zoom-takeaway-fig" title="ขยายเต็มจอ (Fit in Full Screen)">🔍 ขยายเต็มจอ</button>
              ${slide.deckPdfHref ? `<a class="psv-sf-ev-pill" href="${esc(slide.deckPdfHref)}" target="_blank" rel="noopener" title="เปิดไฟล์ PDF ต้นฉบับ">📄 PDF</a>` : ""}
              ${
                typeof slide.skipAfterIdx === "number"
                  ? `<button type="button" class="psv-sf-ev-pill is-skip-pill" data-psv-idx="${slide.skipAfterIdx}">${esc(slide.skipAfterLabel || "ข้ามชุดสไลด์ ›")}</button>`
                  : ""
              }
            </div>
          </div>
          <div class="psv-sf-media-box is-embedded-slide-box" data-psv-act="next" title="คลิกที่สไลด์หรือกดลูกศรขวา (→) เพื่อไปหน้าถัดไป · กด 🔍 ขยายเต็มจอที่มุมขวาบนได้">
            <img class="psv-sf-img is-embedded-slide-img" src="${IMG_DIR}/${esc(slide.figImg)}?v=${ASSET_VER}" alt="${esc(slide.captionTh || slide.title)}" loading="eager" decoding="sync" />
          </div>
        </div>
      `;
    }

    if (slide.type === "pacing") {
      const paceHtml = (slide.phases || [])
        .map(
          (p) => `
          <div class="psv-pace-card${p.featured ? " is-featured" : ""}">
            <span class="psv-pace-min">${esc(p.min)}</span>
            <h3 class="psv-pace-title">${esc(p.title)}</h3>
            <p class="psv-pace-desc">${esc(p.desc)}</p>
          </div>
        `
        )
        .join("");
      return `
        <div class="psv-kicker-row">
          <span class="psv-kicker-badge"><span class="psv-k-bar"></span>${esc(slide.kicker)}</span>
          ${slide.kickerSub ? `<span class="psv-kicker-sub">${esc(slide.kickerSub)}</span>` : ""}
        </div>
        <h2 class="psv-hero-title is-compact-title">${esc(slide.title)}</h2>
        <div class="psv-pacing-grid">${paceHtml}</div>
      `;
    }

    if (slide.type === "outline") {
      const qCardsHtml = (slide.coreQuestions || [])
        .map(
          (item) => `
          <button type="button" class="psv-outline-card" data-psv-idx="${item.targetSlideIdx}">
            <div class="psv-outline-head">
              <span class="psv-outline-badge">${esc(item.badge)}</span>
              ${item.phase ? `<span class="psv-outline-phase">${esc(item.phase)}</span>` : ""}
            </div>
            <h3 class="psv-outline-en">${esc(item.en)}</h3>
            <p class="psv-outline-th">${esc(item.th)}</p>
          </button>
        `
        )
        .join("");
      const qa = slide.qaBridge || {};
      const q5 = slide.closingQuestion || {};
      return `
        <div class="psv-kicker-row">
          <span class="psv-kicker-badge"><span class="psv-k-bar"></span>${esc(slide.kicker)}</span>
          ${slide.kickerSub ? `<span class="psv-kicker-sub">${esc(slide.kickerSub)}</span>` : ""}
        </div>
        <h2 class="psv-hero-title is-compact-title">${esc(slide.title)}</h2>
        <div class="psv-outline-wrap">
          <div class="psv-outline-q-grid">${qCardsHtml}</div>
          <div class="psv-outline-flow-row">
            <button type="button" class="psv-outline-card is-qa-bridge" data-psv-idx="${qa.targetSlideIdx || 41}">
              <div class="psv-outline-head">
                <span class="psv-outline-badge">${esc(qa.badge || "LIVE Q&A")}</span>
                ${qa.phase ? `<span class="psv-outline-phase">${esc(qa.phase)}</span>` : ""}
              </div>
              <h3 class="psv-outline-en">${esc(qa.en || "")}</h3>
              <p class="psv-outline-th">${esc(qa.th || "")}</p>
            </button>
            <div class="psv-outline-arrow" aria-hidden="true">→</div>
            <button type="button" class="psv-outline-card is-q5-finale" data-psv-idx="${q5.targetSlideIdx || 47}">
              <div class="psv-outline-head">
                <span class="psv-outline-badge">${esc(q5.badge || "CLOSING")}</span>
                ${q5.phase ? `<span class="psv-outline-phase">${esc(q5.phase)}</span>` : ""}
              </div>
              <h3 class="psv-outline-en">${esc(q5.en || "")}</h3>
              <p class="psv-outline-th">${esc(q5.th || "")}</p>
            </button>
          </div>
        </div>
      `;
    }

    if (slide.type === "prompt") {
      const total = slide.totalSteps || 5;
      const cur = slide.qStep || 1;
      const tier = slide.loopTier || 0;
      let pips = "";
      for (let i = 1; i <= total; i += 1) {
        if (i === 5) pips += `<span class="psv-q-qa-tag">Q&amp;A</span>`;
        const cls = i === cur ? " is-current" : i < cur ? " is-done" : "";
        pips += `<span class="psv-q-pip${cls}"></span>`;
      }
      const subs = Array.isArray(slide.subQuestions) ? slide.subQuestions : [];
      const subCardsHtml = subs
        .map(
          (sq, idx) => `
          <div class="psv-semi-q-item"${tier ? ` data-loop-tier="${tier}"` : ""}>
            <span class="psv-semi-q-bullet">${subs.length > 1 ? `0${idx + 1}` : `Q${cur}`}</span>
            <p class="psv-semi-q-text">${tier ? escHl(sq, slide.hlPhrases, tier) : esc(sq)}</p>
          </div>
        `
        )
        .join("");

      if (slide.figImg && tier) {
        return `
          <div class="psv-half169-split is-statute-split" data-loop-tier="${tier}">
            <div class="psv-half169-text-col">
              <div class="psv-kicker-row" style="justify-content:space-between">
                <span class="psv-kicker-badge is-loop-kicker" data-loop-tier="${tier}"><span class="psv-k-bar"></span>${esc(slide.kicker)}</span>
                <div class="psv-q-progress" aria-hidden="true">${pips}</div>
              </div>
              <div class="psv-q-head-wrap">
                <h2 class="psv-hero-title is-compact-title">${esc(slide.title)}</h2>
                ${slide.enHeading ? `<p class="psv-q-en-sub is-loop-sub" data-loop-tier="${tier}">🔄 ${esc(slide.enHeading)}</p>` : ""}
              </div>
              <div class="psv-semi-q-stack">${subCardsHtml}</div>
            </div>
            <figure class="psv-half169-fig-card is-loop-fig-card" data-loop-tier="${tier}">
              <div class="psv-sf-ev-bar" style="justify-content:space-between">
                <span class="psv-sf-ev-pill is-active">${esc(slide.loopBadge || `Loop ระดับที่ ${tier}`)}</span>
                <button type="button" class="psv-sf-ev-pill" data-psv-act="zoom-takeaway-fig">🔍 ขยายเต็มจอ</button>
              </div>
              <div class="psv-sf-media-box" data-psv-act="zoom-takeaway-fig" title="คลิกเพื่อขยายแผนภาพ Loop ระดับที่ ${tier} เต็มจอ">
                <img class="psv-sf-img" src="${IMG_DIR}/${esc(slide.figImg)}?v=${ASSET_VER}" alt="${esc(slide.captionTh || slide.title)}" />
              </div>
              ${slide.captionTh ? `<figcaption class="psv-sf-caption">${esc(slide.captionTh)}</figcaption>` : ""}
            </figure>
          </div>
        `;
      }

      return `
        <div class="psv-kicker-row">
          <span class="psv-kicker-badge"><span class="psv-k-bar"></span>${esc(slide.kicker)}</span>
          ${slide.kickerSub ? `<span class="psv-kicker-sub">${esc(slide.kickerSub)}</span>` : ""}
          <div class="psv-q-progress" aria-hidden="true">${pips}</div>
        </div>
        <div class="psv-q-head-wrap">
          <h2 class="psv-hero-title is-semi-q-title">${esc(slide.title)}</h2>
          ${slide.enHeading ? `<p class="psv-q-en-sub">${esc(slide.enHeading)}</p>` : ""}
        </div>
        <div class="psv-semi-q-stack">${subCardsHtml}</div>
      `;
    }

    if (slide.type === "speaker-prompts") {
      const spkCards = (slide.speakers || [])
        .map(
          (sp) => `
          <article class="psv-spkm-card" data-psv-idx="${sp.targetSlideIdx}" title="คลิกเพื่อดูไทม์ไลน์ของ ${esc(sp.name)}">
            <div class="psv-spkm-head">
              <div style="display:flex;align-items:center;gap:calc(8px * var(--psv-eff-scale));min-width:0">
                ${
                  sp.photo
                    ? `<img class="psv-spkm-avatar" src="${esc(sp.photo)}" alt="${esc(sp.name)}" />`
                    : `<span class="psv-spkm-avatar">${esc(sp.initials || "SP")}</span>`
                }
                <span class="psv-spkm-name">${esc(sp.name)}</span>
              </div>
              <div style="display:flex;align-items:center;gap:6px;flex-wrap:wrap">
                ${
                  typeof sp.extraDeckIdx === "number"
                    ? `<button type="button" class="psv-spkm-deck-btn" data-psv-idx="${sp.extraDeckIdx}">${esc(sp.extraDeckLabel || "📊 สไลด์ประกอบ")}</button>`
                    : ""
                }
                <span class="psv-spkm-lens">${esc(sp.lens)}</span>
              </div>
            </div>
            <ul class="psv-spkm-list">
              ${(sp.bullets || []).map((b) => `<li>${esc(b)}</li>`).join("")}
            </ul>
          </article>
        `
        )
        .join("");

      return `
        <div class="psv-kicker-row">
          <span class="psv-kicker-badge"><span class="psv-k-bar"></span>${esc(slide.kicker)}</span>
          ${slide.kickerSub ? `<span class="psv-kicker-sub">${esc(slide.kickerSub)}</span>` : ""}
        </div>
        <h2 class="psv-hero-title is-compact-title">${esc(slide.title)}</h2>
        <div class="psv-spk-matrix">${spkCards}</div>
      `;
    }

    if (slide.type === "qa") {
      const qList = getVisibleQaList();
      if (qList.length > 0) {
        state.qaFocusIdx = Math.max(0, Math.min(qList.length - 1, state.qaFocusIdx));
        state.qaViewedIds.add(qList[state.qaFocusIdx].id);
      } else {
        state.qaFocusIdx = 0;
      }
      const activeQ = qList.length > 0 ? qList[state.qaFocusIdx] : null;
      const qrAskUrl = getQaScanUrl();
      const centerHtml = activeQ
        ? `<p class="psv-qa-spotlight-text" id="psvQaSpotlightText">“${esc(activeQ.text)}”</p>`
        : `
          <div class="psv-qa-empty-box">
            <h2 class="psv-qa-empty-title">${esc(slide.title)}</h2>
            ${slide.logline ? `<p class="psv-qa-empty-sub">${esc(slide.logline)}</p>` : ""}
          </div>
        `;

      return `
        <div class="psv-kicker-row">
          <span class="psv-kicker-badge"><span class="psv-k-bar"></span>${esc(slide.kicker)}</span>
          ${slide.kickerSub ? `<span class="psv-kicker-sub">${esc(slide.kickerSub)}</span>` : ""}
        </div>
        <div class="psv-qa-stage-grid">
          <section class="psv-qa-spotlight-card${activeQ ? " has-active-q" : ""}" aria-live="polite">
            <div class="psv-qa-spot-top" id="psvQaSpotTop">${buildQaSpotTopHtml(qList, state.qaFocusIdx)}</div>
            <div class="psv-qa-text-viewport" id="psvQaTextViewport">${centerHtml}</div>
            <div class="psv-qa-spot-foot" id="psvQaSpotFoot">${buildQaSpotFootHtml(qList, state.qaFocusIdx)}</div>
          </section>
          <aside class="psv-qa-qr-dock" data-psv-act="open-qr-modal" title="คลิกเพื่อขยาย QR Code ขนาดใหญ่เต็มจอ">
            <span class="psv-qa-qr-kicker">SCAN TO JOIN DIALOGUE</span>
            <div class="psv-qa-qr-fit-wrap">
              <div class="psv-qa-qr-svg-box">${buildQrSvg(qrAskUrl)}</div>
            </div>
            <div>
              <div class="psv-qa-qr-title">📱 สแกนส่งคำถาม / ข้อเสนอสด</div>
              <div class="psv-qa-qr-sub">ปรากฏบนจอห้องย่อย PS1.4 ทันที</div>
              <div class="psv-qa-qr-slug" style="margin-top:3px">uhc2026-ps1-4/#qa</div>
            </div>
          </aside>
        </div>
      `;
    }

    if (slide.type === "statute-spotlight") {
      const hasMultiFigs = Array.isArray(slide.figBlocks) && slide.figBlocks.length > 1;
      const fBlocks = hasMultiFigs
        ? slide.figBlocks
        : [{ id: "main", pillarIdx: 0, pill: slide.lawBadge || "ตัวบทกฎหมาย", img: slide.figImg, caption: slide.captionTh || "" }];
      const fIdx = Math.max(0, Math.min(fBlocks.length - 1, state.activeFigIdx || 0));
      const curFig = fBlocks[fIdx];
      const activePillarIdx = hasMultiFigs && typeof curFig.pillarIdx === "number" ? curFig.pillarIdx : 0;
      const curHlPhrases = curFig && curFig.hlPhrase ? [curFig.hlPhrase] : [];

      // Find first figBlock index for each pillar (1, 2, 3) so clicking a pillar card jumps to its supporting slide
      const pillarFirstTab = {};
      if (hasMultiFigs) {
        fBlocks.forEach((fb, idx) => {
          if (fb.pillarIdx && pillarFirstTab[fb.pillarIdx] === undefined) {
            pillarFirstTab[fb.pillarIdx] = idx;
          }
        });
      }

      const pillarsHtml = (slide.pillars || [])
        .map((pl, idx) => {
          const pNum = idx + 1;
          const isSpot = activePillarIdx === pNum;
          const isDim = activePillarIdx > 0 && activePillarIdx !== pNum;
          const cls = `psv-statute-card${isSpot ? " is-pillar-spotlight" : ""}${isDim ? " is-pillar-dimmed" : ""}`;
          const clickAttr =
            hasMultiFigs && pillarFirstTab[pNum] !== undefined
              ? `data-psv-fig-tab="${pillarFirstTab[pNum]}" style="cursor:pointer" title="คลิกเพื่อไฮไลต์ประเด็นที่ ${pNum} และดูสไลด์สนับสนุน"`
              : "";
          return `
          <article class="${cls}" ${clickAttr}>
            <span class="psv-statute-tag">${esc(pl.tag)}</span>
            <h3 class="psv-statute-card-title">${esc(pl.title)}</h3>
            <p class="psv-statute-card-desc">${isSpot ? escHl(pl.desc, curHlPhrases, "1") : esc(pl.desc)}</p>
          </article>
        `;
        })
        .join("");

      const topBarHtml = hasMultiFigs
        ? fBlocks
            .map(
              (fb, idx) =>
                `<button type="button" class="psv-sf-ev-pill${idx === fIdx ? " is-active" : ""}" data-psv-fig-tab="${idx}">${esc(fb.pill)}</button>`
            )
            .join("") +
          `<button type="button" class="psv-sf-ev-pill" data-psv-act="zoom-takeaway-fig">🔍 ขยาย</button>`
        : `
            <span class="psv-sf-ev-pill is-active">${esc(slide.lawBadge || "ตัวบทกฎหมาย")}</span>
            <div style="display:flex;gap:5px;align-items:center">
              <button type="button" class="psv-sf-ev-pill" data-psv-act="next" title="ไปสไลด์ถัดไป (→)">ถัดไป ›</button>
              <button type="button" class="psv-sf-ev-pill" data-psv-act="zoom-takeaway-fig">🔍 ขยายเต็มจอ</button>
            </div>
          `;

      const essenceCls = `psv-statute-essence${hasMultiFigs && activePillarIdx === 0 ? " is-lead-spotlight" : ""}${hasMultiFigs && activePillarIdx > 0 ? " is-lead-subtle" : ""}`;
      const essenceClick = hasMultiFigs ? `data-psv-fig-tab="0" style="cursor:pointer" title="คลิกเพื่อกลับสู่ภาพรวม"` : "";

      return `
        <div class="psv-half169-split is-statute-split">
          <div class="psv-half169-text-col">
            <div class="psv-kicker-row">
              <span class="psv-kicker-badge"><span class="psv-k-bar"></span>${esc(slide.kicker)}</span>
              ${hasMultiFigs ? `<span class="psv-loop-step-indicator" data-loop-tier="${activePillarIdx > 0 ? "1" : "0"}">ขั้นที่ ${fIdx + 1}/${fBlocks.length} · ${esc(curFig.pill)}</span>` : ""}
            </div>
            <h2 class="psv-hero-title is-compact-title">${esc(slide.title)}</h2>
            ${slide.keyEssence ? `<div class="${essenceCls}" ${essenceClick}>${esc(slide.keyEssence)}</div>` : ""}
            <div class="psv-statute-pillars">${pillarsHtml}</div>
          </div>
          <figure class="psv-half169-fig-card">
            <div class="psv-sf-ev-bar" ${hasMultiFigs ? "" : 'style="justify-content:space-between"'}>
              ${topBarHtml}
            </div>
            <div class="psv-sf-media-box" data-psv-act="zoom-takeaway-fig" title="คลิกเพื่อขยายตัวบท/สไลด์เต็มจอ (Fit in Full Screen)">
              <img class="psv-sf-img" src="${IMG_DIR}/${esc(curFig.img)}?v=${ASSET_VER}" alt="${esc(curFig.caption || slide.title)}" />
            </div>
            ${curFig.caption ? `<figcaption class="psv-sf-caption">${esc(curFig.caption)}</figcaption>` : ""}
          </figure>
        </div>
      `;
    }

    if (slide.type === "ltc-4models") {
      const fBlocks = Array.isArray(slide.figBlocks) && slide.figBlocks.length
        ? slide.figBlocks
        : [{ id: "m-over", modelIdx: 0, pill: "4 โมเดล", img: slide.figImg, caption: "" }];
      const fIdx = Math.max(0, Math.min(fBlocks.length - 1, state.activeFigIdx || 0));
      const curFig = fBlocks[fIdx];
      const activeMIdx = typeof curFig.modelIdx === "number" ? curFig.modelIdx : 0;
      const isGapSpot = Boolean(curFig.isGapFocus);

      const modelTabMap = {};
      fBlocks.forEach((fb, idx) => {
        if (fb.modelIdx && modelTabMap[fb.modelIdx] === undefined) modelTabMap[fb.modelIdx] = idx;
      });

      const cardsHtml = (slide.models || [])
        .map((m, idx) => {
          const mNum = idx + 1;
          const isSpot = activeMIdx === mNum;
          const isDim = activeMIdx > 0 && activeMIdx !== mNum;
          const cls = `psv-ltc4m-card${isSpot ? " is-m-spotlight" : ""}${isDim ? " is-m-dimmed" : ""}`;
          const tabIdx = modelTabMap[mNum] !== undefined ? modelTabMap[mNum] : 0;
          return `
            <article class="${cls}" data-model="${mNum}" data-psv-fig-tab="${tabIdx}" title="คลิกเพื่อเจาะลึกโมเดลที่ ${mNum}">
              <div class="psv-ltc4m-head">
                <span class="psv-ltc4m-badge">${esc(m.badge)}</span>
              </div>
              <h3 class="psv-ltc4m-title">${esc(m.title)}</h3>
              <div class="psv-ltc4m-row is-pros">
                <span class="psv-ltc4m-lbl">✓ จุดแข็ง</span>
                <span class="psv-ltc4m-val">${isSpot ? escHl(m.pros, m.hlPhrases, "1") : esc(m.pros)}</span>
              </div>
              <div class="psv-ltc4m-row is-cons">
                <span class="psv-ltc4m-lbl">⚠ ข้อจำกัด/คอขวด</span>
                <span class="psv-ltc4m-val">${isSpot ? escHl(m.cons, m.hlPhrases, "3") : esc(m.cons)}</span>
              </div>
            </article>
          `;
        })
        .join("");

      const tabsHtml = fBlocks
        .map(
          (fb, idx) =>
            `<button type="button" class="psv-sf-ev-pill${idx === fIdx ? " is-active" : ""}" data-psv-fig-tab="${idx}">${esc(fb.pill)}</button>`
        )
        .join("");

      return `
        <div class="psv-half169-split is-ltc4m-split">
          <div class="psv-half169-text-col">
            <div class="psv-kicker-row">
              <span class="psv-kicker-badge"><span class="psv-k-bar"></span>${esc(slide.kicker)}</span>
              <span class="psv-loop-step-indicator" data-loop-tier="${activeMIdx > 0 ? "2" : isGapSpot ? "3" : "0"}">ขั้นที่ ${fIdx + 1}/${fBlocks.length} · ${esc(curFig.pill)}</span>
            </div>
            <h2 class="psv-hero-title is-compact-title">${esc(slide.title)}</h2>
            ${
              slide.leadGap
                ? `<div class="psv-statute-essence${isGapSpot ? " is-gap-spotlight" : activeMIdx > 0 ? " is-lead-subtle" : ""}" data-psv-fig-tab="1" style="cursor:pointer" title="คลิกเพื่อดูกรอบจุดตัด Knowledge Gap">${esc(slide.leadGap)}</div>`
                : ""
            }
            <div class="psv-ltc4m-grid">${cardsHtml}</div>
          </div>
          <figure class="psv-half169-fig-card">
            <div class="psv-sf-ev-bar">
              ${tabsHtml}
              <button type="button" class="psv-sf-ev-pill" data-psv-act="zoom-takeaway-fig">🔍 ขยาย</button>
            </div>
            <div class="psv-sf-media-box" data-psv-act="zoom-takeaway-fig" title="คลิกเพื่อขยายแผนภาพ 4 โมเดลเต็มจอ">
              <img class="psv-sf-img" src="${IMG_DIR}/${esc(curFig.img)}?v=${ASSET_VER}" alt="${esc(curFig.caption || slide.title)}" />
            </div>
            ${curFig.caption ? `<figcaption class="psv-sf-caption">${esc(curFig.caption)}</figcaption>` : ""}
          </figure>
        </div>
      `;
    }

    if (slide.type === "ltc-window-full") {
      const cardsHtml = (slide.pillars || [])
        .map(
          (pl, idx) => `
          <article class="psv-ltcwin-card" data-pillar="${idx + 1}">
            <div class="psv-ltcwin-head">
              <span class="psv-lo-num">0${idx + 1}</span>
              <span class="psv-ltcwin-tag">${esc(pl.tag.replace(/^\d+\.\s*/, ""))}</span>
            </div>
            <h3 class="psv-ltcwin-title">${esc(pl.title)}</h3>
            <p class="psv-ltcwin-desc">${esc(pl.desc)}</p>
          </article>
        `
        )
        .join("");

      return `
        <div class="psv-kicker-row">
          <span class="psv-kicker-badge"><span class="psv-k-bar"></span>${esc(slide.kicker)}</span>
          ${slide.kickerSub ? `<span class="psv-kicker-sub">${esc(slide.kickerSub)}</span>` : ""}
        </div>
        <h2 class="psv-hero-title is-compact-title">${esc(slide.title)}</h2>
        ${slide.keyEssence ? `<div class="psv-statute-essence is-ltcwin-banner">${esc(slide.keyEssence)}</div>` : ""}
        <div class="psv-ltcwin-grid">${cardsHtml}</div>
      `;
    }

    if (slide.type === "full-visual") {
      const isWide24 = Boolean(slide.wideVisual || /^fig_(gap_ofi|not_ladder|circle_of_empowerment_th)/.test(slide.figImg || ""));
      const arCls = isWide24 ? " is-ar-2410" : " is-ar-169";
      return `
        <div class="psv-embedded-slide-wrap is-full-visual-wrap">
          <div class="psv-emb-head">
            <div class="psv-emb-head-left">
              <span class="psv-kicker-badge"><span class="psv-k-bar"></span>${esc(slide.badgeText || slide.kicker || "")}</span>
              <span class="psv-emb-title" title="${esc(slide.title)}">${esc(slide.title)}</span>
            </div>
            <div class="psv-emb-head-right">
              <button type="button" class="psv-sf-ev-pill" data-psv-act="prev" title="สไลด์ก่อนหน้า (←)">‹</button>
              <button type="button" class="psv-sf-ev-pill is-active" data-psv-act="next" title="สไลด์ถัดไป (→)">ถัดไป ›</button>
              <button type="button" class="psv-sf-ev-pill" data-psv-act="zoom-takeaway-fig" title="ขยายเต็มจอ (Fit in Full Screen)">🔍 ขยายเต็มจอ</button>
            </div>
          </div>
          <div class="psv-sf-media-box is-embedded-slide-box${arCls}" data-psv-act="next" title="คลิกที่สไลด์หรือกดลูกศรขวา (→) เพื่อไปหน้าถัดไป · กด 🔍 ขยายเต็มจอที่มุมขวาบนได้">
            <img class="psv-sf-img is-embedded-slide-img" src="${IMG_DIR}/${esc(slide.figImg)}?v=${ASSET_VER}" alt="${esc(slide.captionTh || slide.title)}" loading="eager" decoding="sync" />
          </div>
        </div>
      `;
    }

    if (slide.type === "empowerment-messages") {
      const msgCards = (slide.messages || [])
        .map(
          (m, idx) => `
          <article class="psv-emp-msg-card${idx >= 3 ? " is-wide" : ""}">
            <div class="psv-emp-msg-head">
              <span class="psv-lo-num">${esc(m.num)}</span>
              <h3 class="psv-emp-msg-title">${esc(m.title)}</h3>
            </div>
            <p class="psv-emp-msg-desc">${esc(m.desc)}</p>
          </article>
        `
        )
        .join("");

      return `
        <div class="psv-kicker-row">
          <span class="psv-kicker-badge"><span class="psv-k-bar"></span>${esc(slide.kicker)}</span>
          ${slide.kickerSub ? `<span class="psv-kicker-sub">${esc(slide.kickerSub)}</span>` : ""}
        </div>
        <h2 class="psv-hero-title is-compact-title">${esc(slide.title)}</h2>
        ${slide.leadQuote ? `<div class="psv-cpb-thesis-banner">${esc(slide.leadQuote)}</div>` : ""}
        <div class="psv-emp-msg-grid">${msgCards}</div>
      `;
    }

    if (slide.type === "empowerment-rings") {
      const rowsHtml = (slide.rings || [])
        .map(
          (r, idx) => `
          <tr>
            <td>
              <div class="psv-ring-name-cell">
                <span class="psv-ring-badge" data-ring="${idx + 1}">${idx + 1}</span>
                <div>
                  <strong>${esc(r.ring)}</strong>
                  <span class="psv-ring-en">${esc(r.en)}</span>
                </div>
              </div>
            </td>
            <td>${esc(r.promise)}</td>
            <td><span class="psv-ring-outcome">${esc(r.outcome)}</span></td>
          </tr>
        `
        )
        .join("");

      return `
        <div class="psv-kicker-row">
          <span class="psv-kicker-badge"><span class="psv-k-bar"></span>${esc(slide.kicker)}</span>
          ${slide.kickerSub ? `<span class="psv-kicker-sub">${esc(slide.kickerSub)}</span>` : ""}
        </div>
        <h2 class="psv-hero-title is-compact-title">${esc(slide.title)}</h2>
        <div class="psv-emp-table-wrap">
          <table class="psv-cpb-table is-emp-rings-table">
            <thead>
              <tr>
                <th style="width:30%">วงรอบการเติบโต (จากแกนในออกด้านนอก)</th>
                <th style="width:38%">สิ่งที่ทำร่วมกันและคำมั่นสัญญาต่อชุมชน</th>
                <th style="width:32%">ผลลัพธ์ที่งอกเงยในชุมชน</th>
              </tr>
            </thead>
            <tbody>${rowsHtml}</tbody>
          </table>
        </div>
      `;
    }

    if (slide.type === "cta-spotlight") {
      const chipsHtml = (slide.pillarsOverview || [])
        .map(
          (p) => `
          <div class="psv-cta-mini-pill${p.active ? " is-active" : ""}">
            <span class="psv-cta-mini-num">${esc(p.num)}</span>
            <span>${esc(p.label)}</span>
          </div>
        `
        )
        .join("");

      return `
        <div class="psv-half169-split is-cta-split">
          <div class="psv-half169-text-col">
            <div class="psv-kicker-row">
              <span class="psv-kicker-badge"><span class="psv-k-bar"></span>${esc(slide.kicker)}</span>
              ${slide.kickerSub ? `<span class="psv-kicker-sub">${esc(slide.kickerSub)}</span>` : ""}
            </div>
            <h2 class="psv-hero-title is-compact-title">${esc(slide.title)}</h2>
            <p class="psv-cta-preamble">${esc(slide.preamble || "")}</p>
            <article class="psv-cta-spotlight-box">
              <span class="psv-cta-spot-kicker">${esc(slide.spotlightBadge || "")}</span>
              <h3 class="psv-cta-spot-title">${esc(slide.spotlightTitle || "")}</h3>
              <p class="psv-cta-spot-body">${esc(slide.spotlightBody || "")}</p>
            </article>
            <div class="psv-cta-mini-grid">${chipsHtml}</div>
          </div>
          <aside class="psv-half169-fig-card is-cta-qr-aside">
            <div class="psv-sf-ev-bar" style="justify-content:center">
              <span class="psv-sf-ev-pill is-active">CALL TO ACTION 2026</span>
            </div>
            <div class="psv-sf-media-box" style="cursor:default;padding:8px">
              <img class="psv-sf-img" src="${IMG_DIR}/${esc(slide.qrImg || "qr_call_to_action_2026.png")}?v=${ASSET_VER}" alt="QR Call to Action 2026" />
            </div>
            <div class="psv-cta-qr-caption">
              <strong>สแกนร่วมแสดงความเห็นต่อร่าง Call to Action</strong>
              ${slide.qrDocUrl ? `<a href="${esc(slide.qrDocUrl)}" target="_blank" rel="noopener">เปิดเอกสารร่างฉบับเต็ม ↗</a>` : ""}
            </div>
            <div class="psv-emblem-logos-bar">
              <img src="${IMG_DIR}/uhc_conference_logo.png?v=${ASSET_VER}" alt="National UHC Conference" />
              <img src="${IMG_DIR}/logo_nhf_real.png?v=${ASSET_VER}" alt="มสช." />
            </div>
          </aside>
        </div>
      `;
    }

    if (slide.type === "cta-grid") {
      const cardsHtml = (slide.clauses || [])
        .map(
          (cl) => `
          <article class="psv-cta-clause-card">
            <div class="psv-cpb-head">
              <span class="psv-lo-num">${esc(cl.num)}</span>
              <span class="psv-lo-tag">${esc(cl.tag)}</span>
            </div>
            <h3 class="psv-cpb-title">${esc(cl.title)}</h3>
            <p class="psv-cta-clause-body">${esc(cl.body)}</p>
          </article>
        `
        )
        .join("");

      if (slide.hasQrSide) {
        return `
          <div class="psv-half169-split is-cta-split">
            <div class="psv-half169-text-col">
              <div class="psv-kicker-row">
                <span class="psv-kicker-badge"><span class="psv-k-bar"></span>${esc(slide.kicker)}</span>
                ${slide.kickerSub ? `<span class="psv-kicker-sub">${esc(slide.kickerSub)}</span>` : ""}
              </div>
              <h2 class="psv-hero-title is-compact-title">${esc(slide.title)}</h2>
              <div class="psv-cta-clauses-grid is-two-cols">${cardsHtml}</div>
            </div>
            <aside class="psv-half169-fig-card is-cta-qr-aside">
              <div class="psv-sf-ev-bar" style="justify-content:center">
                <span class="psv-sf-ev-pill is-active">ร่วมให้ความเห็นร่างข้อเสนอ</span>
              </div>
              <div class="psv-sf-media-box" style="cursor:default;padding:8px">
                <img class="psv-sf-img" src="${IMG_DIR}/${esc(slide.qrImg || "qr_call_to_action_2026.png")}?v=${ASSET_VER}" alt="QR Call to Action 2026" />
              </div>
              <div class="psv-cta-qr-caption">
                <strong>สแกน QR แสดงความเห็นต่อร่าง Call to Action 2026</strong>
                ${slide.qrDocUrl ? `<a href="${esc(slide.qrDocUrl)}" target="_blank" rel="noopener">เปิดเอกสาร Google Docs ↗</a>` : ""}
              </div>
            </aside>
          </div>
        `;
      }

      return `
        <div class="psv-kicker-row">
          <span class="psv-kicker-badge"><span class="psv-k-bar"></span>${esc(slide.kicker)}</span>
          ${slide.kickerSub ? `<span class="psv-kicker-sub">${esc(slide.kickerSub)}</span>` : ""}
        </div>
        <h2 class="psv-hero-title is-compact-title">${esc(slide.title)}</h2>
        <div class="psv-cta-clauses-grid is-three-cols">${cardsHtml}</div>
      `;
    }

    if (slide.type === "cta-area-reflection") {
      const domHtml = (slide.domainPills || [])
        .map((d) => `<span class="psv-cta-domain-pill">${esc(d)}</span>`)
        .join("");
      const stepsHtml = (slide.steps || [])
        .map(
          (st, idx) => `
          <article class="psv-cta-step-card${idx === 2 ? " is-commit-card" : ""}">
            <div class="psv-qsyn-card-top">
              <span class="psv-lo-num">${esc(st.step)}</span>
              <span class="psv-qsyn-law-tag">${esc(st.badge)}</span>
            </div>
            <h3 class="psv-cpb-title">${esc(st.title)}</h3>
            <p class="psv-cta-step-desc">${esc(st.desc).replace(/\n/g, "<br/>")}</p>
          </article>
        `
        )
        .join("");

      return `
        <div class="psv-kicker-row">
          <span class="psv-kicker-badge"><span class="psv-k-bar"></span>${esc(slide.kicker)}</span>
          ${slide.kickerSub ? `<span class="psv-kicker-sub">${esc(slide.kickerSub)}</span>` : ""}
        </div>
        <h2 class="psv-hero-title is-pb-pathway-title">${esc(slide.title)}</h2>
        <div class="psv-cta-domain-bar">${domHtml}</div>
        <div class="psv-cta-steps-grid">${stepsHtml}</div>
      `;
    }

    if (slide.type === "reflection") {
      return `
        <div class="psv-half169-split is-cover-split${slide.isThankYou ? " is-thankyou-split" : ""}">
          <div class="psv-half169-text-col" style="justify-content:center">
            <div class="psv-kicker-row">
              <span class="psv-kicker-badge"><span class="psv-k-bar"></span>${esc(slide.kicker)}</span>
              ${slide.kickerSub ? `<span class="psv-kicker-sub">${esc(slide.kickerSub)}</span>` : ""}
            </div>
            <h2 class="psv-hero-title is-prompt-quote${slide.isThankYou ? " is-thankyou-en" : ""}">${esc(slide.title)}</h2>
            ${slide.enTitle ? `<p class="psv-thankyou-sub-th">${esc(slide.enTitle)}</p>` : ""}
            ${slide.stem ? `<div class="psv-stem-callout">${esc(slide.stem)}</div>` : ""}
            ${slide.logline ? `<p class="psv-logline">${esc(slide.logline)}</p>` : ""}
          </div>
          <figure class="psv-half169-fig-card is-uhc-emblem-card">
            <div class="psv-sf-media-box">
              <img class="psv-sf-img" src="${IMG_DIR}/uhc2026_hands_real.png?v=${ASSET_VER}" alt="UHC 2026 Shared Ownership" />
            </div>
            <figcaption class="psv-emblem-logos-bar">
              <img src="${IMG_DIR}/uhc_conference_logo.png?v=${ASSET_VER}" alt="National UHC Conference" />
              <img src="${IMG_DIR}/logo_nhso_real.png?v=${ASSET_VER}" alt="สปสช." />
              <img src="${IMG_DIR}/logo_lhf_real.png?v=${ASSET_VER}" alt="กปท." />
              <img src="${IMG_DIR}/logo_dla_real.png?v=${ASSET_VER}" alt="สถ." />
              <img src="${IMG_DIR}/logo_ihpp25.png?v=${ASSET_VER}" alt="IHPP 25" />
              <img src="${IMG_DIR}/logo_rama_hpsr.png?v=${ASSET_VER}" alt="HPSR Ramathibodi" />
              <img src="${IMG_DIR}/logo_nhf_real.png?v=${ASSET_VER}" alt="มูลนิธิสาธารณสุขแห่งชาติ (มสช.)" />
            </figcaption>
          </figure>
        </div>
      `;
    }

    if (slide.type === "sources") {
      const colsHtml = (slide.columns || [])
        .map((col) => {
          const itemsHtml = (col.items || [])
            .map(
              (it) => `
              <a class="psv-source-link" href="${esc(it.url)}" target="_blank" rel="noopener noreferrer">
                <span>${esc(it.label)}</span>
                <span aria-hidden="true">↗</span>
              </a>
            `
            )
            .join("");
          return `
            <div class="psv-source-col">
              <h3 class="psv-source-col-head">${esc(col.heading)}</h3>
              ${itemsHtml}
            </div>
          `;
        })
        .join("");
      return `
        <div class="psv-kicker-row">
          <span class="psv-kicker-badge"><span class="psv-k-bar"></span>${esc(slide.kicker)}</span>
          ${slide.kickerSub ? `<span class="psv-kicker-sub">${esc(slide.kickerSub)}</span>` : ""}
        </div>
        <h2 class="psv-hero-title is-compact-title">${esc(slide.title)}</h2>
        <div class="psv-sources-grid">${colsHtml}</div>
      `;
    }

    return `<h2 class="psv-hero-title">${esc(slide.title)}</h2>`;
  }

  /* ---------- Moderator Cue Drawer & Mobile Live Q&A Composer ---------- */
  function renderModeratorDrawerHtml(slide) {
    const mn = slide && slide.moderatorNotes;
    if (!mn) {
      return `
        <div class="psv-mod-sec">
          <div class="psv-mod-kicker">แนวทางผู้ดำเนินรายการ</div>
          <p style="margin:0">กด H หรือปล่อยเมาส์นิ่ง 3.8 วินาทีเพื่อซ่อนปุ่มควบคุมบนจอใหญ่</p>
        </div>
      `;
    }
    const bulletsHtml = (mn.bullets || []).map((b) => `<li>${esc(b)}</li>`).join("");
    const refsHtml = (mn.refs || [])
      .map((r) => `<a class="psv-mod-ref-link" href="${esc(r.url)}" target="_blank" rel="noopener noreferrer">🔗 ${esc(r.label)} ↗</a>`)
      .join("");
    return `
      <div class="psv-mod-sec">
        <div class="psv-mod-kicker">🎙️ แนวทางนำวง (${esc(slide.num)})</div>
        <p style="margin:0;font-weight:600;color:#ffffff">${esc(mn.lead || "")}</p>
      </div>
      ${bulletsHtml ? `<div class="psv-mod-sec"><div class="psv-mod-kicker">💡 ประเด็นชวนเจาะลึก / จังหวะเวลา</div><ul class="psv-mod-list">${bulletsHtml}</ul></div>` : ""}
      ${refsHtml ? `<div class="psv-mod-sec"><div class="psv-mod-kicker">📚 เอกสารอ้างอิง</div><div class="psv-mod-refs">${refsHtml}</div></div>` : ""}
    `;
  }

  function refreshQaConnBadge() {
    const el = document.getElementById("psvQacConnBadge");
    if (!el) return;
    const online = connectedBrokers.size > 0;
    el.className = `psv-qac-conn${online ? "" : " is-connecting"}`;
    el.textContent = online ? "🟢 เชื่อมต่อห้องย่อย PS1.4 สดแล้ว" : "🟡 กำลังเชื่อมต่อสัญญาณสด…";
  }

  function renderQaComposerFeedHtml() {
    const qList = getVisibleQaList();
    const myId = getDeviceId();
    if (qList.length === 0) {
      return `
        <div class="psv-qac-feed-head"><span>💬 ประเด็นจากผู้เข้าร่วมล่าสุด (0 ข้อ)</span></div>
        <div class="psv-qac-feed-item" style="text-align:center;font-size:13.5px;opacity:0.82">
          ยังไม่มีข้อความจากฟลอร์ — ร่วมส่งคำถามหรือข้อเสนอแรกเข้าสู่วงสนทนาได้เลย!
        </div>
      `;
    }
    const itemsHtml = qList
      .slice()
      .reverse()
      .map((q) => {
        const origNum = qList.findIndex((x) => x.id === q.id) + 1;
        const isMine = q.senderId === myId;
        const authorTxt = q.author ? q.author : "ผู้เข้าร่วมไม่ระบุชื่อ";
        const timeTxt = formatBangkokClock(q.ts);
        return `
          <article class="psv-qac-feed-item${isMine ? " is-mine" : ""}">
            <div style="display:flex;align-items:center;justify-content:space-between;gap:8px;flex-wrap:wrap">
              <div style="display:flex;align-items:center;gap:6px;flex-wrap:wrap">
                <span class="psv-qa-counter-pill" style="font-size:11.5px;padding:2px 9px">#${origNum}</span>
                <span class="psv-qa-target-badge" style="font-size:11.5px;padding:2px 9px;background:#075B73;color:#fff">🎤 ${esc(q.target)}</span>
                ${isMine ? `<span style="font-size:11px;font-weight:800;color:#008B9C">★ ข้อความของคุณ</span>` : ""}
              </div>
              <span style="font-size:11.5px;opacity:0.75">${esc(authorTxt)}${timeTxt ? ` · ${esc(timeTxt)}` : ""}</span>
            </div>
            <p style="margin:0;font-size:15px;font-weight:600;line-height:1.48;color:#f8fafc">${esc(q.text)}</p>
            <div style="display:flex;justify-content:flex-end">
              <button type="button" class="psv-qac-like-btn${q.likedByMe ? " is-liked" : ""}" data-qac-like="${esc(q.id)}">
                ❤️ ชวนฟัง${q.likeCount > 0 ? ` (${q.likeCount})` : ""}
              </button>
            </div>
          </article>
        `;
      })
      .join("");
    return `
      <div class="psv-qac-feed-head">
        <span>💬 คำถามและข้อเสนอจากฟลอร์ (${qList.length} ข้อ)</span>
        <span style="font-size:11.5px;font-weight:600;opacity:0.78">อัปเดตเรียลไทม์</span>
      </div>
      <div class="psv-qac-feed-list">${itemsHtml}</div>
    `;
  }

  function refreshQaComposerFeedOnly() {
    const wrap = document.getElementById("psvQacFeedWrap");
    if (wrap && state.qaComposerOpen) wrap.innerHTML = renderQaComposerFeedHtml();
  }

  function getQaSlideIndex() {
    const idx = DECK.slides.findIndex((s) => s && s.type === "qa");
    return idx >= 0 ? idx : DECK.slides.length - 4;
  }

  function refreshQrModalCountOnly() {
    const pill = document.getElementById("psvQrLiveCountPill");
    if (!pill) return;
    const cnt = getVisibleQaList().length;
    const qaNum = getQaSlideIndex() + 1;
    pill.classList.toggle("has-questions", cnt > 0);
    pill.textContent =
      cnt > 0
        ? `🟢 รับคำถามสดเข้าคิวแล้ว ${cnt} ข้อ · คลิกเปิดหน้าสนทนาสด (Slide ${qaNum}) →`
        : `📡 พร้อมรับคำถามสดขึ้นจอ Slide ${qaNum} (0 ข้อ)`;
  }

  function ensureQaComposerElement() {
    let el = document.getElementById("panelQaComposerModal");
    if (el) return el;
    el = document.createElement("div");
    el.id = "panelQaComposerModal";
    el.className = "psv-qac-modal";
    el.setAttribute("role", "dialog");
    el.setAttribute("aria-modal", "true");
    el.hidden = true;
    document.body.appendChild(el);

    el.addEventListener("click", (ev) => {
      const targetBtn = ev.target.closest("[data-qac-target]");
      if (targetBtn) {
        state.qaSelectedTarget = targetBtn.getAttribute("data-qac-target") || QA_TARGET_OPTIONS[0];
        el.querySelectorAll("[data-qac-target]").forEach((b) => {
          b.classList.toggle("is-selected", b.getAttribute("data-qac-target") === state.qaSelectedTarget);
        });
        return;
      }
      const likeBtn = ev.target.closest("[data-qac-like]");
      if (likeBtn) {
        toggleLikeFloorQuestion(likeBtn.getAttribute("data-qac-like"));
        return;
      }
      const actBtn = ev.target.closest("[data-qac-act]");
      if (!actBtn) return;
      const act = actBtn.getAttribute("data-qac-act");
      if (act === "close") closeQaComposerModal();
      else if (act === "open-slides") {
        closeQaComposerModal(true);
        openDeck(getQaSlideIndex());
      }
    });

    el.addEventListener("submit", (ev) => {
      if (ev.target && ev.target.id === "psvQacForm") {
        ev.preventDefault();
        const txtEl = document.getElementById("psvQacTextarea");
        const authEl = document.getElementById("psvQacAuthor");
        const countEl = document.getElementById("psvQacCharCount");
        if (!txtEl) return;
        const val = txtEl.value.trim();
        if (val.length < 2) {
          txtEl.focus();
          return;
        }
        if (submitLiveFloorQuestion(val, authEl ? authEl.value : "", state.qaSelectedTarget)) {
          txtEl.value = "";
          if (countEl) countEl.textContent = "0 / 420";
          const toastEl = document.getElementById("psvQacToast");
          if (toastEl) {
            toastEl.hidden = false;
            toastEl.textContent = "✅ ส่งคำถาม/ข้อเสนอขึ้นจอเวที PS1.4 เรียบร้อยแล้ว!";
            if (state.qaToastTimer) clearTimeout(state.qaToastTimer);
            state.qaToastTimer = setTimeout(() => {
              const t = document.getElementById("psvQacToast");
              if (t) t.hidden = true;
            }, 4500);
          }
          refreshQaComposerFeedOnly();
        }
      }
    });

    el.addEventListener("input", (ev) => {
      if (ev.target && ev.target.id === "psvQacTextarea") {
        const countEl = document.getElementById("psvQacCharCount");
        if (countEl) countEl.textContent = `${ev.target.value.length} / 420`;
      }
    });
    return el;
  }

  function openQaComposerModal(standalone) {
    initLiveSync();
    state.qrLightboxOpen = false;
    const qrM = document.getElementById("psvQrModal");
    if (qrM) qrM.hidden = true;
    state.qaComposerOpen = true;
    state.qaComposerStandalone = Boolean(standalone);
    clearIdleTimer();

    const el = ensureQaComposerElement();
    const online = connectedBrokers.size > 0;
    const savedAuthor = getSavedQaAuthor();
    const qaNum = getQaSlideIndex() + 1;
    const targetsHtml = QA_TARGET_OPTIONS.map(
      (t) =>
        `<button type="button" class="psv-qac-target-chip${t === state.qaSelectedTarget ? " is-selected" : ""}" data-qac-target="${esc(t)}">${esc(t)}</button>`
    ).join("");

    el.innerHTML = `
      <div class="psv-qac-shell">
        <div class="psv-qac-top">
          <span class="psv-qac-conn${online ? "" : " is-connecting"}" id="psvQacConnBadge">
            ${online ? "🟢 เชื่อมต่อห้องย่อย PS1.4 สดแล้ว" : "🟡 กำลังเชื่อมต่อสัญญาณสด…"}
          </span>
          <div style="display:flex;gap:8px;align-items:center">
            ${
              state.isOpen
                ? `<button type="button" class="psv-pill-btn is-active" data-qac-act="close">✕ กลับสู่สไลด์</button>`
                : `<button type="button" class="psv-pill-btn is-active" data-qac-act="open-slides">📺 เปิดสไลด์ห้องย่อย</button><button type="button" class="psv-pill-btn" data-qac-act="close">📋 เอกสารห้องย่อย</button>`
            }
          </div>
        </div>

        <form class="psv-qac-card" id="psvQacForm">
          <div style="display:flex;align-items:center;justify-content:space-between;gap:12px;flex-wrap:wrap">
            <div>
              <div style="font-size:11.5px;font-weight:800;letter-spacing:0.06em;color:#008B9C;text-transform:uppercase;margin-bottom:3px">UHC 2026 · ห้องย่อย PS1.4 · LIVE DIALOGUE</div>
              <h2 class="psv-qac-title">ส่งคำถามและข้อเสนอสดขึ้นจอเวที</h2>
            </div>
            <img src="${IMG_DIR}/uhc_conference_logo.png?v=${ASSET_VER}" alt="National UHC Conference" style="height:30px;width:auto" />
          </div>
          <p class="psv-qac-sub">ร่วมสะท้อนความจริงจากบ้าน/พื้นที่ หรือฝากคำถามถึงวิทยากร — ข้อความจะปรากฏแบบเรียลไทม์บนจอ Slide ${qaNum} ทันที</p>

          <div>
            <span class="psv-qac-label">🎤 ฝากประเด็นถึงท่านใด</span>
            <div class="psv-qac-targets">${targetsHtml}</div>
          </div>

          <div>
            <div style="display:flex;justify-content:space-between;align-items:baseline">
              <label class="psv-qac-label" for="psvQacTextarea">💬 คำถามหรือข้อเสนอจากพื้นที่ของท่าน</label>
              <span style="font-size:11.5px;opacity:0.7" id="psvQacCharCount">0 / 420</span>
            </div>
            <textarea class="psv-qac-textarea" id="psvQacTextarea" maxlength="420" required placeholder="พิมพ์คำถาม ประสบการณ์หน้างาน หรือข้อเสนอสำหรับก้าวแรกของการร่วมจัดสรรงบ…"></textarea>
          </div>

          <div>
            <label class="psv-qac-label" for="psvQacAuthor">👤 ชื่อ / บทบาท / เครือข่าย (ไม่บังคับ)</label>
            <input type="text" class="psv-qac-input" id="psvQacAuthor" maxlength="50" value="${esc(savedAuthor)}" placeholder="เช่น ผู้ดูแลในครอบครัว / CM / อบต. / สมัชชาสุขภาพ" />
          </div>

          <button type="submit" class="psv-qac-send-btn">🚀 ส่งขึ้นจอเวทีสด (Send Live)</button>
          <div class="psv-qac-toast" id="psvQacToast" hidden></div>
        </form>

        <div id="psvQacFeedWrap">${renderQaComposerFeedHtml()}</div>
      </div>
    `;
    el.hidden = false;
    document.body.classList.add("psv-deck-open");
  }

  function closeQaComposerModal(keepBodyLock) {
    state.qaComposerOpen = false;
    state.qaComposerStandalone = false;
    const el = document.getElementById("panelQaComposerModal");
    if (el) el.hidden = true;
    if (!state.isOpen && !keepBodyLock) {
      document.body.classList.remove("psv-deck-open");
      try {
        history.replaceState(null, "", `${window.location.pathname}#overview`);
      } catch (_) {}
    } else if (state.isOpen) {
      resetIdleActivity();
      updateStageView();
    }
  }

  /* ---------- Build & Update Stage Modal DOM (Bottom HUD + 2/3 of 16:9 Stage) ---------- */
  function ensureModalElement() {
    let modal = document.getElementById("panelDeckModal");
    if (modal) return modal;

    modal = document.createElement("div");
    modal.id = "panelDeckModal";
    modal.className = "psv-modal";
    modal.setAttribute("role", "dialog");
    modal.setAttribute("aria-modal", "true");
    modal.setAttribute("data-theme", state.themeMode);
    modal.hidden = true;

    const qaNum = getQaSlideIndex() + 1;
    modal.innerHTML = `
      <div class="psv-backdrop-stage" aria-hidden="true">
        <div class="psv-bg-slot kb-a" id="psvBgSlot0"></div>
        <div class="psv-bg-slot kb-b" id="psvBgSlot1"></div>
        <div class="psv-multi-bg-wall" id="psvMultiBgWall" hidden></div>
        <div class="psv-scrim-vignette"></div>
      </div>

      <div class="psv-uhc-top-strip" id="psvUhcTopStrip" aria-hidden="true">
        <div class="psv-uhc-top-left">
          <span>ห้องย่อย PS1.4</span>
          <span class="psv-uhc-idle-sep">|</span>
          <span id="psvIdleBannerSub">ร่วมดูแล ร่วมจัดสรร ร่วมเป็นเจ้าของ: ก้าวต่อไปของการดูแลระยะยาว</span>
        </div>
        <div class="psv-uhc-top-right">
          <div class="psv-uhc-idle-logos">
            <img src="${IMG_DIR}/uhc_conference_logo_white.png?v=${ASSET_VER}" alt="National UHC Conference" />
            <img src="${IMG_DIR}/logo_ihpp25.png?v=${ASSET_VER}" alt="IHPP Foundation" />
            <img src="${IMG_DIR}/logo_rama_hpsr.png?v=${ASSET_VER}" alt="HPSR Ramathibodi" />
            <img src="${IMG_DIR}/logo_nhf_real.png?v=${ASSET_VER}" alt="มูลนิธิสาธารณสุขแห่งชาติ" style="background:#fff;border-radius:4px;padding:1px 3px" />
          </div>
          <span class="psv-uhc-footer-clock" id="psvFooterClock"></span>
          <span class="psv-uhc-page-box" id="psvFooterPageNum">1</span>
        </div>
      </div>

      <button type="button" class="psv-edge-nav is-prev" data-psv-act="prev" aria-label="สไลด์ก่อนหน้า">‹</button>
      <button type="button" class="psv-edge-nav is-next" data-psv-act="next" aria-label="สไลด์ถัดไป">›</button>

      <div class="psv-upnext-card" id="psvUpNextCard" data-psv-act="next">
        <div class="psv-upnext-thumb" id="psvUpNextThumb"></div>
        <div class="psv-upnext-meta">
          <span class="psv-upnext-kicker">UP NEXT · สไลด์ถัดไป</span>
          <span class="psv-upnext-title" id="psvUpNextTitle"></span>
        </div>
      </div>

      <main class="psv-stage-viewport" id="psvStageViewport">
        <div class="psv-slide-body" id="psvSlideBody"></div>
      </main>

      <aside class="psv-mod-drawer" id="psvModDrawer" hidden aria-label="โพยคำถามสำหรับผู้ดำเนินรายการ">
        <div class="psv-mod-head">
          <strong>🎙️ โพยผู้ดำเนินรายการ (อ.นพ.ณัฐวุฒิ)</strong>
          <button type="button" class="psv-pill-btn" data-psv-act="toggle-mod-drawer">ปิด ✕</button>
        </div>
        <div class="psv-mod-body" id="psvModBody"></div>
      </aside>

      <div class="psv-qr-modal" id="psvQrModal" hidden>
        <div class="psv-qr-modal-card">
          <span class="psv-series-pill"><span class="psv-n-bar"></span>SCAN TO JOIN LIVE DIALOGUE</span>
          <div class="psv-qr-big" id="psvQrBigBox"></div>
          <a class="psv-qr-url-link" id="psvQrUrlLabel" href="${esc(getQaScanUrl())}" target="_blank" rel="noopener">smartwoo.github.io/uhc2026-ps1-4/#qa ↗</a>
          <button type="button" class="psv-qr-live-count-pill" id="psvQrLiveCountPill" data-psv-act="jump-qa-slide">📡 พร้อมรับคำถามสดขึ้นจอ Slide ${qaNum} (0 ข้อ)</button>
          <p style="margin:0;font-size:13px;color:#cbd5e1">สแกนด้วยมือถือหรือแท็บเล็ตเพื่อส่งคำถามและข้อเสนอขึ้นจอห้องย่อย PS1.4 แบบเรียลไทม์</p>
          <div class="psv-qr-modal-actions">
            <button type="button" class="psv-pill-btn psv-qr-compose-btn" data-psv-act="open-qa-composer-from-qr">✍️ พิมพ์ส่งคำถามทันที</button>
            <button type="button" class="psv-pill-btn is-active" data-psv-act="close-qr-modal">ปิดหน้าต่าง QR (Esc)</button>
          </div>
        </div>
      </div>

      <div class="psv-pin-zoom-modal" id="psvPinZoomModal" hidden>
        <div class="psv-pin-zoom-card" id="psvPinZoomCard"></div>
      </div>

      <div class="psv-uhc-footer-bar" aria-hidden="true">
        <div class="psv-uhc-footer-left">
          <span>การประชุมวิชาการระดับชาติด้านหลักประกันสุขภาพถ้วนหน้า พ.ศ. 2569 (4PW)</span>
          <span style="opacity:0.5">|</span>
          <span>ห้องย่อย PS1.4 · อังคารที่ 1 ธันวาคม 2569 (15.30–17.30 น.)</span>
        </div>
        <div class="psv-uhc-footer-right">
          <span style="padding-right:14px;font-size:11px;color:#A5E8F5">เลื่อนเมาส์เพื่อแสดงแถบควบคุมด้านล่าง</span>
        </div>
      </div>

      <footer class="psv-hud-bottom" id="psvHudBottom" aria-label="แถบสารบัญและปุ่มควบคุมสไลด์">
        <div class="psv-hud-row-chapters">
          <div class="psv-section-jumps" id="psvSectionJumps" aria-label="ทางลัดหมวดหลัก"></div>
          <div class="psv-chapter-dots" id="psvChapterDots" role="tablist" aria-label="สารบัญสไลด์ห้องย่อย PS1.4"></div>
          <div class="psv-hud-foot-right" id="psvFootRight"></div>
        </div>
        <div class="psv-hud-row-main">
          <div style="display:flex;align-items:center;gap:10px;min-width:0;flex-wrap:wrap">
            <button type="button" class="psv-brand-pill" data-psv-act="close" title="ดูหน้าเอกสารประกอบวิทยากรและภาพรวมห้องย่อย">
              <span class="psv-brand-dot"></span>
              <span>📋 ภาพรวม &amp; เอกสาร PS1.4</span>
            </button>
            <img src="${IMG_DIR}/uhc_conference_logo_white.png?v=${ASSET_VER}" alt="National UHC Conference" style="height:22px;width:auto" />
          </div>
          <div class="psv-hud-controls" id="psvHudControls"></div>
        </div>
      </footer>

      <div class="psv-ambient-progress" aria-hidden="true">
        <div class="psv-ambient-progress-bar" id="psvAmbientProgressBar"></div>
      </div>
    `;

    document.body.appendChild(modal);
    bindModalEvents(modal);
    return modal;
  }

  function syncHudButtonsOnly() {
    const controls = document.getElementById("psvHudControls");
    if (!controls) return;
    controls.innerHTML = `
      <button type="button" class="psv-pill-btn${state.ambientCycle ? " is-ambient-on" : ""}" data-psv-act="toggle-ambient" title="โหมดไหลสไลด์อัตโนมัติช่วงรอเข้าห้อง (กด P)">
        ${state.ambientCycle ? "⏸ Screensaver: ไหลอัตโนมัติ" : "🌊 Screensaver"}
      </button>
      <button type="button" class="psv-pill-btn" data-psv-act="toggle-theme" title="สลับโทนสี UHC 2026 Light กับ Petrol Cinema (กด B)">
        ${state.themeMode === "uhc-light" ? "☀️ โทน UHC 2026" : "🌙 Petrol Cinema"}
      </button>
      <div class="psv-font-seg" role="group" aria-label="ปรับขนาดตัวอักษร">
        <button type="button" class="psv-font-btn" data-psv-act="font-down" title="ลดขนาดตัวอักษร">A−</button>
        <span class="psv-font-readout" id="psvFontReadout" data-psv-act="font-reset">${Math.round(state.fontScale * 100)}%</span>
        <button type="button" class="psv-font-btn" data-psv-act="font-up" title="เพิ่มขนาดตัวอักษร">A+</button>
      </div>
      <button type="button" class="psv-pill-btn${state.sessionRunning ? " is-ambient-on" : ""}" id="psvTimerBtn" data-psv-act="toggle-timer" title="เริ่ม/หยุดจับเวลา 120 นาที">
        ⏱ ${formatElapsed(state.sessionSec, DECK.sessionLimitMin)}
      </button>
      <button type="button" class="psv-pill-btn${state.modDrawerOpen ? " is-active" : ""}" data-psv-act="toggle-mod-drawer" title="เปิด/ปิดโพยผู้ดำเนินรายการ (กด M)">
        🎙️ โพยพิธีกร
      </button>
      <button type="button" class="psv-pill-btn" data-psv-act="open-qr-modal" title="แสดง QR Code ส่งคำถามสด (กด Q)">📱 QR Q&amp;A</button>
      <button type="button" class="psv-pill-btn" data-psv-act="clean-now" title="ซ่อนปุ่มควบคุมทันที (กด H)">👁️ ซ่อนปุ่ม</button>
      <button type="button" class="psv-pill-btn" data-psv-act="fullscreen" title="ฉายเต็มจอ (กด F)">⛶ เต็มจอ</button>
      <a class="psv-pill-btn" href="${esc(DECK.pdfHref)}" target="_blank" rel="noopener" title="เปิดเอกสารประกอบวิทยากร PDF">📄 PDF</a>
    `;
  }

  function updateStageView() {
    const modal = ensureModalElement();
    const slide = getCurrentSlide();
    preloadDeckImages();

    modal.style.setProperty("--psv-font-scale", String(state.fontScale));
    syncHudButtonsOnly();
    updateBackdropForSlide(slide);

    const idleSub = document.getElementById("psvIdleBannerSub");
    if (idleSub) idleSub.textContent = slide.navLabel || DECK.shortTitle;
    const fClock = document.getElementById("psvFooterClock");
    if (fClock) fClock.textContent = formatBangkokClock();
    const fPage = document.getElementById("psvFooterPageNum");
    if (fPage) fPage.textContent = String(state.slideIdx + 1);

    const nextIdx = (state.slideIdx + 1) % DECK.slides.length;
    const nextSlide = DECK.slides[nextIdx] || DECK.slides[0];
    const upThumb = document.getElementById("psvUpNextThumb");
    const upTitle = document.getElementById("psvUpNextTitle");
    if (upThumb && nextSlide) upThumb.style.backgroundImage = `url("${IMG_DIR}/${nextSlide.bg || "bg_ps14_caring_home.jpg"}?v=${ASSET_VER}")`;
    if (upTitle && nextSlide) upTitle.textContent = nextSlide.navLabel || nextSlide.title || "";

    const slideBody = document.getElementById("psvSlideBody");
    if (slideBody) {
      slideBody.classList.toggle("is-railway-mode", Boolean(slide.type === "timeline"));
      slideBody.classList.toggle("is-qa-live-mode", slide.type === "qa");
      slideBody.classList.toggle("is-embedded-slide-mode", slide.type === "embedded-slide");
      slideBody.classList.toggle("is-full-visual-mode", slide.type === "full-visual");
      slideBody.classList.toggle("is-fullstage-mode", isFullStageSlide(slide));
      slideBody.classList.toggle("is-split-mode", Boolean(
        slide.type === "cover" ||
        slide.type === "loops-matrix" ||
        slide.type === "timeline" ||
        slide.type === "pb-overview" ||
        slide.type === "statute-spotlight" ||
        slide.type === "ltc-4models" ||
        slide.type === "cta-spotlight" ||
        (slide.type === "cta-grid" && slide.hasQrSide) ||
        (slide.type === "q-synthesis-overview" && slide.figImg) ||
        (slide.type === "q-synthesis-level" && slide.figImg) ||
        (slide.type === "prompt" && slide.figImg) ||
        slide.type === "reflection"
      ));
      slideBody.innerHTML = renderSlideInnerHtml(slide);
      preventThaiOrphanWords(slideBody);
      const activeEmbPill = slideBody.querySelector(".psv-emb-page-pill.is-active");
      if (activeEmbPill && activeEmbPill.scrollIntoView) {
        activeEmbPill.scrollIntoView({ inline: "center", block: "nearest" });
      }
      slideBody.querySelectorAll("img").forEach((im) => {
        if (!im.complete) im.addEventListener("load", scheduleFitSlideBody, { once: true });
      });
    }

    const secJumps = document.getElementById("psvSectionJumps");
    if (secJumps && Array.isArray(DECK.sectionBookmarks)) {
      const bms = DECK.sectionBookmarks;
      let activeBmIdx = 0;
      for (let b = 0; b < bms.length; b += 1) {
        if (state.slideIdx >= bms[b].idx) activeBmIdx = b;
      }
      secJumps.innerHTML = bms
        .map(
          (bm, bIdx) =>
            `<button type="button" class="psv-sec-jump-btn${bIdx === activeBmIdx ? " is-active" : ""}" data-psv-idx="${bm.idx}">${esc(bm.label)}</button>`
        )
        .join("");
    }

    const dots = document.getElementById("psvChapterDots");
    if (dots) {
      dots.innerHTML = DECK.slides
        .map(
          (sl, i) =>
            `<button type="button" class="psv-ch-btn${i === state.slideIdx ? " is-active" : ""}" data-psv-idx="${i}">${esc(sl.navLabel)}</button>`
        )
        .join("");
      const activeBtn = dots.querySelector(".psv-ch-btn.is-active");
      if (activeBtn && activeBtn.scrollIntoView) activeBtn.scrollIntoView({ inline: "center", block: "nearest", behavior: "smooth" });
    }

    const footRight = document.getElementById("psvFootRight");
    if (footRight) {
      footRight.innerHTML = `<span class="psv-top-counter" style="color:#fff;font-weight:700">${state.slideIdx + 1} / ${DECK.slides.length}</span>`;
    }

    const modDr = document.getElementById("psvModDrawer");
    const modBody = document.getElementById("psvModBody");
    if (modDr) modDr.hidden = !state.modDrawerOpen;
    if (modBody && state.modDrawerOpen) modBody.innerHTML = renderModeratorDrawerHtml(slide);

    const qrModal = document.getElementById("psvQrModal");
    if (qrModal) {
      qrModal.hidden = !state.qrLightboxOpen;
      if (state.qrLightboxOpen) {
        const askUrl = getQaScanUrl();
        const qrBox = document.getElementById("psvQrBigBox");
        if (qrBox && qrBox.getAttribute("data-qr-url") !== askUrl) {
          qrBox.innerHTML = buildQrSvg(askUrl);
          qrBox.setAttribute("data-qr-url", askUrl);
        }
        refreshQrModalCountOnly();
      }
    }

    if (state.figFullscreenOpen) {
      if (slideHasZoomableFig(slide)) openTakeawayZoomLightbox();
      else closePinZoomLightbox();
    }

    fitCurrentSlideBody();
    scheduleFitSlideBody();
    scheduleNextAmbientTick();
  }

  /* ---------- Lightboxes & Navigation ---------- */
  function slideHasZoomableFig(sl) {
    if (!sl) return false;
    if (sl.figImg) return true;
    if (Array.isArray(sl.figBlocks) && sl.figBlocks.length > 0) return true;
    return false;
  }

  function openPinZoomLightbox(pinIdx) {
    const sl = getCurrentSlide();
    const zoomModal = document.getElementById("psvPinZoomModal");
    const zoomCard = document.getElementById("psvPinZoomCard");
    if (!sl || !Array.isArray(sl.milestones) || !zoomModal || !zoomCard) return;
    const m = sl.milestones[pinIdx];
    if (!m) return;
    state.figFullscreenOpen = false;
    zoomModal.classList.remove("is-fullscreen-fit");
    const numStr = String(pinIdx + 1).padStart(2, "0");
    zoomCard.innerHTML = `
      <div style="display:flex;align-items:center;justify-content:space-between;gap:12px;flex-wrap:wrap">
        <span class="psv-kicker-badge" style="background:#075B73;color:#fff;border-color:#00A2B3">📍 สถานี ${numStr} · ${esc(m.year || "")}</span>
        <button type="button" class="psv-pill-btn is-active" data-psv-act="close-pin-zoom">✕ ปิด (Esc)</button>
      </div>
      ${m.sceneLabel ? `<div style="font-size:13.5px;font-weight:600;color:#7CE8F8">${esc(m.sceneLabel)}</div>` : ""}
      <h3 style="margin:0;font-size:clamp(20px,2.2vw,28px);font-weight:800;color:#fff;line-height:1.3">${esc(m.headline || "")}</h3>
      <p style="margin:0;font-size:16.5px;line-height:1.6;color:#f1f5f9">${esc(m.text || "")}</p>
      ${
        m.quote
          ? `<blockquote class="psv-pin-quote" style="font-size:15.5px;padding:12px 16px;background:rgba(0,162,179,0.18);border-left-color:#00DCF3;color:#fff">${
              m.quoteLabel ? `<span class="psv-pin-quote-lbl">${esc(m.quoteLabel)}</span>` : ""
            }${esc(m.quote)}</blockquote>`
          : ""
      }
    `;
    clearIdleTimer();
    zoomModal.hidden = false;
  }

  function openPolicyZoomLightbox(polIdx) {
    const sl = getCurrentSlide();
    const zoomModal = document.getElementById("psvPinZoomModal");
    const zoomCard = document.getElementById("psvPinZoomCard");
    if (!sl || !Array.isArray(sl.periods) || !zoomModal || !zoomCard) return;
    const p = sl.periods[polIdx];
    if (!p) return;
    state.figFullscreenOpen = false;
    zoomModal.classList.remove("is-fullscreen-fit");
    zoomCard.innerHTML = `
      <div style="display:flex;align-items:center;justify-content:space-between;gap:12px;flex-wrap:wrap">
        <span class="psv-kicker-badge" style="background:#075B73;color:#fff;border-color:#00A2B3">📅 พ.ศ. ${esc(p.year)} · ${esc(p.budget)}</span>
        <button type="button" class="psv-pill-btn is-active" data-psv-act="close-pin-zoom">✕ ปิด (Esc)</button>
      </div>
      <h3 style="margin:0;font-size:clamp(20px,2.2vw,27px);font-weight:800;color:#fff;line-height:1.35">${esc(p.decision)}</h3>
      <blockquote class="psv-pin-quote" style="font-size:16px;padding:12px 16px;background:rgba(0,162,179,0.18);border-left-color:#00DCF3;color:#e0f2fe">${esc(p.problem)}</blockquote>
    `;
    clearIdleTimer();
    zoomModal.hidden = false;
  }

  function openTakeawayZoomLightbox() {
    const sl = getCurrentSlide();
    const zoomModal = document.getElementById("psvPinZoomModal");
    const zoomCard = document.getElementById("psvPinZoomCard");
    if (!sl || !zoomModal || !zoomCard) return;
    let imgName = sl.figImg || "";
    let capText = sl.captionTh || "";
    if (Array.isArray(sl.figBlocks) && sl.figBlocks.length) {
      const fIdx = Math.max(0, Math.min(sl.figBlocks.length - 1, state.activeFigIdx || 0));
      const fb = sl.figBlocks[fIdx];
      if (fb) {
        imgName = fb.img || imgName;
        capText = fb.caption || capText;
      }
    }
    if (!imgName) return;
    state.figFullscreenOpen = true;
    zoomModal.classList.add("is-fullscreen-fit");

    let pagePillsHtml = "";
    if (sl.type === "embedded-slide" && sl.totalPages > 1) {
      const total = sl.totalPages;
      const cur = sl.pageNum || 1;
      const baseIdx = typeof sl.firstPageIdx === "number" ? sl.firstPageIdx : state.slideIdx - (cur - 1);
      for (let p = 1; p <= total; p += 1) {
        pagePillsHtml += `<button type="button" class="psv-emb-page-pill${p === cur ? " is-active" : ""}" data-psv-idx="${baseIdx + p - 1}" title="ไปหน้าที่ ${p}/${total}">${p}</button>`;
      }
    }

    const badgeTxt = sl.deckBadge || sl.lawBadge || sl.navLabel || `Slide ${state.slideIdx + 1}/${DECK.slides.length}`;
    zoomCard.innerHTML = `
      <div class="psv-fs-hud-bar">
        <div class="psv-fs-hud-left">
          <span class="psv-fs-badge">${esc(badgeTxt)}</span>
          <span class="psv-fs-title" title="${esc(sl.title || capText)}">${esc(sl.title || capText)}</span>
        </div>
        <div class="psv-fs-hud-right">
          <button type="button" class="psv-fs-nav-btn" data-psv-act="prev" title="หน้าก่อนหน้า (←)">‹ ก่อนหน้า</button>
          ${pagePillsHtml ? `<div class="psv-emb-pips">${pagePillsHtml}</div>` : ""}
          <button type="button" class="psv-fs-nav-btn is-primary" data-psv-act="next" title="หน้าถัดไป (→ / Space / Click)">ถัดไป ›</button>
          <button type="button" class="psv-fs-exit-btn" data-psv-act="close-pin-zoom" title="ออกจากโหมดขยายเต็มจอ (กด Esc)">✕ ออกจากเต็มจอ (Esc)</button>
        </div>
      </div>
      <div class="psv-fs-stage-canvas" data-psv-act="next" title="คลิกที่สไลด์หรือกดลูกศรขวา (→) เพื่อไปหน้าถัดไปโดยยังอยู่ในโหมดเต็มจอ · กด Esc เพื่อออกจากเต็มจอ">
        <img src="${IMG_DIR}/${esc(imgName)}?v=${ASSET_VER}" alt="${esc(sl.title || "")}" decoding="sync" />
      </div>
    `;
    clearIdleTimer();
    zoomModal.hidden = false;
  }

  function closePinZoomLightbox() {
    const zoomModal = document.getElementById("psvPinZoomModal");
    state.figFullscreenOpen = false;
    if (zoomModal) zoomModal.classList.remove("is-fullscreen-fit");
    if (zoomModal && !zoomModal.hidden) {
      zoomModal.hidden = true;
      resetIdleActivity();
      return true;
    }
    return false;
  }

  function goToSlide(idx, fromAutoCycle, initialQaFocusIdx, preserveFs, initialFigIdx) {
    const keepFs = Boolean(preserveFs && state.figFullscreenOpen);
    state.slideIdx = Math.max(0, Math.min(DECK.slides.length - 1, idx));
    state.qaFocusIdx = typeof initialQaFocusIdx === "number" ? Math.max(0, initialQaFocusIdx) : 0;
    state.activeFigIdx = typeof initialFigIdx === "number" ? Math.max(0, initialFigIdx) : 0;
    if (!keepFs) {
      closePinZoomLightbox();
    } else if (!slideHasZoomableFig(getCurrentSlide())) {
      closePinZoomLightbox();
    }
    if (!fromAutoCycle) resetIdleActivity();
    updateStageView();
    if (state.figFullscreenOpen) openTakeawayZoomLightbox();
  }

  function stepSlide(delta, initialFigIdx) {
    goToSlide((state.slideIdx + delta + DECK.slides.length) % DECK.slides.length, false, 0, true, initialFigIdx);
  }

  function getSlideBuildMaxStep(sl) {
    if (!sl) return 0;
    if (sl.type === "loops-matrix") return 3;
    if ((sl.type === "statute-spotlight" || sl.type === "ltc-4models") && Array.isArray(sl.figBlocks) && sl.figBlocks.length > 1) {
      return sl.figBlocks.length - 1;
    }
    return 0;
  }

  function stepSlideByClicker(delta) {
    const curSlide = getCurrentSlide();
    const maxBuildStep = getSlideBuildMaxStep(curSlide);
    if (maxBuildStep > 0) {
      const curFig = state.activeFigIdx || 0;
      if (delta > 0) {
        if (curFig < maxBuildStep) {
          state.activeFigIdx = curFig + 1;
          resetIdleActivity();
          updateStageView();
          if (state.figFullscreenOpen) openTakeawayZoomLightbox();
          return;
        }
        stepSlide(1, 0);
        return;
      }
      if (delta < 0) {
        if (curFig > 0) {
          state.activeFigIdx = Math.min(maxBuildStep, curFig) - 1;
          resetIdleActivity();
          updateStageView();
          if (state.figFullscreenOpen) openTakeawayZoomLightbox();
          return;
        }
        stepSlide(-1, 0);
        return;
      }
    }
    if (curSlide && curSlide.type === "qa") {
      const qList = getVisibleQaList();
      if (delta > 0) {
        if (qList.length > 0 && state.qaFocusIdx < qList.length - 1) {
          state.qaFocusIdx += 1;
          state.qaViewedIds.add(qList[state.qaFocusIdx].id);
          resetIdleActivity();
          updateStageView();
          return;
        }
        stepSlide(1, 0);
        return;
      }
      if (delta < 0) {
        if (qList.length > 0 && state.qaFocusIdx > 0) {
          state.qaFocusIdx -= 1;
          resetIdleActivity();
          updateStageView();
          return;
        }
        stepSlide(-1, 0);
        return;
      }
    }
    if (delta < 0) {
      const prevIdx = (state.slideIdx - 1 + DECK.slides.length) % DECK.slides.length;
      const prevSl = DECK.slides[prevIdx];
      const prevMaxBuild = getSlideBuildMaxStep(prevSl);
      if (prevMaxBuild > 0) {
        goToSlide(prevIdx, false, 0, Boolean(state.figFullscreenOpen), prevMaxBuild);
        return;
      }
      if (prevSl && prevSl.type === "qa") {
        const qList = getVisibleQaList();
        goToSlide(prevIdx, false, Math.max(0, qList.length - 1), false, 0);
        return;
      }
    }
    stepSlide(delta, 0);
  }

  function bindModalEvents(modal) {
    ["mousemove", "mousedown", "touchstart", "wheel"].forEach((evName) => {
      modal.addEventListener(evName, () => resetIdleActivity(), { passive: true });
    });

    modal.addEventListener("click", (ev) => {
      if (ev.target && ev.target.id === "psvPinZoomModal") {
        closePinZoomLightbox();
        return;
      }
      if (ev.target && ev.target.id === "psvQrModal") {
        state.qrLightboxOpen = false;
        resetIdleActivity();
        updateStageView();
        return;
      }
      const figTabBtn = ev.target.closest("[data-psv-fig-tab]");
      if (figTabBtn) {
        state.activeFigIdx = parseInt(figTabBtn.getAttribute("data-psv-fig-tab"), 10) || 0;
        resetIdleActivity();
        updateStageView();
        return;
      }
      const qaPill = ev.target.closest("[data-psv-qa-idx]");
      if (qaPill) {
        const qIdx = parseInt(qaPill.getAttribute("data-psv-qa-idx"), 10) || 0;
        const qList = getVisibleQaList();
        if (qList[qIdx]) {
          state.qaFocusIdx = qIdx;
          state.qaViewedIds.add(qList[qIdx].id);
          updateStageView();
        }
        return;
      }
      const polZoom = ev.target.closest("[data-psv-pol-zoom]");
      if (polZoom) {
        openPolicyZoomLightbox(parseInt(polZoom.getAttribute("data-psv-pol-zoom"), 10) || 0);
        return;
      }
      const zoomTrig = ev.target.closest("[data-psv-zoom-pin]");
      if (zoomTrig) {
        openPinZoomLightbox(parseInt(zoomTrig.getAttribute("data-psv-zoom-pin"), 10) || 0);
        return;
      }
      const haloPlaque = ev.target.closest("[data-org-key]");
      if (haloPlaque && !haloPlaque.hasAttribute("data-psv-zoom-pin")) {
        const ok = haloPlaque.getAttribute("data-org-key") || "";
        const sl = getCurrentSlide();
        if (sl && Array.isArray(sl.milestones)) {
          const mIdx = sl.milestones.findIndex((m) => m && m.orgKey === ok);
          if (mIdx >= 0) openPinZoomLightbox(mIdx);
        }
        return;
      }
      const idxBtn = ev.target.closest("[data-psv-idx]");
      if (idxBtn) {
        const parsedIdx = parseInt(idxBtn.getAttribute("data-psv-idx"), 10);
        if (!Number.isNaN(parsedIdx)) {
          const keepFsFromModal = Boolean(idxBtn.closest("#psvPinZoomModal") && !idxBtn.classList.contains("is-skip-pill"));
          goToSlide(parsedIdx, false, 0, keepFsFromModal);
        }
        return;
      }
      const loopStepCard = ev.target.closest("[data-psv-loop-step]");
      if (loopStepCard) {
        const targetStep = parseInt(loopStepCard.getAttribute("data-psv-loop-step"), 10) || 0;
        state.activeFigIdx = state.activeFigIdx === targetStep ? 0 : targetStep;
        resetIdleActivity();
        updateStageView();
        return;
      }
      const actEl = ev.target.closest("[data-psv-act]");
      if (!actEl) return;
      const act = actEl.getAttribute("data-psv-act");

      if (act === "prev") {
        stepSlideByClicker(-1);
      } else if (act === "next") {
        stepSlideByClicker(1);
      } else if (act === "force-next-slide") {
        stepSlide(1, 0);
      } else if (act === "qa-prev-item") {
        if (state.qaFocusIdx > 0) {
          state.qaFocusIdx -= 1;
          updateStageView();
        }
      } else if (act === "qa-next-item") {
        const qList = getVisibleQaList();
        if (state.qaFocusIdx < qList.length - 1) {
          state.qaFocusIdx += 1;
          state.qaViewedIds.add(qList[state.qaFocusIdx].id);
          updateStageView();
        }
      } else if (act === "open-qa-composer") {
        openQaComposerModal(false);
      } else if (act === "open-qa-composer-from-qr") {
        state.qrLightboxOpen = false;
        openQaComposerModal(false);
      } else if (act === "jump-qa-slide") {
        state.qrLightboxOpen = false;
        goToSlide(getQaSlideIndex(), false);
      } else if (act === "hide-current-qa") {
        const qList = getVisibleQaList();
        if (qList[state.qaFocusIdx]) hideFloorQuestion(qList[state.qaFocusIdx].id);
      } else if (act === "zoom-takeaway-fig") {
        openTakeawayZoomLightbox();
      } else if (act === "close-pin-zoom") {
        closePinZoomLightbox();
      } else if (act === "toggle-ambient") {
        state.ambientCycle = !state.ambientCycle;
        syncHudButtonsOnly();
        scheduleNextAmbientTick();
      } else if (act === "toggle-theme") {
        toggleThemeMode();
      } else if (act === "font-down") {
        setFontScale(state.fontScale - 0.08);
      } else if (act === "font-up") {
        setFontScale(state.fontScale + 0.08);
      } else if (act === "font-reset") {
        setFontScale(1);
      } else if (act === "toggle-mod-drawer") {
        state.isModerator = true;
        state.modDrawerOpen = !state.modDrawerOpen;
        if (!state.modDrawerOpen) resetIdleActivity();
        else clearIdleTimer();
        updateStageView();
      } else if (act === "toggle-timer") {
        toggleSessionTimer();
      } else if (act === "open-qr-modal") {
        state.qrLightboxOpen = true;
        clearIdleTimer();
        updateStageView();
      } else if (act === "close-qr-modal") {
        state.qrLightboxOpen = false;
        resetIdleActivity();
        updateStageView();
      } else if (act === "clean-now") {
        forceCleanScreenNow();
      } else if (act === "fullscreen") {
        if (!document.fullscreenElement && modal.requestFullscreen) modal.requestFullscreen().catch(() => {});
        else if (document.fullscreenElement && document.exitFullscreen) document.exitFullscreen().catch(() => {});
      } else if (act === "close") {
        closeDeck();
      }
    });

    let touchStartX = 0;
    let touchStartY = 0;
    modal.addEventListener("touchstart", (ev) => {
      if (ev.touches && ev.touches.length === 1) {
        touchStartX = ev.touches[0].clientX;
        touchStartY = ev.touches[0].clientY;
      }
    }, { passive: true });
    modal.addEventListener("touchend", (ev) => {
      if (!ev.changedTouches || ev.changedTouches.length !== 1) return;
      const dx = ev.changedTouches[0].clientX - touchStartX;
      const dy = ev.changedTouches[0].clientY - touchStartY;
      if (Math.abs(dx) > 56 && Math.abs(dx) > Math.abs(dy) * 1.4) {
        if (dx < 0) stepSlideByClicker(1);
        else stepSlideByClicker(-1);
      }
    }, { passive: true });

    window.addEventListener("resize", () => {
      if (state.isOpen) scheduleFitSlideBody();
    });

    document.addEventListener("keydown", (ev) => {
      if (state.qaComposerOpen) {
        if (ev.key === "Escape") {
          ev.preventDefault();
          closeQaComposerModal();
        }
        return;
      }
      if (!state.isOpen) return;
      const tag = ev.target && ev.target.tagName;
      if (tag === "INPUT" || tag === "TEXTAREA" || tag === "SELECT") {
        if (ev.key === "Escape") ev.target.blur();
        return;
      }
      if (ev.key === "Escape") {
        if (closePinZoomLightbox()) return;
        if (state.qrLightboxOpen) {
          state.qrLightboxOpen = false;
          resetIdleActivity();
          updateStageView();
          return;
        }
        if (state.modDrawerOpen) {
          state.modDrawerOpen = false;
          resetIdleActivity();
          updateStageView();
          return;
        }
        closeDeck();
        return;
      }
      resetIdleActivity();
      if (ev.key === "ArrowRight" || ev.key === "PageDown" || ev.key === " " || ev.key === "ArrowDown") {
        ev.preventDefault();
        stepSlideByClicker(1);
      } else if (ev.key === "ArrowLeft" || ev.key === "PageUp" || ev.key === "ArrowUp") {
        ev.preventDefault();
        stepSlideByClicker(-1);
      } else if (ev.key === "p" || ev.key === "P") {
        state.ambientCycle = !state.ambientCycle;
        syncHudButtonsOnly();
        scheduleNextAmbientTick();
      } else if (ev.key === "b" || ev.key === "B") {
        toggleThemeMode();
      } else if (ev.key === "h" || ev.key === "H") {
        forceCleanScreenNow();
      } else if (ev.key === "n" || ev.key === "N" || ev.key === "m" || ev.key === "M") {
        state.isModerator = true;
        state.modDrawerOpen = !state.modDrawerOpen;
        updateStageView();
      } else if (ev.key === "q" || ev.key === "Q") {
        goToSlide(getQaSlideIndex(), false);
      } else if (ev.key === "f" || ev.key === "F") {
        if (!document.fullscreenElement && modal.requestFullscreen) modal.requestFullscreen().catch(() => {});
        else if (document.fullscreenElement && document.exitFullscreen) document.exitFullscreen().catch(() => {});
      } else if (ev.key === "+" || ev.key === "=") {
        setFontScale(state.fontScale + 0.08);
      } else if (ev.key === "-" || ev.key === "_") {
        setFontScale(state.fontScale - 0.08);
      }
    });
  }

  function openDeck(targetIdx, openMod) {
    initLiveSync();
    state.slideIdx = Math.max(0, Math.min(DECK.slides.length - 1, typeof targetIdx === "number" ? targetIdx : 0));
    if (openMod) {
      state.isModerator = true;
      state.modDrawerOpen = true;
    }
    state.isOpen = true;
    state.idleClean = false;
    state.qrLightboxOpen = false;

    const modal = ensureModalElement();
    modal.hidden = false;
    modal.classList.remove("is-idle-clean");
    document.body.classList.add("psv-deck-open");

    if (!state.clockTimer) {
      state.clockTimer = setInterval(() => {
        const c = document.getElementById("psvFooterClock");
        if (c) c.textContent = formatBangkokClock();
      }, 15000);
    }
    updateStageView();
    resetIdleActivity();
  }

  function closeDeck() {
    state.isOpen = false;
    state.ambientCycle = false;
    state.modDrawerOpen = false;
    state.qrLightboxOpen = false;
    clearIdleTimer();
    clearCycleTimer();
    if (!state.qaComposerOpen) document.body.classList.remove("psv-deck-open");
    if (document.fullscreenElement && document.exitFullscreen) document.exitFullscreen().catch(() => {});
    const modal = document.getElementById("panelDeckModal");
    if (modal) modal.hidden = true;
    try {
      history.replaceState(null, "", `${window.location.pathname}#overview`);
    } catch (_) {}
  }

  /* ---------- Mount Executive Companion Overview Hub Behind Modal ---------- */
  function mountCompanionHub() {
    const root = document.getElementById("uhcPs14Hub");
    if (!root) return;
    const spkSlide = DECK.slides.find((s) => s.type === "speaker-prompts");
    const polSlide03 = DECK.slides.find((s) => s.type === "policy-story");
    const loopSlide04 = DECK.slides.find((s) => s.type === "loops-matrix");
    const pbGapSlide = DECK.slides.find((s) => s.type === "pb-overview" && s.isGapTraps);
    const pbOfiSlide = DECK.slides.find((s) => s.type === "pb-overview" && !s.isGapTraps);
    const pbOverview = pbGapSlide || pbOfiSlide;
    const pbPathways = DECK.slides.filter((s) => s.type === "pb-pathway");
    const keyCpb1 = DECK.slides.find((s) => s.type === "key-charter-pb-1");
    const keyCpb2 = DECK.slides.find((s) => s.type === "key-charter-pb-2");
    const qSynOverview = DECK.slides.find((s) => s.type === "q-synthesis-overview");
    const qSynLevels = DECK.slides.filter((s) => s.type === "q-synthesis-level");

    const hubSpks = (Array.isArray(DECK.hubSpeakers) && DECK.hubSpeakers.length ? DECK.hubSpeakers : (spkSlide && spkSlide.speakers) || []);
    const spkCardsHtml = hubSpks
      .map(
        (sp) => `
        <article class="uhc-spk-card">
          <div>
            ${
              sp.dicutImg
                ? `<div class="uhc-spk-dicut-frame"><img src="${esc(sp.dicutImg)}" alt="${esc(sp.name)}" loading="lazy" /></div>`
                : ""
            }
            <span class="uhc-badge" style="margin-bottom:8px">${esc(sp.lens)}</span>
            <h3>${esc(sp.name)}</h3>
            <ul class="uhc-spk-prompts" style="margin-top:10px">
              ${(sp.bullets || []).map((b) => `<li>${esc(b)}</li>`).join("")}
            </ul>
          </div>
          <div style="display:flex;flex-wrap:wrap;gap:6px">
            <button type="button" class="uhc-btn" data-hub-slide="${sp.targetSlideIdx}">🎬 สไลด์ประวัติ →</button>
            ${
              typeof sp.extraDeckIdx === "number"
                ? `<button type="button" class="uhc-btn is-cyan" data-hub-slide="${sp.extraDeckIdx}">${esc(sp.extraDeckLabel || "📊 สไลด์ประกอบ")}</button>`
                : ""
            }
          </div>
        </article>
      `
      )
      .join("");

    const pbPathwayRowsHtml = pbPathways.length
      ? pbPathways
          .map(
            (pw) => `
        <tr>
          <td><strong>${esc(pw.title)}</strong><br/><span style="font-size:12px;color:#008B9C">${esc(pw.lead || "")}</span></td>
          <td>${esc(pw.riskText)}</td>
          <td>${esc(pw.enableText)}</td>
        </tr>
      `
          )
          .join("")
      : ((pbGapSlide && pbGapSlide.items) || [])
          .map((gItem, idx) => {
            const oItem = ((pbOfiSlide && pbOfiSlide.items) || [])[idx] || {};
            return `
        <tr>
          <td><strong>ประเด็นที่ ${esc(gItem.num)}</strong></td>
          <td><strong>${esc(gItem.title)}</strong> — ${esc(gItem.sub)}</td>
          <td><strong>${esc(oItem.title || "")}</strong> — ${esc(oItem.sub || "")}</td>
        </tr>
      `;
          })
          .join("");

    const qSynRowsHtml = qSynLevels
      .map(
        (ql) => `
        <tr>
          <td><strong>${esc(ql.title)}</strong><br/><span style="font-size:12.5px;color:#008B9C"><strong>มุ่งถามว่า:</strong> ${esc(ql.aim)}</span></td>
          <td>${esc(ql.coreQuestion)}</td>
          <td>${esc(ql.essence)}</td>
        </tr>
      `
      )
      .join("");

    const cpbReasonsHtml = ((keyCpb1 && keyCpb1.reasons) || [])
      .map(
        (r) => `
        <div class="uhc-meta-box">
          <div class="uhc-meta-lbl">${esc(r.num)} · ${esc(r.title)}</div>
          <div class="uhc-meta-val">${esc(r.desc)}</div>
        </div>
      `
      )
      .join("");

    const cpbPairingRowsHtml = ((keyCpb2 && keyCpb2.pairingRows) || [])
      .map(
        (r) => `
        <tr>
          <td><strong>${esc(r.mech)}</strong></td>
          <td><strong>${esc(r.role)}</strong></td>
          <td>${esc(r.example)}</td>
        </tr>
      `
      )
      .join("");

    const cpbChannelsHtml = ((keyCpb2 && keyCpb2.channels) || [])
      .map(
        (ch) => `
        <div class="uhc-meta-box">
          <div class="uhc-meta-lbl">${esc(ch.badge)}</div>
          <div class="uhc-meta-val"><strong>${esc(ch.title)}:</strong> ${esc(ch.desc)}</div>
        </div>
      `
      )
      .join("");

    const lawsByDesignHtml = ((polSlide03 && polSlide03.laws) || [])
      .map(
        (lw) => `
        <div class="uhc-meta-box">
          <div class="uhc-meta-lbl">${esc(lw.code)}</div>
          <div class="uhc-meta-val">${esc(lw.desc)}</div>
        </div>
      `
      )
      .join("");

    const polRowsHtml = ((polSlide03 && polSlide03.periods) || [])
      .map(
        (p) => `
        <tr>
          <td><strong>${esc(p.year)}</strong><br/><span style="font-size:12px;color:#008B9C;font-weight:700">${esc(p.budget)}</span></td>
          <td>${esc(p.decision)}</td>
          <td>${esc(p.problem.replace(/^ตอบโจทย์:\s*/, ""))}</td>
        </tr>
      `
      )
      .join("");

    const loopRowsHtml = ((loopSlide04 && loopSlide04.loops) || [])
      .map(
        (lp) => `
        <tr>
          <td><strong>${esc(lp.badge)}</strong><br/><span style="font-size:12.5px;color:#008B9C;font-weight:700">${esc(lp.law)} · ${esc(lp.title)}</span></td>
          <td>${esc(lp.question)}</td>
          <td>${esc(lp.changes)}</td>
        </tr>
      `
      )
      .join("");

    const chButtons = DECK.slides
      .map(
        (sl, idx) =>
          `<button type="button" class="uhc-btn" style="padding:7px 12px;font-size:12.5px" data-hub-slide="${idx}">${esc(sl.navLabel)}</button>`
      )
      .join("");

    const sMap = DECK.slugIndex || {};
    const ltcStartIdx = typeof sMap["ltc-start"] === "number" ? sMap["ltc-start"] : 17;
    const ctaStartIdx = typeof sMap["cta-spotlight-4"] === "number" ? sMap["cta-spotlight-4"] : 31;
    const circleFullIdx = typeof sMap["circle-full"] === "number" ? sMap["circle-full"] : 7;
    const w4pStartIdx = typeof sMap["w4p-start"] === "number" ? sMap["w4p-start"] : 37;
    const santiStartIdx = typeof sMap["santi-start"] === "number" ? sMap["santi-start"] : 42;
    const prapotStartIdx = typeof sMap["prapot-start"] === "number" ? sMap["prapot-start"] : 51;
    const ctaSpotSlide = DECK.slides[ctaStartIdx];

    root.innerHTML = `
      <div class="uhc-top-ribbon">
        <div class="uhc-top-ribbon-title">
          <span>Policy Dialogue Brief</span>
          <span style="color:#00DCF3">|</span>
          <span>ห้องย่อย PS1.4 · National UHC Conference 2026 (4PW)</span>
        </div>
        <div class="uhc-top-ribbon-logos">
          <img src="${IMG_DIR}/uhc_conference_logo_white.png?v=${ASSET_VER}" alt="National UHC Conference" />
          <img src="${IMG_DIR}/logo_ihpp25.png?v=${ASSET_VER}" alt="IHPP Foundation 25" />
          <img src="${IMG_DIR}/logo_rama_hpsr.png?v=${ASSET_VER}" alt="HPSR Ramathibodi" />
          <img src="${IMG_DIR}/logo_nhf_real.png?v=${ASSET_VER}" alt="มูลนิธิสาธารณสุขแห่งชาติ" style="background:#fff;border-radius:6px;padding:2px 5px" />
        </div>
      </div>

      <div class="uhc-hub-inner">
        <section class="uhc-hero-card">
          <div class="uhc-hero-split">
            <div style="display:flex;flex-direction:column;gap:12px;min-width:0">
              <div class="uhc-kicker-row">
                <span class="uhc-badge is-gold">ห้องย่อย PS1.4 · UHC 2026</span>
                <span class="uhc-badge">วันอังคารที่ 1 ธันวาคม 2569 · เวลา 15.30–17.30 น. (120 นาที)</span>
              </div>
              <h1 class="uhc-h1">${esc(DECK.slides[0].title)}</h1>
              <p class="uhc-en-title">${esc(DECK.slides[0].enSubtitle)}</p>
              <div class="uhc-cta-row">
                <button type="button" class="uhc-btn is-primary" data-hub-act="open-stage">📺 เปิดสไลด์เวที (เริ่ม Slide 01)</button>
                <button type="button" class="uhc-btn is-cyan" data-hub-act="open-qa">💬 ส่งคำถาม/ข้อเสนอสด (Live Q&amp;A)</button>
                <button type="button" class="uhc-btn" data-hub-slide="${circleFullIdx}">⭕ วงปีของความไว้ใจ (5 วงรอบ)</button>
                <button type="button" class="uhc-btn" data-hub-slide="${ltcStartIdx}">📊 กรณีศึกษาวิจัย LTC &amp; 4 โมเดล</button>
                <button type="button" class="uhc-btn" data-hub-slide="${ctaStartIdx}">📜 Draft Call to Action 2026</button>
                <button type="button" class="uhc-btn" data-hub-slide="${w4pStartIdx}">🏛️ สไลด์ 4 เสาหลัก (อ.วีระศักดิ์)</button>
                <button type="button" class="uhc-btn" data-hub-slide="${santiStartIdx}">🤝 สไลด์ SIP-PFS (นพ.สันติ · 8 หน้า)</button>
                <button type="button" class="uhc-btn" data-hub-slide="${prapotStartIdx}">🏦 สไลด์ ก้าวต่อไป กปท. (ดร.ประพจน์ · 29 หน้า)</button>
                <button type="button" class="uhc-btn" data-hub-act="open-mod">🎙️ โหมดผู้ดำเนินรายการ (+ โพยคำถาม)</button>
                <a class="uhc-btn" href="${esc(DECK.pdfHref)}" target="_blank" rel="noopener">📄 เอกสารวิทยากร (PDF)</a>
                <button type="button" class="uhc-btn" data-hub-act="toggle-theme">🎨 สลับโทนสี Light / Cinema</button>
              </div>
            </div>
            <div class="uhc-hero-emblem-box">
              <img src="${IMG_DIR}/uhc2026_hands_real.png?v=${ASSET_VER}" alt="UHC 2026 Shared Ownership" />
            </div>
          </div>
        </section>

        <section class="uhc-sec-card">
          <h2 class="uhc-sec-title">01 · ภาพรวมห้องย่อย โจทย์หลัก และเจตนารมณ์ช่องทางกฎหมายโดยการออกแบบ (By Design)</h2>
          <div class="uhc-meta-grid">
            <div class="uhc-meta-box">
              <div class="uhc-meta-lbl">การประชุมวิชาการระดับชาติ</div>
              <div class="uhc-meta-val">การประชุมวิชาการระดับชาติด้านหลักประกันสุขภาพถ้วนหน้า พ.ศ. 2569 ธีม “ยกระดับการอภิบาลระบบหลักประกันสุขภาพถ้วนหน้าผ่านกระบวนการนโยบายสาธารณะแบบมีส่วนร่วมบนฐานแห่งปัญญา (4PW)”</div>
            </div>
            <div class="uhc-meta-box">
              <div class="uhc-meta-lbl">ผู้ดำเนินรายการ &amp; รูปแบบ</div>
              <div class="uhc-meta-val"><strong>อ.นพ.ณัฐวุฒิ เอี่ยงธนรัตน์</strong> (หน่วยวิจัยนโยบายและระบบสุขภาพ คณะแพทยศาสตร์ รพ.รามาธิบดี ม.มหิดล) · วงสนทนาจากเรื่องเล่าบนเวทีโซฟา ตามด้วยสนทนาถามตอบกับผู้เข้าร่วม</div>
            </div>
            <div class="uhc-meta-box">
              <div class="uhc-meta-lbl">โจทย์และคำถามหลักของห้อง</div>
              <div class="uhc-meta-val">งบ LTC เพิ่มจาก 600 ลบ. (2559) เป็น 2,769.55 ลบ. แต่ยังเน้นเบิกจ่ายด้านสุขภาพ ท้องถิ่นกังวลการตรวจสอบ ทั้งที่กฎหมายออกแบบเจตนารมณ์ไว้ครบ ทั้ง ม.47 (ท้องถิ่นร่วมบริหารกองทุนพื้นที่), ม.18(8) (ปรับกติการ่วมกัน) และ ม.18(9) (ชุมชนร่วมบริหารงบและจัดบริการ — ใช้จริงเพียง 0.32%)</div>
            </div>
          </div>
          <div class="uhc-meta-grid">${lawsByDesignHtml}</div>
        </section>

        <section class="uhc-sec-card">
          <h2 class="uhc-sec-title">02 · ภาพความสำเร็จ “วงปีของความไว้ใจ” (Circle of Empowerment) &amp; ร่าง Call to Action 2026 (เน้นข้อ 4 การร่วมตัดสินใจ)</h2>
          <div class="uhc-hub-fig169">
            <img src="${IMG_DIR}/fig_circle_of_empowerment_th.png?v=${ASSET_VER}" alt="วงปีของความไว้ใจ (Indigenous Circle of Empowerment 5 วงรอบ)" loading="lazy" />
          </div>
          ${
            ctaSpotSlide
              ? `<div class="uhc-meta-box"><div class="uhc-meta-lbl">${esc(ctaSpotSlide.spotlightBadge)} — ${esc(ctaSpotSlide.spotlightTitle)}</div><div class="uhc-meta-val">${esc(ctaSpotSlide.spotlightBody)}</div></div>`
              : ""
          }
        </section>

        <section class="uhc-sec-card">
          <h2 class="uhc-sec-title">03 · สารบัญสไลด์เวทีทั้ง ${DECK.slides.length} หน้า (คลิกเปิดฉายหน้าใดก็ได้ทันที)</h2>
          <div style="display:flex;flex-wrap:wrap;gap:8px">${chButtons}</div>
        </section>

        <section class="uhc-sec-card">
          <h2 class="uhc-sec-title">04 · บทบาทและประเด็นชวนคิดรายวิทยากรทั้ง 4 ท่าน</h2>
          <div class="uhc-spk-grid">${spkCardsHtml}</div>
        </section>

        <section class="uhc-sec-card">
          <h2 class="uhc-sec-title">04 · แนวทางการสังเคราะห์คำถาม (จากการทบทวนวรรณกรรม &amp; Focus Group Discussion): โจทย์หลัก 3 ระดับ</h2>
          <p style="margin:0;font-size:15px;line-height:1.6;font-weight:600">${esc(qSynOverview ? qSynOverview.title : "")} — ${esc(qSynOverview ? qSynOverview.leadParagraph : "")}</p>
          <div class="uhc-table-wrap">
            <table class="uhc-table">
              <thead><tr><th style="width:26%">ระดับโจทย์ &amp; สิ่งที่มุ่งถาม</th><th style="width:44%">โจทย์สังเคราะห์หลัก &amp; กรอบข้อจำกัดที่เปลี่ยนตามระดับ</th><th style="width:30%">แก่นของระดับนี้</th></tr></thead>
              <tbody>${qSynRowsHtml}</tbody>
            </table>
          </div>
        </section>

        <section class="uhc-sec-card">
          <h2 class="uhc-sec-title">05 · Key Message: ยกระดับการอภิบาล UHC ด้วย “Agenda Setting จากการมีส่วนร่วมในพื้นที่ × งบประมาณแบบมีส่วนร่วม (PB)”</h2>
          <p style="margin:0;font-size:15px;line-height:1.6;font-weight:600">${esc(keyCpb1 ? keyCpb1.coreThesis : "")}</p>
          <div class="uhc-meta-grid">${cpbReasonsHtml}</div>
          <div class="uhc-table-wrap">
            <table class="uhc-table">
              <thead><tr><th>กลไก</th><th>บทบาทหน้าที่</th><th>ตัวอย่างการนำไปใช้จริง</th></tr></thead>
              <tbody>${cpbPairingRowsHtml}</tbody>
            </table>
          </div>
          <div class="uhc-meta-grid">${cpbChannelsHtml}</div>
        </section>

        <section class="uhc-sec-card">
          <h2 class="uhc-sec-title">06 · พลวัตความเชื่อมโยงของระบบ &amp; 5 แนวทางสำคัญจาก Policy Brief</h2>
          <p style="margin:0;font-size:14.5px;line-height:1.6">${esc(pbOverview ? pbOverview.leadParagraph : "")}</p>
          <div class="uhc-hub-fig169">
            <img src="${IMG_DIR}/fig_4pw_cld.png?v=${ASSET_VER}" alt="Causal Loop Diagram ของการมีส่วนร่วมทางสังคมในระบบหลักประกันสุขภาพ" loading="lazy" />
          </div>
          <div class="uhc-table-wrap">
            <table class="uhc-table">
              <thead><tr><th style="width:26%">แนวทางสำคัญ</th><th style="width:34%">ความเสี่ยงที่ควรจัดการ</th><th style="width:40%">เงื่อนไขที่ควรส่งเสริม &amp; พลังสะท้อนกลับ</th></tr></thead>
              <tbody>${pbPathwayRowsHtml}</tbody>
            </table>
          </div>
        </section>

        <section class="uhc-sec-card">
          <h2 class="uhc-sec-title">07 · กรอบการเรียนรู้สามระดับ (Pahl-Wostl, 2009) และแนวคำถามหลัก</h2>
          <div class="uhc-table-wrap">
            <table class="uhc-table">
              <thead><tr><th>ระดับการเรียนรู้ &amp; เจตนารมณ์มาตรา</th><th>คำถามหลัก</th><th>สิ่งที่เปลี่ยน</th></tr></thead>
              <tbody>${loopRowsHtml}</tbody>
            </table>
          </div>
        </section>

        <section class="uhc-sec-card">
          <h2 class="uhc-sec-title">08 · ข้อมูลพื้นฐาน: 5 จังหวะของนโยบายการดูแลระยะยาว (พ.ศ. 2558–2569)</h2>
          <div class="uhc-table-wrap">
            <table class="uhc-table">
              <thead><tr><th>ช่วงเวลา / งบ</th><th>การตัดสินใจสำคัญ</th><th>ปัญหาที่ตอบ</th></tr></thead>
              <tbody>${polRowsHtml}</tbody>
            </table>
          </div>
        </section>
      </div>
    `;

    root.addEventListener("click", (ev) => {
      const slBtn = ev.target.closest("[data-hub-slide]");
      if (slBtn) {
        openDeck(parseInt(slBtn.getAttribute("data-hub-slide"), 10) || 0);
        return;
      }
      const actBtn = ev.target.closest("[data-hub-act]");
      if (!actBtn) return;
      const act = actBtn.getAttribute("data-hub-act");
      if (act === "open-stage") openDeck(0, false);
      else if (act === "open-mod") openDeck(0, true);
      else if (act === "open-qa") openQaComposerModal(true);
      else if (act === "toggle-theme") toggleThemeMode();
    });
  }

  function handleRouteInit() {
    mountCompanionHub();
    const params = new URLSearchParams(window.location.search);
    const h = (window.location.hash || "").replace(/^#/, "").toLowerCase();
    const qaParam = (params.get("qa") || params.get("ask") || "").toLowerCase();

    if (h === QA_HASH_SLUG || h === "panel-qa" || qaParam === "1" || qaParam === "true") {
      openQaComposerModal(true);
      return;
    }
    if (h === "overview" || h === "brief" || params.get("view") === "overview") {
      return;
    }
    const slideMatch = h.match(/^s(\d+)$/);
    const startSlide = slideMatch ? Math.max(0, parseInt(slideMatch[1], 10) - 1) : 0;
    openDeck(startSlide, state.isModerator);
  }

  window.UHC2026_PS14_STAGE = {
    open: openDeck,
    close: closeDeck,
    openQaComposer: openQaComposerModal,
    submitLiveQuestion: submitLiveFloorQuestion,
    getLiveQuestions: getVisibleQaList,
    goToSlide,
    toggleThemeMode
  };

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", handleRouteInit);
  } else {
    handleRouteInit();
  }
})();
