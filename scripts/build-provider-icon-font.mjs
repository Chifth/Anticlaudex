#!/usr/bin/env node
/**
 * Builds `assets/anticlaudex-icons.woff` — a compact OpenType (TrueType + COLR v0 / CPAL)
 * WOFF 1.0 icon font for VS Code / Antigravity IDE `contributes.icons`.
 *
 * Includes 30 glyphs (U+E001..U+E01E):
 *  - Gemini 4-color sparkle (idle, unread dot badge, 8 orbital-ring running frames)
 *  - Claude terracotta sunburst (idle, unread dot badge, 8 orbital-ring running frames)
 *  - Codex / OpenAI blossom in theme foreground `currentColor` (0xFFFF) so it adapts
 *    automatically to dark and light themes (idle, unread dot badge, 8 orbital-ring frames)
 *
 * Uses only Node.js built-ins (`node:fs`, `node:path`, `node:zlib`).
 */

import * as fs from 'node:fs';
import * as path from 'node:path';
import * as zlib from 'node:zlib';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const REPO_ROOT = path.resolve(__dirname, '..');
const OUTPUT_WOFF = path.join(REPO_ROOT, 'assets', 'anticlaudex-icons.woff');

// ─── Font Metrics (matches VS Code Codicon vertical alignment) ───────────────
const UNITS_PER_EM = 1000;
const ASCENDER = 850;
const DESCENDER = -150;
const ADVANCE_WIDTH = 1000;
const CENTER_X = 500;
const CENTER_Y = 350; // midpoint of [-150, 850]

// ─── CPAL Color Palette (RGBA) ───────────────────────────────────────────────
// Index 0xFFFF in OpenType COLR v0 means "use CSS foreground currentColor"
// (adapts automatically to dark & light IDE themes).
// All 3 provider icons (Gemini, Claude, Codex) render purely in theme
// `currentColor`; only the tiny unread-completion dot uses an accent color.
const FG_COLOR_INDEX = 0xffff;
const PALETTE_RGBA = [
    [0x38, 0xbd, 0xf8, 0xff], // 0: Unread Badge #38BDF8
];

// ─── SVG Path Parser (flattens M/L/H/V/Q/C/A/Z into clean polylines) ─────────
function tokenizeSvgPath(d) {
    // Handles compact SVG arc flags like `a2.97 2.97 0 01-.104-.729` where
    // large-arc-flag and sweep-flag are single digits without whitespace.
    const tokens = [];
    let i = 0;
    let cmd = '';
    let arcParamIndex = 0;
    const len = d.length;
    const skipSep = () => {
        while (i < len && /[\s,]/.test(d[i])) i++;
    };
    const readNumber = () => {
        skipSep();
        const m = /^[+-]?(?:\d+\.?\d*|\.\d+)(?:[eE][+-]?\d+)?/.exec(d.slice(i));
        if (!m) return null;
        i += m[0].length;
        return parseFloat(m[0]);
    };
    const readFlag = () => {
        skipSep();
        if (i < len && (d[i] === '0' || d[i] === '1')) {
            return parseInt(d[i++], 10);
        }
        return null;
    };
    while (i < len) {
        skipSep();
        if (i >= len) break;
        if (/[a-zA-Z]/.test(d[i])) {
            cmd = d[i++];
            tokens.push(cmd);
            arcParamIndex = 0;
            continue;
        }
        if (cmd === 'A' || cmd === 'a') {
            if (arcParamIndex === 3 || arcParamIndex === 4) {
                const f = readFlag();
                if (f === null) throw new Error(`Expected arc flag at offset ${i}`);
                tokens.push(f);
            } else {
                const n = readNumber();
                if (n === null) throw new Error(`Expected arc number at offset ${i}`);
                tokens.push(n);
            }
            arcParamIndex = (arcParamIndex + 1) % 7;
        } else {
            const n = readNumber();
            if (n === null) throw new Error(`Expected number at offset ${i} near "${d.slice(i, i + 16)}"`);
            tokens.push(n);
        }
    }
    return tokens;
}

function evalQuad(p0, p1, p2, t) {
    const u = 1 - t;
    return [
        u * u * p0[0] + 2 * u * t * p1[0] + t * t * p2[0],
        u * u * p0[1] + 2 * u * t * p1[1] + t * t * p2[1],
    ];
}

function evalCubic(p0, p1, p2, p3, t) {
    const u = 1 - t;
    return [
        u * u * u * p0[0] + 3 * u * u * t * p1[0] + 3 * u * t * t * p2[0] + t * t * t * p3[0],
        u * u * u * p0[1] + 3 * u * u * t * p1[1] + 3 * u * t * t * p2[1] + t * t * t * p3[1],
    ];
}

function arcToPoints(x1, y1, rxIn, ryIn, phiDeg, largeArc, sweep, x2, y2, segments = 10) {
    if (Math.hypot(x2 - x1, y2 - y1) < 1e-6) return [];
    let rx = Math.abs(rxIn);
    let ry = Math.abs(ryIn);
    if (rx < 1e-6 || ry < 1e-6) return [[x2, y2]];
    const phi = (phiDeg * Math.PI) / 180;
    const cosPhi = Math.cos(phi);
    const sinPhi = Math.sin(phi);
    const dx2 = (x1 - x2) / 2;
    const dy2 = (y1 - y2) / 2;
    const x1p = cosPhi * dx2 + sinPhi * dy2;
    const y1p = -sinPhi * dx2 + cosPhi * dy2;

    const lambda = (x1p * x1p) / (rx * rx) + (y1p * y1p) / (ry * ry);
    if (lambda > 1) {
        const s = Math.sqrt(lambda);
        rx *= s;
        ry *= s;
    }
    const rx2 = rx * rx;
    const ry2 = ry * ry;
    const x1p2 = x1p * x1p;
    const y1p2 = y1p * y1p;
    const num = Math.max(0, rx2 * ry2 - rx2 * y1p2 - ry2 * x1p2);
    const den = rx2 * y1p2 + ry2 * x1p2;
    const coef = (largeArc === sweep ? -1 : 1) * Math.sqrt(den > 0 ? num / den : 0);
    const cxp = coef * ((rx * y1p) / ry);
    const cyp = coef * (-(ry * x1p) / rx);
    const cx = cosPhi * cxp - sinPhi * cyp + (x1 + x2) / 2;
    const cy = sinPhi * cxp + cosPhi * cyp + (y1 + y2) / 2;

    const angle = (ux, uy, vx, vy) => {
        const dot = ux * vx + uy * vy;
        const len = Math.hypot(ux, uy) * Math.hypot(vx, vy);
        const c = Math.max(-1, Math.min(1, len > 0 ? dot / len : 1));
        const sign = ux * vy - uy * vx < 0 ? -1 : 1;
        return sign * Math.acos(c);
    };

    const ux = (x1p - cxp) / rx;
    const uy = (y1p - cyp) / ry;
    const vx = (-x1p - cxp) / rx;
    const vy = (-y1p - cyp) / ry;
    const theta1 = angle(1, 0, ux, uy);
    let dTheta = angle(ux, uy, vx, vy);
    if (!sweep && dTheta > 0) dTheta -= 2 * Math.PI;
    if (sweep && dTheta < 0) dTheta += 2 * Math.PI;

    const pts = [];
    const steps = Math.max(4, Math.ceil((Math.abs(dTheta) / (Math.PI / 2)) * segments));
    for (let i = 1; i <= steps; i++) {
        const th = theta1 + (dTheta * i) / steps;
        const ex = rx * Math.cos(th);
        const ey = ry * Math.sin(th);
        pts.push([cosPhi * ex - sinPhi * ey + cx, sinPhi * ex + cosPhi * ey + cy]);
    }
    return pts;
}

