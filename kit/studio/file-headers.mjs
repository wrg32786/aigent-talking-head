// What a file Studio serves is sent as (kit/studio/server.mjs: serveFile and the /files/ route): its content type, by its extension, and for
// a file under /files/ the headers that keep it safe. A page or SVG an agent wrote under jobs/ opens sandboxed: no scripts, and not as Studio's
// origin (/api, /mcp). Video and audio are not sandboxed: Chrome's own player for a file opened by its link loads nothing under sandbox (an
// empty 0:00 player, row 975f27bf item 10), and nosniff keeps them media, never a page. The type and the headers come from the one lookup.
// In:  a file's path or name.
// Out: typeOf(file) its content type (application/octet-stream when unknown); fileHeaders(file) { header: value } for /files/
import { extname } from 'path';

export const MIME = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.json': 'application/json', '.webp': 'image/webp', '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.png': 'image/png', '.gif': 'image/gif', '.svg': 'image/svg+xml',
  '.mp4': 'video/mp4', '.mov': 'video/quicktime', '.webm': 'video/webm', '.mp3': 'audio/mpeg', '.wav': 'audio/wav', '.m4a': 'audio/mp4', '.ttf': 'font/ttf', '.md': 'text/markdown; charset=utf-8' };
export const typeOf = file => MIME[extname(String(file)).toLowerCase()] || 'application/octet-stream';
export const fileHeaders = file => /^(video|audio)\//.test(typeOf(file)) ? { 'x-content-type-options': 'nosniff' } : { 'content-security-policy': 'sandbox' };
