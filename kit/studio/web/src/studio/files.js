// The files a person adds on the new Studio page (Add a file under the message box, or dropped anywhere on the page), as plain
// rules so test/studio-add-files.test.mjs reads them: what Studio takes, what a video can be, where it goes and what the chat
// says about it. The routes and the messages to the agent are the chat page's (static/chat.html offer and upload).
// In: File objects (name, size). Out: ACCEPT, sortFiles, leftOut, asksOf, KINDS, cutTouched, losesEdit, losesSaid, uploadTo, addingSaid, addedSaid, hasFiles.

const VIDEO = ['mp4', 'mov', 'm4v', 'webm', 'mkv'], AUDIO = ['mp3', 'wav', 'm4a', 'aac', 'flac']; // server.mjs VIDEO and AUDIO
const ext = f => String(f.name).split('.').pop().toLowerCase();
export const ACCEPT = [...VIDEO, ...AUDIO].map(x => '.' + x).join(',');

// music goes on the video at once; a video needs a word on what it is; the rest Studio cannot use
export function sortFiles(list) {
  const out = { video: [], music: [], other: [] };
  for (const f of list || []) out[VIDEO.includes(ext(f)) ? 'video' : AUDIO.includes(ext(f)) ? 'music' : 'other'].push(f);
  return out;
}
export const leftOut = files => `Studio takes video (${VIDEO.join(', ')}) and music (${AUDIO.join(', ')}). Left out: ${files.map(f => f.name).join(', ')}`;

// the question over the message box, about the first of the videos that wait: { title, more } (more: how many come after it)
export const asksOf = files => ({ title: `What is ${files[0].name}?`, more: files.length > 1 ? `${files.length - 1} more after this one` : '' });

// what a video can be (kind: POST /api/upload), and what the chat tells the agent about it
export const KINDS = [
  { kind: 'footage', label: 'My take', tells: n => `I added my take: ${n}` },
  { kind: 'reference', label: 'A video to copy', tells: n => `I added a reference video to copy: ${n}` },
  { kind: 'plate', label: 'The background, without me', tells: n => `I added a clip of the empty room with nobody in it: ${n}. Use it as the clean background for Dust away and the other effects that need the room without me.` },
];
const MUSIC = { kind: 'music', tells: n => `I added music: ${n}` };

// A new take, added or recorded, starts the edit over (core.mjs addFootage), so the page says so first: is there an edit to lose?
// The clips Studio finds by itself in a new take are no edit (server.mjs oursUntouched, the same rule).
const some = o => Object.keys(o || {}).length > 0;
export const cutTouched = c => !!c && !!(c.picked || (c.scoredBy && c.scoredBy !== 'rules') || (c.candidates || []).some(y => y.by === 'you' || y.trimmed));
export const losesEdit = v => { const s = v && v.state, b = s && s.job && (s.broll || {})[s.job]; return !!(s && s.job && (cutTouched(s.cut) || some(s.pieces) || some(s.lines) || (s.cleanup && s.cleanup.on) || s.drafted || (v.draftPreview && !s.draftStale) || some(b && b.slots))); };
export const losesSaid = what => `${what} starts this edit over: the cuts, the B-roll and the draft are cleared. To keep them, press New video first.`;

export const uploadTo = (kind, name) => `/api/upload?kind=${kind}&name=${encodeURIComponent(name)}`;
export const addingSaid = f => `Adding ${f.name}, ${(f.size / 1e6).toFixed(1)} MB`;
export const addedSaid = (kind, name) => [...KINDS, MUSIC].find(k => k.kind === kind).tells(name);

// files from outside the page: an effect dragged to a card, a picture of the page or a piece of text is none
export const hasFiles = e => !!e.dataTransfer && [...e.dataTransfer.types].includes('Files');
