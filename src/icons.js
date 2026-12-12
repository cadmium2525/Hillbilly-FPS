// A small set of game-specific, inline UI glyphs.
const paths = {
  install:'<path d="M12 2v12m-5-5 5 5 5-5M3 14v6h18v-6"/>',
  team:'<g fill="currentColor" stroke="none"><circle cx="12" cy="7" r="4"/><circle cx="3.7" cy="9.2" r="2.8"/><circle cx="20.3" cy="9.2" r="2.8"/><path d="M5 20v-1a7 6 0 0 1 14 0v1zM0 19v-1a4.3 4.3 0 0 1 5.7-4.3A8.2 8.2 0 0 0 3.4 19zm24 0v-1a4.3 4.3 0 0 0-5.7-4.3 8.2 8.2 0 0 1 2.3 5.3z"/></g>',
  endless:'<path stroke-width="2.8" d="M12 12C8 6.5 7.5 6 5.4 6 0 6 0 18 5.4 18c4.4 0 8.8-12 13.2-12 5.4 0 5.4 12 0 12-2 0-3.2-1.3-6.6-6Z"/>',
  target:'<circle cx="12" cy="12" r="8"/><path d="M12 1v5m0 12v5M1 12h5m12 0h5"/><circle cx="12" cy="12" r="1.5" fill="currentColor"/>',
  arrow:'<path stroke-width="2.8" d="m9 5 7 7-7 7"/>',
  settings:'<path d="m10 2-.6 2.5L7 5.9l-2.5-.7-2.1 3.6 1.9 1.9v2.6l-1.9 1.9 2.1 3.6 2.5-.7 2.4 1.4L10 22h4l.6-2.5 2.4-1.4 2.5.7 2.1-3.6-1.9-1.9v-2.6l1.9-1.9-2.1-3.6-2.5.7-2.4-1.4L14 2Z"/><circle cx="12" cy="12" r="3.5"/>',
  help:'<circle cx="12" cy="12" r="9.6"/><path d="M8.6 9a3.4 3.3 0 1 1 5.5 2.6c-1.2.9-2.1 1.1-2.1 2.8M12 17.6h.01"/>',
  sound:'<path d="M3 9v6h4l5 4V5L7 9z" fill="currentColor"/><path d="M16 8a6 6 0 0 1 0 8m3-11a10 10 0 0 1 0 14"/>',
  mute:'<path d="M3 9v6h4l5 4V5L7 9z" fill="currentColor"/><path d="m17 10 5 5m0-5-5 5"/>',
  expand:'<path d="M3 9V3h6m6 0h6v6m0 6v6h-6m-6 0H3v-6"/>',
  close:'<path d="M5 5l14 14M5 19 19 5"/>',
  pause:'<path stroke-width="4" d="M8 5v14m8-14v14"/>',
  reload:'<path d="M20 4v6h-6m6 0a8.6 8.6 0 1 0 .2 4"/>',
  farmer:'<path d="M1 13Q8 10 9 6h6q1 4 8 7zM6 16q6 10 12 0M8 9h8"/>',
  prone:'<circle cx="17" cy="10" r="2" fill="currentColor"/><path d="M2 16l5-3 4 2h11M10 14l5-1M1 20h22"/>',
  shield:'<path d="M12 2c3 2 6 3 9 3v6c0 5-4 9-9 11-5-2-9-6-9-11V5c3 0 6-1 9-3Z"/><path d="m8 12 3 3 5-6"/>',
  pin:'<path d="M20 10c0 6-8 12-8 12s-8-6-8-12a8 8 0 1 1 16 0Z"/><circle cx="12" cy="10" r="2.6"/>',
  sun:'<circle cx="12" cy="12" r="4.7"/><path d="M12 1v2m0 18v2M1 12h2m18 0h2M4 4l1.6 1.6m12.8 12.8L20 20M20 4l-1.6 1.6M5.6 18.4 4 20"/>',
  share:'<path d="M12 15V2m-5 5 5-5 5 5M4 12v9h16v-9"/>',
  play:'<path d="M6 4l13 8-13 8z" fill="currentColor"/>',
  clock:'<circle cx="12" cy="12" r="9"/><path d="M12 7v5l3.5 2"/>',
  drop:'<path d="M12 2C10 6 5 10 5 14a7 7 0 1 0 14 0c0-4-5-8-7-12Z" fill="currentColor"/>'
};
export const icon = name => '<svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.1" stroke-linecap="round" stroke-linejoin="round">'+paths[name]+'</svg>';
export function drawIcons(parent=document) {
  for (const node of parent.querySelectorAll('[data-icon]')) node.innerHTML=icon(node.dataset.icon);
}
