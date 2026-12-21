// The commands of the new Studio page: Astryx's CommandPalette (Cmd or Ctrl and K, or the top bar's commands key), every
// command with the key that does it too. Opened from the keyboard, it appears with no animation (point.css .palette).
// Choosing one closes the palette and runs it; Enter on a typed search with no row chosen runs the first match, by its id
// (keys.js paletteEnter). The palette never sends to the chat and never signs a card.
// In: open, onOpenChange(open), the commands ([{ id, label, hint }]), run(id)
import { useMemo } from 'react';
import { CommandPalette } from '@astryxdesign/core/CommandPalette';
import { createStaticSource } from '@astryxdesign/core/Typeahead';
import { paletteEnter } from './keys.js';

export function Palette({ open, onOpenChange, commands, run }) {
  const source = useMemo(() => createStaticSource(commands.map(c => ({ id: c.id, label: c.label, auxiliaryData: { hint: c.hint || '' } }))), [commands]);
  // after the palette has given the focus back
  const choose = id => { if (!id) return; onOpenChange(false); requestAnimationFrame(() => run(id)); };
  return <CommandPalette className="palette" isOpen={open} onOpenChange={onOpenChange} label="Commands" searchSource={source} value="" maxHeight="min(480px, calc(100dvh - 32px))"
    onValueChange={choose} emptySearchText="No command by that name"
    onKeyDown={e => { if (e.key !== 'Enter') return; const box = e.currentTarget, input = box.querySelector('input'), first = box.querySelector('[role=option] [data-cmd]');
      const id = paletteEnter({ typed: input && input.value, active: input && input.getAttribute('aria-activedescendant'), first: first && first.dataset.cmd });
      if (id) { e.preventDefault(); choose(id); } }}
    renderItem={item => <span className="cmd" data-cmd={item.id}><span>{item.label}</span>{item.auxiliaryData && item.auxiliaryData.hint ? <kbd className="k">{item.auxiliaryData.hint}</kbd> : null}</span>} />;
}