function parseSvgPathToContours(d, curveSteps = 8) {
    const tokens = tokenizeSvgPath(d);
    const contours = [];
    let current = [];
    let i = 0;
    let cmd = '';
    let cx = 0;
    let cy = 0;
    let sx = 0;
    let sy = 0;
    let lastCtrlX = 0;
    let lastCtrlY = 0;
    let lastCmd = '';

    const finishContour = () => {
        if (current.length >= 3) {
            // Remove duplicate closing point if identical to start
            const first = current[0];
            const last = current[current.length - 1];
            if (Math.hypot(first[0] - last[0], first[1] - last[1]) < 1e-4) {
                current.pop();
            }
            if (current.length >= 3) contours.push(current);
        }
        current = [];
    };

    const pushPt = (x, y) => {
        if (current.length === 0 || Math.hypot(current[current.length - 1][0] - x, current[current.length - 1][1] - y) > 1e-4) {
            current.push([x, y]);
        }
    };

    const nextNum = () => {
        const v = tokens[i++];
        if (typeof v !== 'number') throw new Error(`Expected number in SVG path at token ${i - 1}, got ${v}`);
        return v;
    };

    while (i < tokens.length) {
        if (typeof tokens[i] === 'string') {
            cmd = tokens[i++];
        }
        switch (cmd) {
            case 'M':
            case 'm': {
                finishContour();
                const isRel = cmd === 'm';
                const nx = nextNum() + (isRel ? cx : 0);
                const ny = nextNum() + (isRel ? cy : 0);
                cx = sx = nx;
                cy = sy = ny;
                pushPt(cx, cy);
                cmd = isRel ? 'l' : 'L';
                lastCmd = 'M';
                break;
            }
            case 'L':
            case 'l': {
                const isRel = cmd === 'l';
                cx = nextNum() + (isRel ? cx : 0);
                cy = nextNum() + (isRel ? cy : 0);
                pushPt(cx, cy);
                lastCmd = 'L';
                break;
            }
            case 'H':
            case 'h': {
                const isRel = cmd === 'h';
                cx = nextNum() + (isRel ? cx : 0);
                pushPt(cx, cy);
                lastCmd = 'H';
                break;
            }
            case 'V':
            case 'v': {
                const isRel = cmd === 'v';
                cy = nextNum() + (isRel ? cy : 0);
                pushPt(cx, cy);
                lastCmd = 'V';
                break;
            }
            case 'Q':
            case 'q': {
                const isRel = cmd === 'q';
                const qx = nextNum() + (isRel ? cx : 0);
                const qy = nextNum() + (isRel ? cy : 0);
                const ex = nextNum() + (isRel ? cx : 0);
                const ey = nextNum() + (isRel ? cy : 0);
                const p0 = [cx, cy];
                for (let s = 1; s <= curveSteps; s++) {
                    const pt = evalQuad(p0, [qx, qy], [ex, ey], s / curveSteps);
                    pushPt(pt[0], pt[1]);
                }
                lastCtrlX = qx;
                lastCtrlY = qy;
                cx = ex;
                cy = ey;
                lastCmd = 'Q';
                break;
            }
            case 'T':
            case 't': {
                const isRel = cmd === 't';
                const qx = (lastCmd === 'Q' || lastCmd === 'T') ? 2 * cx - lastCtrlX : cx;
                const qy = (lastCmd === 'Q' || lastCmd === 'T') ? 2 * cy - lastCtrlY : cy;
                const ex = nextNum() + (isRel ? cx : 0);
                const ey = nextNum() + (isRel ? cy : 0);
                const p0 = [cx, cy];
                for (let s = 1; s <= curveSteps; s++) {
                    const pt = evalQuad(p0, [qx, qy], [ex, ey], s / curveSteps);
                    pushPt(pt[0], pt[1]);
                }
                lastCtrlX = qx;
                lastCtrlY = qy;
                cx = ex;
                cy = ey;
                lastCmd = 'T';
                break;
            }
            case 'C':
            case 'c': {
                const isRel = cmd === 'c';
                const x1 = nextNum() + (isRel ? cx : 0);
                const y1 = nextNum() + (isRel ? cy : 0);
                const x2 = nextNum() + (isRel ? cx : 0);
                const y2 = nextNum() + (isRel ? cy : 0);
                const ex = nextNum() + (isRel ? cx : 0);
                const ey = nextNum() + (isRel ? cy : 0);
                const p0 = [cx, cy];
                for (let s = 1; s <= curveSteps; s++) {
                    const pt = evalCubic(p0, [x1, y1], [x2, y2], [ex, ey], s / curveSteps);
                    pushPt(pt[0], pt[1]);
                }
                lastCtrlX = x2;
                lastCtrlY = y2;
                cx = ex;
                cy = ey;
                lastCmd = 'C';
                break;
            }
            case 'A':
            case 'a': {
                const isRel = cmd === 'a';
                const rx = nextNum();
                const ry = nextNum();
                const rot = nextNum();
                const large = nextNum();
                const sweep = nextNum();
                const ex = nextNum() + (isRel ? cx : 0);
                const ey = nextNum() + (isRel ? cy : 0);
                for (const pt of arcToPoints(cx, cy, rx, ry, rot, large !== 0, sweep !== 0, ex, ey, curveSteps)) {
                    pushPt(pt[0], pt[1]);
                }
                cx = ex;
                cy = ey;
                lastCmd = 'A';
                break;
            }
            case 'Z':
            case 'z': {
                cx = sx;
                cy = sy;
                finishContour();
                lastCmd = 'Z';
                break;
            }
            default:
                throw new Error(`Unsupported SVG path command: ${cmd}`);
        }
    }
    finishContour();
    return contours;
}

