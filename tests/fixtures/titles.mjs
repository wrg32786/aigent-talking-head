// Titles of a reel in our own style and of one that copies a reference, and what each of them does on screen:
// [entrance, effect, exit, flicker, layer]. tests/look-boundary.test.mjs reads them off the page, the previews and the render.
const job = (name, caps, titles, cut = {}) => ({ name, cut: { segs: [{ file: 'take.mp4', in: 0, out: 30 }], ...cut }, caps: { ...caps, flips: titles.map(([f], i) => ({ start: 1 + i * 2, end: 2.5 + i * 2, mode: 7, ...f })) }, does: titles.map(t => t[1]) });
export const JOBS = [
  job('our own style, with nothing said about most titles', {}, [
    [{ text: 'one' }, ['stagger-rise', null, null, true, 'front']],
    [{ text: 'two words', layer: 'behind' }, ['blur-rise', null, null, false, 'behind']],
    [{ text: 'on the face', place: 'face' }, ['slide-left', null, null, false, 'behind']],
    [{ text: 'a card', phrase: true, build: 'card', layer: 'behind' }, ['elastic', null, null, false, 'front']],
    [{ text: 'named', entrance: 'slam', flicker: true }, ['slam', null, null, false, 'front']],
    [{ text: 'no lockup here', lockup: false }, ['flip', null, null, false, 'front']],
    [{ text: 'an unknown effect', effect: 'nope', exit: 'nope' }, ['pop-zoom', null, null, false, 'front']],
    [{ text: 'a swap', swap: ['a', 'b'] }, ['slot-roll', 'slot-roll', null, false, 'front']],
    [{ text: 'last', lockup: { heroColor: 'text' } }, ['drop', null, null, true, 'front']],
  ]),
  job('more titles than entrances', {}, Array.from({ length: 11 }, (_, i) => [{ text: `title ${i + 1}` }, [['stagger-rise', 'slam', 'blur-rise', 'slide-left', 'elastic', 'flip', 'pop-zoom', 'drop', 'typewriter', 'stagger-rise', 'slam'][i], null, null, i % 10 === 0, 'front']])),
  job('a reference, its titles there when they are said', { titleEntrance: 'none', titleFlicker: false, lockup: { heroColor: '#ffcc00', partnerColor: '#ffffff' } }, [
    [{ text: 'GOOD|day', phrase: true, key: 'GOOD', layer: 'behind', place: 'above' }, ['none', null, null, false, 'behind']],
    [{ text: 'round and round', phrase: true, build: 'ring', rings: 1 }, ['none', null, null, false, 'behind']],
    [{ text: 'a pile of words', phrase: true, build: 'pile', layer: 'front' }, ['none', null, null, false, 'front']],
    [{ text: 'typed', phrase: true, effect: 'type' }, ['type', 'type', null, false, 'front']],
    [{ text: 'the end', phrase: true, exit: 'dip-black' }, ['none', null, 'dip-black', false, 'front']],
  ]),
  job('one effect, one exit and "auto" for the whole reel', { titleEffect: 'type', titleExit: 'polaroid' }, [
    [{ text: 'one' }, ['type', 'type', 'polaroid', false, 'behind']],
    [{ text: 'two', effect: false }, ['stagger-rise', null, 'polaroid', false, 'front']],
    [{ text: 'three 3', count: { from: 1, to: 3 } }, ['count-up', 'count-up', 'polaroid', false, 'front']],
    [{ text: 'four', exit: false }, ['type', 'type', null, false, 'front']],
    [{ text: 'five', entrance: 'typewriter', effect: false }, ['typewriter', null, 'polaroid', false, 'behind']],
  ], { titleLayer: 'auto' }),
  job('no cutout of the person, so nothing sits behind them', { personMask: false, titleLayer: 'behind' }, [
    [{ text: 'one' }, ['stagger-rise', null, null, true, 'front']], [{ text: 'two', place: 'face' }, ['slam', null, null, false, 'front']], [{ text: 'three', build: 'ring', phrase: true }, ['blur-rise', null, null, false, 'front']]]),
];