// ─── Geometry Helpers (SVG 0..24 -> TTF Y-up & Winding Normalization) ────────
function signedArea(pts) {
    let sum = 0;
    for (let i = 0; i < pts.length; i++) {
        const [x1, y1] = pts[i];
        const [x2, y2] = pts[(i + 1) % pts.length];
        sum += x1 * y2 - x2 * y1;
    }
    return sum / 2;
}

/**
 * Transform contours from 24x24 SVG space (Y-down) into TTF space (Y-up).
 * Ensures the largest-area contour is clockwise (negative signed area in Y-up),
 * reversing all sibling contours together to preserve inner-hole winding.
 */
function transformSvgContoursToTtf(contours, boxSize, cx = CENTER_X, cy = CENTER_Y) {
    const scale = boxSize / 24;
    let out = contours.map(pts =>
        pts.map(([x, y]) => [
            Math.round(cx + (x - 12) * scale),
            Math.round(cy - (y - 12) * scale),
        ]),
    );
    // Deduplicate consecutive rounded vertices
    out = out
        .map(pts => {
            const clean = [];
            for (const p of pts) {
                if (clean.length === 0 || clean[clean.length - 1][0] !== p[0] || clean[clean.length - 1][1] !== p[1]) {
                    clean.push(p);
                }
            }
            if (clean.length >= 2 && clean[0][0] === clean[clean.length - 1][0] && clean[0][1] === clean[clean.length - 1][1]) {
                clean.pop();
            }
            return clean;
        })
        .filter(pts => pts.length >= 3);

    if (out.length === 0) return out;
    let maxIdx = 0;
    let maxAbs = 0;
    for (let i = 0; i < out.length; i++) {
        const a = Math.abs(signedArea(out[i]));
        if (a > maxAbs) {
            maxAbs = a;
            maxIdx = i;
        }
    }
    // TrueType outer contour MUST be clockwise (negative signed area in Y-up)
    if (signedArea(out[maxIdx]) > 0) {
        out = out.map(pts => [...pts].reverse());
    }
    return out;
}

/**
 * Build a crisp circular ring arc with rounded endcaps in TTF space (Y-up).
 * `startAngleDeg` rotates clockwise on screen (0° = top 12 o'clock).
 */
function buildOrbitalArcContour(cx, cy, rOuter, rInner, startDegCw, sweepDegCw) {
    const rMid = (rOuter + rInner) / 2;
    const capR = (rOuter - rInner) / 2;
    const arcSteps = 18;
    const capSteps = 6;
    const pts = [];

    // Screen clockwise angle theta from top (0° = +Y, 90° = +X):
    // x = cx + r * sin(rad), y = cy + r * cos(rad)
    const ptAt = (deg, r) => {
        const rad = (deg * Math.PI) / 180;
        return [Math.round(cx + r * Math.sin(rad)), Math.round(cy + r * Math.cos(rad))];
    };

    // Outer arc from start to end (clockwise)
    for (let i = 0; i <= arcSteps; i++) {
        const deg = startDegCw + (sweepDegCw * i) / arcSteps;
        pts.push(ptAt(deg, rOuter));
    }
    // Rounded endcap at endDeg
    const endRad = ((startDegCw + sweepDegCw) * Math.PI) / 180;
    const endCx = cx + rMid * Math.sin(endRad);
    const endCy = cy + rMid * Math.cos(endRad);
    for (let i = 1; i < capSteps; i++) {
        const phi = endRad + (Math.PI * i) / capSteps;
        pts.push([Math.round(endCx + capR * Math.sin(phi)), Math.round(endCy + capR * Math.cos(phi))]);
    }
    // Inner arc from end back to start (counter-clockwise)
    for (let i = arcSteps; i >= 0; i--) {
        const deg = startDegCw + (sweepDegCw * i) / arcSteps;
        pts.push(ptAt(deg, rInner));
    }
    // Rounded endcap at startDeg
    const startRad = (startDegCw * Math.PI) / 180;
    const startCx = cx + rMid * Math.sin(startRad);
    const startCy = cy + rMid * Math.cos(startRad);
    for (let i = 1; i < capSteps; i++) {
        const phi = startRad + Math.PI + (Math.PI * i) / capSteps;
        pts.push([Math.round(startCx + capR * Math.sin(phi)), Math.round(startCy + capR * Math.cos(phi))]);
    }

    const clean = [];
    for (const p of pts) {
        if (clean.length === 0 || clean[clean.length - 1][0] !== p[0] || clean[clean.length - 1][1] !== p[1]) {
            clean.push(p);
        }
    }
    if (clean.length >= 2 && clean[0][0] === clean[clean.length - 1][0] && clean[0][1] === clean[clean.length - 1][1]) {
        clean.pop();
    }
    if (signedArea(clean) > 0) clean.reverse();
    return [clean];
}

function buildCircleContour(cx, cy, radius, segments = 18) {
    const pts = [];
    for (let i = 0; i < segments; i++) {
        const rad = (2 * Math.PI * i) / segments;
        pts.push([Math.round(cx + radius * Math.sin(rad)), Math.round(cy + radius * Math.cos(rad))]);
    }
    if (signedArea(pts) > 0) pts.reverse();
    return [pts];
}

// ─── Provider Vector Definitions (24x24 viewBox) ─────────────────────────────

// Gemini 4-point sparkle star (smooth curved tips matching Google Gemini mark)
const GEMINI_FULL_PATH =
    'M 12 0.8 ' +
    'C 13.1 6.7, 17.3 10.9, 23.2 12 ' +
    'C 17.3 13.1, 13.1 17.3, 12 23.2 ' +
    'C 10.9 17.3, 6.7 13.1, 0.8 12 ' +
    'C 6.7 10.9, 10.9 6.7, 12 0.8 Z';

// Colored Gemini petals (overlaid cleanly on top of the full blue star base so
// there are zero anti-aliasing seam gaps at 14-16px status bar sizes)
const GEMINI_TOP_RED_PATH =
    'M 12 0.8 ' +
    'C 12.95 5.8, 15.0 9.1, 16.0 10.2 ' +
    'L 11.4 11.4 ' +
    'L 8.0 10.2 ' +
    'C 9.5 8.8, 11.15 5.6, 12 0.8 Z';

const GEMINI_LEFT_YELLOW_PATH =
    'M 0.8 12 ' +
    'C 5.6 11.15, 8.8 9.5, 10.2 8.0 ' +
    'L 11.5 12 ' +
    'L 10.2 16.0 ' +
    'C 8.8 14.5, 5.6 12.85, 0.8 12 Z';

const GEMINI_BOTTOM_GREEN_PATH =
    'M 12 23.2 ' +
    'C 11.15 18.4, 9.5 15.2, 8.0 13.8 ' +
    'L 11.4 12.6 ' +
    'L 16.0 13.8 ' +
    'C 15.0 14.9, 12.95 18.2, 12 23.2 Z';

// Claude 12-ray sunburst (24x24 viewBox)
const CLAUDE_PATH =
    'M4.709 15.955l4.72-2.647.08-.23-.08-.128H9.2l-.79-.048-2.698-.073-2.339-.097-2.266-.122-.571-.121L0 11.784l.055-.352.48-.321.686.06 1.52.103 2.278.158 1.652.097 2.449.255h.389l.055-.157-.134-.098-.103-.097-2.358-1.596-2.552-1.688-1.336-.972-.724-.491-.364-.462-.158-1.008.656-.722.881.06.225.061.893.686 1.908 1.476 2.491 1.833.365.304.145-.103.019-.073-.164-.274-1.355-2.446-1.446-2.49-.644-1.032-.17-.619a2.97 2.97 0 01-.104-.729L6.283.134 6.696 0l.996.134.42.364.62 1.414 1.002 2.229 1.555 3.03.456.898.243.832.091.255h.158V9.01l.128-1.706.237-2.095.23-2.695.08-.76.376-.91.747-.492.584.28.48.685-.067.444-.286 1.851-.559 2.903-.364 1.942h.212l.243-.242.985-1.306 1.652-2.064.73-.82.85-.904.547-.431h1.033l.76 1.129-.34 1.166-1.064 1.347-.881 1.142-1.264 1.7-.79 1.36.073.11.188-.02 2.856-.606 1.543-.28 1.841-.315.833.388.091.395-.328.807-1.969.486-2.309.462-3.439.813-.042.03.049.061 1.549.146.662.036h1.622l3.02.225.79.522.474.638-.079.485-1.215.62-1.64-.389-3.829-.91-1.312-.329h-.182v.11l1.093 1.068 2.006 1.81 2.509 2.33.127.578-.322.455-.34-.049-2.205-1.657-.851-.747-1.926-1.62h-.128v.17l.444.649 2.345 3.521.122 1.08-.17.353-.608.213-.668-.122-1.374-1.925-1.415-2.167-1.143-1.943-.14.08-.674 7.254-.316.37-.729.28-.607-.461-.322-.747.322-1.476.389-1.924.315-1.53.286-1.9.17-.632-.012-.042-.14.018-1.434 1.967-2.18 2.945-1.726 1.845-.414.164-.717-.37.067-.662.401-.589 2.388-3.036 1.44-1.882.93-1.086-.006-.158h-.055L4.132 18.56l-1.13.146-.487-.456.061-.746.231-.243 1.908-1.312-.006.006z';

// Codex / OpenAI 6-petal blossom knot (24x24 viewBox)
const CODEX_PATH =
    'M13.795 23.856q-1.188 0-2.256-.448a6.1 6.1 0 0 1-1.9-1.247 5.8 5.8 0 0 1-1.875.306 5.8 5.8 0 0 1-2.944-.777 6.1 6.1 0 0 1-2.184-2.12q-.807-1.34-.808-2.99 0-.682.19-1.482a6.3 6.3 0 0 1-1.472-2.002 5.76 5.76 0 0 1 .024-4.85q.546-1.177 1.52-2.024a5.5 5.5 0 0 1 2.303-1.2A5.55 5.55 0 0 1 5.485 2.62 6.06 6.06 0 0 1 7.575.925 5.85 5.85 0 0 1 10.21.313q1.187 0 2.255.447a6.1 6.1 0 0 1 1.9 1.248 5.8 5.8 0 0 1 1.875-.306q1.59 0 2.944.776a5.9 5.9 0 0 1 2.16 2.12q.832 1.34.832 2.99 0 .682-.19 1.483a6.2 6.2 0 0 1 1.472 2.024q.522 1.13.522 2.378 0 1.272-.546 2.449a6.1 6.1 0 0 1-1.543 2.048 5.45 5.45 0 0 1-2.28 1.177 5.4 5.4 0 0 1-1.115 2.402 5.8 5.8 0 0 1-2.066 1.695 5.85 5.85 0 0 1-2.635.612' +
    'M7.93 20.913q1.188 0 2.066-.495l4.463-2.542a.52.52 0 0 0 .238-.448v-2.024L8.95 18.676a.97.97 0 0 1-1.044 0L3.419 16.11a.7.7 0 0 1-.024.165v.282q0 1.201.57 2.213.594.99 1.639 1.554 1.044.59 2.326.589' +
    'm.238-3.838q.143.07.26.07a.46.46 0 0 0 .238-.07l1.781-1.012-5.722-3.296q-.522-.306-.522-.918v-5.11a4.27 4.27 0 0 0-1.9 1.602 4.13 4.13 0 0 0-.712 2.354q0 1.155.594 2.213.593 1.06 1.543 1.601z' +
    'm5.627 5.227q1.258 0 2.279-.565a4.25 4.25 0 0 0 1.614-1.554q.594-.99.594-2.213v-5.085q0-.283-.237-.424l-1.805-1.036v6.568q0 .613-.522.919l-4.487 2.566q1.163.825 2.564.824' +
    'm.902-8.617v-3.202l-2.683-1.507-2.707 1.507v3.202l2.707 1.507z' +
    'm-6.933-7.51q0-.612.522-.918l4.488-2.567a4.34 4.34 0 0 0-2.564-.824q-1.26 0-2.28.565a4.25 4.25 0 0 0-1.614 1.554q-.57.99-.57 2.213v5.062q0 .283.237.447l1.781 1.036z' +
    'm12.061 11.253a4.13 4.13 0 0 0 1.876-1.6 4.2 4.2 0 0 0 .712-2.355q0-1.154-.593-2.213-.594-1.06-1.544-1.6l-4.44-2.543q-.142-.095-.26-.071a.46.46 0 0 0-.238.07l-1.78.99 5.745 3.319q.26.141.38.377a.9.9 0 0 1 .142.518z' +
    'm-4.772-11.96q.522-.33 1.045 0l4.51 2.614v-.424q0-1.13-.57-2.142a4.1 4.1 0 0 0-1.59-1.648q-1.02-.613-2.374-.613-1.187 0-2.066.495L9.545 6.292a.52.52 0 0 0-.238.448v2.025z';

// ─── Assemble Glyphs & COLR v0 Layer Table ───────────────────────────────────
function buildGlyphRegistry() {
    const geminiRaw = parseSvgPathToContours(GEMINI_FULL_PATH, 10);
    const claudeRaw = parseSvgPathToContours(CLAUDE_PATH, 4);
    const codexRaw = parseSvgPathToContours(CODEX_PATH, 6);

    // Glyph list: index 0 is .notdef
    const glyphs = [
        { name: '.notdef', codepoint: null, contours: [], advanceWidth: 500 },
    ];
    // COLR v0 entries (only for `-done` badges so icon stays foreground 0xFFFF + blue unread dot)
    const colrBaseRecords = [];

    const addHelperGlyph = (name, contours) => {
        const gid = glyphs.length;
        glyphs.push({ name, codepoint: null, contours, advanceWidth: ADVANCE_WIDTH });
        return gid;
    };

    const addCharGlyph = (name, codepoint, fallbackContours, colrLayers) => {
        const gid = glyphs.length;
        glyphs.push({ name, codepoint, contours: fallbackContours, advanceWidth: ADVANCE_WIDTH });
        if (colrLayers && colrLayers.length > 0) {
            colrBaseRecords.push({ baseGid: gid, layers: colrLayers });
        }
        return gid;
    };

    const badgeDotContours = buildCircleContour(835, 685, 145, 18);
    const badgeDotGid = addHelperGlyph('unread-dot', badgeDotContours);

    // Helper to register a 10-glyph monochrome theme-adaptive provider family:
    //   idle, done (icon + unread dot), run-0..run-7 (gentle levitation + subtle pulse)
    function registerProviderFamily(prefix, startCodepoint, rawContours) {
        let cp = startCodepoint;

        // 1) Idle (monochrome currentColor, full size 880)
        const idleContours = transformSvgContoursToTtf(rawContours, 880, CENTER_X, CENTER_Y);
        addCharGlyph(`anticlaudex-${prefix}`, cp++, idleContours, null);

        // 2) Unread Done (monochrome icon 78% shifted slightly down-left + sky-blue unread dot top-right)
        const doneIconContours = transformSvgContoursToTtf(rawContours, 780, CENTER_X - 50, CENTER_Y - 45);
        const doneIconGid = addHelperGlyph(`${prefix}-done-icon`, doneIconContours);
        addCharGlyph(
            `anticlaudex-${prefix}-done`,
            cp++,
            [...doneIconContours, ...badgeDotContours],
            [
                { gid: doneIconGid, paletteIndex: FG_COLOR_INDEX },
                { gid: badgeDotGid, paletteIndex: 0 },
            ],
        );

        // 3) Running frames 0..7: gentle sinusoidal levitation + subtle pulse (no ring/circle)
        for (let f = 0; f < 8; f++) {
            const phase = (2 * Math.PI * f) / 8;
            const dy = Math.round(Math.sin(phase) * 78);
            const size = Math.round(845 + Math.sin(phase) * 70);
            const frameContours = transformSvgContoursToTtf(rawContours, size, CENTER_X, CENTER_Y + dy);
            addCharGlyph(`anticlaudex-${prefix}-run-${f}`, cp++, frameContours, null);
        }
    }

    registerProviderFamily('gemini', 0xe001, geminiRaw);
    registerProviderFamily('claude', 0xe00b, claudeRaw);
    registerProviderFamily('codex', 0xe015, codexRaw);

    // Sort COLR base records strictly ascending by baseGid (required by OpenType spec)
    colrBaseRecords.sort((a, b) => a.baseGid - b.baseGid);
    return { glyphs, colrBaseRecords };
}

// ─── TrueType Table Builders ─────────────────────────────────────────────────
function pad4(buf) {
    const rem = buf.length % 4;
    if (rem === 0) return buf;
    return Buffer.concat([buf, Buffer.alloc(4 - rem)]);
}

function calcTableChecksum(buf) {
    const padded = pad4(buf);
    let sum = 0;
    for (let i = 0; i < padded.length; i += 4) {
        sum = (sum + padded.readUInt32BE(i)) >>> 0;
    }
    return sum;
}

function encodeSimpleGlyph(contours) {
    if (!contours || contours.length === 0) {
        return { buf: Buffer.alloc(0), xMin: 0, yMin: 0, xMax: 0, yMax: 0, numPoints: 0, numContours: 0 };
    }
    const endPts = [];
    const allPts = [];
    let xMin = Infinity;
    let yMin = Infinity;
    let xMax = -Infinity;
    let yMax = -Infinity;
    for (const c of contours) {
        for (const [x, y] of c) {
            allPts.push([x, y]);
            if (x < xMin) xMin = x;
            if (y < yMin) yMin = y;
            if (x > xMax) xMax = x;
            if (y > yMax) yMax = y;
        }
        endPts.push(allPts.length - 1);
    }

    const flags = [];
    const xBytes = [];
    const yBytes = [];
    let prevX = 0;
    let prevY = 0;

    for (const [x, y] of allPts) {
        const dx = x - prevX;
        const dy = y - prevY;
        prevX = x;
        prevY = y;

        let flag = 0x01; // ON_CURVE_POINT
        if (dx === 0) {
            flag |= 0x10; // X_IS_SAME_OR_POSITIVE_X_SHORT_VECTOR
        } else if (dx >= -255 && dx <= 255) {
            flag |= 0x02; // X_SHORT_VECTOR
            if (dx > 0) flag |= 0x10;
            xBytes.push(Math.abs(dx));
        } else {
            xBytes.push((dx >> 8) & 0xff, dx & 0xff);
        }

        if (dy === 0) {
            flag |= 0x20; // Y_IS_SAME_OR_POSITIVE_Y_SHORT_VECTOR
        } else if (dy >= -255 && dy <= 255) {
            flag |= 0x04; // Y_SHORT_VECTOR
            if (dy > 0) flag |= 0x20;
            yBytes.push(Math.abs(dy));
        } else {
            yBytes.push((dy >> 8) & 0xff, dy & 0xff);
        }
        flags.push(flag);
    }

    const headerLen = 10 + endPts.length * 2 + 2;
    const totalLen = headerLen + flags.length + xBytes.length + yBytes.length;
    const raw = Buffer.alloc(totalLen);
    let o = 0;
    raw.writeInt16BE(contours.length, o); o += 2;
    raw.writeInt16BE(xMin, o); o += 2;
    raw.writeInt16BE(yMin, o); o += 2;
    raw.writeInt16BE(xMax, o); o += 2;
    raw.writeInt16BE(yMax, o); o += 2;
    for (const ep of endPts) {
        raw.writeUInt16BE(ep, o);
        o += 2;
    }
    raw.writeUInt16BE(0, o); o += 2; // instructionLength = 0
    for (const f of flags) raw[o++] = f;
    for (const b of xBytes) raw[o++] = b;
    for (const b of yBytes) raw[o++] = b;

    return {
        buf: pad4(raw),
        xMin,
        yMin,
        xMax,
        yMax,
        numPoints: allPts.length,
        numContours: contours.length,
    };
}

function buildCmapTable(glyphs) {
    const entries = [];
    for (let gid = 0; gid < glyphs.length; gid++) {
        if (glyphs[gid].codepoint !== null) {
            entries.push({ cp: glyphs[gid].codepoint, gid });
        }
    }
    entries.sort((a, b) => a.cp - b.cp);

    // Group contiguous codepoints whose GIDs are contiguous (or single segments)
    const segs = [];
    for (const e of entries) {
        const last = segs[segs.length - 1];
        if (last && e.cp === last.end + 1 && e.gid === last.startGid + (e.cp - last.start)) {
            last.end = e.cp;
        } else {
            segs.push({ start: e.cp, end: e.cp, startGid: e.gid });
        }
    }
    // Sentinel segment required by Format 4
    segs.push({ start: 0xffff, end: 0xffff, startGid: 0, sentinel: true });

    const segCount = segs.length;
    const segCountX2 = segCount * 2;
    const searchRange = 2 * Math.pow(2, Math.floor(Math.log2(segCount)));
    const entrySelector = Math.floor(Math.log2(segCount));
    const rangeShift = segCountX2 - searchRange;

    const fmt4Len = 14 + 2 + segCount * 8;
    const fmt4 = Buffer.alloc(fmt4Len);
    let o = 0;
    fmt4.writeUInt16BE(4, o); o += 2;
    fmt4.writeUInt16BE(fmt4Len, o); o += 2;
    fmt4.writeUInt16BE(0, o); o += 2; // language
    fmt4.writeUInt16BE(segCountX2, o); o += 2;
    fmt4.writeUInt16BE(searchRange, o); o += 2;
    fmt4.writeUInt16BE(entrySelector, o); o += 2;
    fmt4.writeUInt16BE(rangeShift, o); o += 2;

    for (const s of segs) { fmt4.writeUInt16BE(s.end, o); o += 2; }
    fmt4.writeUInt16BE(0, o); o += 2; // reservedPad
    for (const s of segs) { fmt4.writeUInt16BE(s.start, o); o += 2; }
    for (const s of segs) {
        const delta = s.sentinel ? 1 : (s.startGid - s.start) & 0xffff;
        fmt4.writeInt16BE(delta > 32767 ? delta - 65536 : delta, o);
        o += 2;
    }
    for (let k = 0; k < segCount; k++) { fmt4.writeUInt16BE(0, o); o += 2; } // idRangeOffset = 0

    // Header with 2 encoding records (Platform 0 Unicode BMP + Platform 3 Windows Unicode BMP)
    const headerLen = 4 + 2 * 8;
    const header = Buffer.alloc(headerLen);
    header.writeUInt16BE(0, 0);
    header.writeUInt16BE(2, 2);
    // Record 0: Platform 0, Encoding 3
    header.writeUInt16BE(0, 4);
    header.writeUInt16BE(3, 6);
    header.writeUInt32BE(headerLen, 8);
    // Record 1: Platform 3, Encoding 1
    header.writeUInt16BE(3, 12);
    header.writeUInt16BE(1, 14);
    header.writeUInt32BE(headerLen, 16);

    return Buffer.concat([header, fmt4]);
}

function buildNameTable() {
    const records = [
        [1, 'AnticlaudexIcons'],       // Font Family
        [2, 'Regular'],                // Subfamily
        [3, 'AnticlaudexIcons 2.0.0'], // Unique ID
        [4, 'AnticlaudexIcons'],       // Full Name
        [5, 'Version 2.0.0'],          // Version
        [6, 'AnticlaudexIcons'],       // PostScript Name
    ];
    const encoded = records.map(([nameId, str]) => {
        const b = Buffer.alloc(str.length * 2);
        for (let i = 0; i < str.length; i++) b.writeUInt16BE(str.charCodeAt(i), i * 2);
        return { nameId, buf: b };
    });

    const headerLen = 6 + encoded.length * 12;
    const header = Buffer.alloc(headerLen);
    header.writeUInt16BE(0, 0); // format
    header.writeUInt16BE(encoded.length, 2);
    header.writeUInt16BE(headerLen, 4);

    let strOffset = 0;
    let recOff = 6;
    for (const r of encoded) {
        header.writeUInt16BE(3, recOff);     // platformID: Windows
        header.writeUInt16BE(1, recOff + 2); // encodingID: Unicode BMP
        header.writeUInt16BE(0x0409, recOff + 4); // en-US
        header.writeUInt16BE(r.nameId, recOff + 6);
        header.writeUInt16BE(r.buf.length, recOff + 8);
        header.writeUInt16BE(strOffset, recOff + 10);
        strOffset += r.buf.length;
        recOff += 12;
    }
    return Buffer.concat([header, ...encoded.map(r => r.buf)]);
}

function buildColrTable(colrBaseRecords) {
    const numBase = colrBaseRecords.length;
    const layers = [];
    const baseEntries = [];
    for (const rec of colrBaseRecords) {
        baseEntries.push({
            gid: rec.baseGid,
            firstLayerIndex: layers.length,
            numLayers: rec.layers.length,
        });
        for (const l of rec.layers) {
            layers.push(l);
        }
    }
    const baseRecordsOffset = 14;
    const layerRecordsOffset = baseRecordsOffset + numBase * 6;
    const totalLen = layerRecordsOffset + layers.length * 4;
    const buf = Buffer.alloc(totalLen);
    buf.writeUInt16BE(0, 0); // version 0
    buf.writeUInt16BE(numBase, 2);
    buf.writeUInt32BE(baseRecordsOffset, 4);
    buf.writeUInt32BE(layerRecordsOffset, 8);
    buf.writeUInt16BE(layers.length, 12);

    let o = baseRecordsOffset;
    for (const b of baseEntries) {
        buf.writeUInt16BE(b.gid, o);
        buf.writeUInt16BE(b.firstLayerIndex, o + 2);
        buf.writeUInt16BE(b.numLayers, o + 4);
        o += 6;
    }
    for (const l of layers) {
        buf.writeUInt16BE(l.gid, o);
        buf.writeUInt16BE(l.paletteIndex, o + 2);
        o += 4;
    }
    return buf;
}

function buildCpalTable(paletteRgba) {
    const n = paletteRgba.length;
    const colorRecordsOffset = 14; // 12-byte header + 1 palette start index (uint16)
    const buf = Buffer.alloc(colorRecordsOffset + n * 4);
    buf.writeUInt16BE(0, 0);  // version 0
    buf.writeUInt16BE(n, 2);  // numPaletteEntries
    buf.writeUInt16BE(1, 4);  // numPalettes
    buf.writeUInt16BE(n, 6);  // numColorRecords
    buf.writeUInt32BE(colorRecordsOffset, 8);
    buf.writeUInt16BE(0, 12); // colorRecordIndices[0] = 0

    let o = colorRecordsOffset;
    for (const [r, g, b, a] of paletteRgba) {
        // CPAL stores BGRA!
        buf[o++] = b;
        buf[o++] = g;
        buf[o++] = r;
        buf[o++] = a;
    }
    return buf;
}

function buildTrueTypeFont(glyphs, colrBaseRecords) {
    const encodedGlyphs = glyphs.map(g => encodeSimpleGlyph(g.contours));
    let xMinAll = Infinity;
    let yMinAll = Infinity;
    let xMaxAll = -Infinity;
    let yMaxAll = -Infinity;
    let maxPoints = 0;
    let maxContours = 0;

    const glyfChunks = [];
    const locaOffsets = [];
    let glyfOffset = 0;
    for (const eg of encodedGlyphs) {
        locaOffsets.push(glyfOffset);
        glyfChunks.push(eg.buf);
        glyfOffset += eg.buf.length;
        if (eg.numPoints > 0) {
            if (eg.xMin < xMinAll) xMinAll = eg.xMin;
            if (eg.yMin < yMinAll) yMinAll = eg.yMin;
            if (eg.xMax > xMaxAll) xMaxAll = eg.xMax;
            if (eg.yMax > yMaxAll) yMaxAll = eg.yMax;
            if (eg.numPoints > maxPoints) maxPoints = eg.numPoints;
            if (eg.numContours > maxContours) maxContours = eg.numContours;
        }
    }
    locaOffsets.push(glyfOffset);

    if (!Number.isFinite(xMinAll)) { xMinAll = 0; yMinAll = 0; xMaxAll = ADVANCE_WIDTH; yMaxAll = ASCENDER; }

    const glyf = Buffer.concat(glyfChunks);
    const loca = Buffer.alloc(locaOffsets.length * 4);
    for (let i = 0; i < locaOffsets.length; i++) {
        loca.writeUInt32BE(locaOffsets[i], i * 4);
    }

    // head (54 bytes)
    const head = Buffer.alloc(54);
    head.writeUInt32BE(0x00010000, 0); // majorVersion=1, minorVersion=0
    head.writeUInt32BE(0x00020000, 4); // fontRevision 2.0
    head.writeUInt32BE(0, 8);          // checkSumAdjustment (filled later)
    head.writeUInt32BE(0x5f0f3cf5, 12);// magicNumber
    head.writeUInt16BE(0x000b, 16);    // flags
    head.writeUInt16BE(UNITS_PER_EM, 18);
    // created/modified (0)
    head.writeInt16BE(xMinAll, 36);
    head.writeInt16BE(yMinAll, 38);
    head.writeInt16BE(xMaxAll, 40);
    head.writeInt16BE(yMaxAll, 42);
    head.writeUInt16BE(0, 44);  // macStyle
    head.writeUInt16BE(8, 46);  // lowestRecPPEM
    head.writeInt16BE(2, 48);   // fontDirectionHint
    head.writeInt16BE(1, 50);   // indexToLocFormat = 1 (32-bit offsets)
    head.writeInt16BE(0, 52);   // glyphDataFormat

    // hhea (36 bytes)
    const hhea = Buffer.alloc(36);
    hhea.writeUInt32BE(0x00010000, 0);
    hhea.writeInt16BE(ASCENDER, 4);
    hhea.writeInt16BE(DESCENDER, 6);
    hhea.writeInt16BE(0, 8);             // lineGap
    hhea.writeUInt16BE(ADVANCE_WIDTH, 10);
    hhea.writeInt16BE(xMinAll, 12);      // minLeftSideBearing
    hhea.writeInt16BE(0, 14);            // minRightSideBearing
    hhea.writeInt16BE(xMaxAll, 16);      // xMaxExtent
    hhea.writeInt16BE(1, 18);            // caretSlopeRise
    hhea.writeInt16BE(0, 20);            // caretSlopeRun
    hhea.writeUInt16BE(glyphs.length, 34); // numberOfHMetrics

    // hmtx
    const hmtx = Buffer.alloc(glyphs.length * 4);
    for (let i = 0; i < glyphs.length; i++) {
        hmtx.writeUInt16BE(glyphs[i].advanceWidth, i * 4);
        hmtx.writeInt16BE(encodedGlyphs[i].numPoints > 0 ? encodedGlyphs[i].xMin : 0, i * 4 + 2);
    }

    // maxp (32 bytes, version 1.0)
    const maxp = Buffer.alloc(32);
    maxp.writeUInt32BE(0x00010000, 0);
    maxp.writeUInt16BE(glyphs.length, 4);
    maxp.writeUInt16BE(maxPoints, 6);
    maxp.writeUInt16BE(maxContours, 8);

    // OS/2 (96 bytes, version 4)
    const os2 = Buffer.alloc(96);
    os2.writeUInt16BE(4, 0);               // version
    os2.writeInt16BE(ADVANCE_WIDTH, 2);    // xAvgCharWidth
    os2.writeUInt16BE(400, 4);             // usWeightClass Regular
    os2.writeUInt16BE(5, 6);               // usWidthClass Medium
    os2.writeUInt16BE(0, 8);               // fsType
    os2.writeInt16BE(650, 10);             // ySubscriptXSize
    os2.writeInt16BE(600, 12);             // ySubscriptYSize
    os2.writeInt16BE(0, 14);
    os2.writeInt16BE(75, 16);
    os2.writeInt16BE(650, 18);
    os2.writeInt16BE(600, 20);
    os2.writeInt16BE(0, 22);
    os2.writeInt16BE(350, 24);
    os2.writeInt16BE(50, 26);              // yStrikeoutSize
    os2.writeInt16BE(300, 28);             // yStrikeoutPosition
    os2.writeAsciiString?.('ACDX', 58);
    Buffer.from('ACDX', 'ascii').copy(os2, 58);
    os2.writeUInt16BE(0x00c0, 62);         // fsSelection: REGULAR | USE_TYPO_METRICS
    os2.writeUInt16BE(0xe001, 64);         // usFirstCharIndex
    os2.writeUInt16BE(0xe01e, 66);         // usLastCharIndex
    os2.writeInt16BE(ASCENDER, 68);        // sTypoAscender
    os2.writeInt16BE(DESCENDER, 70);       // sTypoDescender
    os2.writeInt16BE(0, 72);               // sTypoLineGap
    os2.writeUInt16BE(ASCENDER, 74);       // usWinAscent
    os2.writeUInt16BE(-DESCENDER, 76);     // usWinDescent
    os2.writeUInt32BE(1, 78);              // ulCodePageRange1
    os2.writeInt16BE(500, 86);             // sxHeight
    os2.writeInt16BE(700, 88);             // sCapHeight
    os2.writeUInt16BE(0, 90);              // usDefaultChar
    os2.writeUInt16BE(0x0020, 92);         // usBreakChar
    os2.writeUInt16BE(1, 94);              // usMaxContext

    // post (32 bytes, version 3.0)
    const post = Buffer.alloc(32);
    post.writeUInt32BE(0x00030000, 0);
    post.writeInt16BE(-100, 8);            // underlinePosition
    post.writeInt16BE(50, 10);             // underlineThickness

    const cmap = buildCmapTable(glyphs);
    const name = buildNameTable();
    const colr = buildColrTable(colrBaseRecords);
    const cpal = buildCpalTable(PALETTE_RGBA);

    const tables = [
        ['COLR', colr],
        ['CPAL', cpal],
        ['OS/2', os2],
        ['cmap', cmap],
        ['glyf', glyf],
        ['head', head],
        ['hhea', hhea],
        ['hmtx', hmtx],
        ['loca', loca],
        ['maxp', maxp],
        ['name', name],
        ['post', post],
    ].sort((a, b) => (a[0] < b[0] ? -1 : 1));

    const numTables = tables.length;
    const maxPow2 = Math.pow(2, Math.floor(Math.log2(numTables)));
    const searchRange = maxPow2 * 16;
    const entrySelector = Math.floor(Math.log2(numTables));
    const rangeShift = numTables * 16 - searchRange;

    const sfntHeader = Buffer.alloc(12 + numTables * 16);
    sfntHeader.writeUInt32BE(0x00010000, 0);
    sfntHeader.writeUInt16BE(numTables, 4);
    sfntHeader.writeUInt16BE(searchRange, 6);
    sfntHeader.writeUInt16BE(entrySelector, 8);
    sfntHeader.writeUInt16BE(rangeShift, 10);

    let offset = sfntHeader.length;
    const paddedChunks = [];
    const tableMeta = [];
    let headChunkOffset = 0;

    for (let i = 0; i < numTables; i++) {
        const [tag, rawBuf] = tables[i];
        const padded = pad4(rawBuf);
        const checksum = calcTableChecksum(rawBuf);
        const recOff = 12 + i * 16;
        Buffer.from(tag, 'ascii').copy(sfntHeader, recOff);
        sfntHeader.writeUInt32BE(checksum, recOff + 4);
        sfntHeader.writeUInt32BE(offset, recOff + 8);
        sfntHeader.writeUInt32BE(rawBuf.length, recOff + 12);
        if (tag === 'head') headChunkOffset = offset;
        tableMeta.push({ tag, rawBuf, checksum });
        paddedChunks.push(padded);
        offset += padded.length;
    }

    const ttf = Buffer.concat([sfntHeader, ...paddedChunks]);
    const wholeChecksum = calcTableChecksum(ttf);
    const adjustment = (0xb1b0afba - wholeChecksum) >>> 0;
    ttf.writeUInt32BE(adjustment, headChunkOffset + 8);

    // Update head table rawBuf & checksum in tableMeta for WOFF wrapping
    const headEntry = tableMeta.find(t => t.tag === 'head');
    headEntry.rawBuf = Buffer.from(ttf.subarray(headChunkOffset, headChunkOffset + 54));
    headEntry.checksum = calcTableChecksum(headEntry.rawBuf);

    return { ttf, tableMeta };
}

function wrapWoff1(ttfLen, tableMeta) {
    const numTables = tableMeta.length;
    const woffHeaderLen = 44;
    const dirLen = numTables * 20;
    let offset = woffHeaderLen + dirLen;

    const dirBuf = Buffer.alloc(dirLen);
    const dataChunks = [];

    for (let i = 0; i < numTables; i++) {
        const { tag, rawBuf, checksum } = tableMeta[i];
        const compressed = zlib.deflateSync(rawBuf, { level: 9 });
        const payload = compressed.length < rawBuf.length ? compressed : rawBuf;
        const padded = pad4(payload);
        const o = i * 20;
        Buffer.from(tag, 'ascii').copy(dirBuf, o);
        dirBuf.writeUInt32BE(offset, o + 4);
        dirBuf.writeUInt32BE(payload.length, o + 8);
        dirBuf.writeUInt32BE(rawBuf.length, o + 12);
        dirBuf.writeUInt32BE(checksum, o + 16);
        dataChunks.push(padded);
        offset += padded.length;
    }

    const totalWoffLen = offset;
    const header = Buffer.alloc(woffHeaderLen);
    header.writeUInt32BE(0x774f4646, 0);  // 'wOFF'
    header.writeUInt32BE(0x00010000, 4);  // TrueType flavor
    header.writeUInt32BE(totalWoffLen, 8);
    header.writeUInt16BE(numTables, 12);
    header.writeUInt16BE(0, 14);          // reserved
    header.writeUInt32BE(ttfLen, 16);     // totalSfntSize
    header.writeUInt16BE(2, 20);          // majorVersion
    header.writeUInt16BE(0, 22);          // minorVersion
    // metaOffset..privLength = 0

    return Buffer.concat([header, dirBuf, ...dataChunks]);
}

function main() {
    const { glyphs, colrBaseRecords } = buildGlyphRegistry();
    const { ttf, tableMeta } = buildTrueTypeFont(glyphs, colrBaseRecords);
    const woff = wrapWoff1(ttf.length, tableMeta);
    fs.mkdirSync(path.dirname(OUTPUT_WOFF), { recursive: true });
    fs.writeFileSync(OUTPUT_WOFF, woff);
    console.log(
        `Built ${path.relative(REPO_ROOT, OUTPUT_WOFF)}: ${woff.length} bytes (TTF ${ttf.length} bytes, ${glyphs.length} glyphs, ${colrBaseRecords.length} COLR base records)`,
    );
}

main();
