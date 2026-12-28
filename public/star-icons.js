const itemIcons={
  bag:'M9 5V3h6v2M5 11a7 6 0 0 1 14 0v10H5zM8 21v-7h8v7m-8-4h8M11 9h2',
  more:'M4 11a1 1 0 1 0 0 2 1 1 0 1 0 0-2m8 0a1 1 0 1 0 0 2 1 1 0 1 0 0-2m8 0a1 1 0 1 0 0 2 1 1 0 1 0 0-2',
  coin:'M12 2a10 10 0 1 0 .01 0M12 7l4 5-4 5-4-5z',
  bolt:'M13 2L3 14h8L9 22l12-13h-9z',
  flag:'M5 22V4q3-3 7-1t8 0v11q-4 2-8 0t-7 1',
  cluster:'M3 3h7v7H3zM14 3h7v7h-7zM3 14h7v7H3zM14 17h7m-3.5-3.5v7',
  matrix:'M3 3h7v7H3zM14 3h7v7h-7zM3 14h7v7H3zM14 14h7v7h-7z',
  chase:'M12 4a8 8 0 1 0 8 8M12 12l8-8m-4 0h4v4M8 10a4 4 0 1 0 6 6',
  spore:'M12 7a5 5 0 1 0 .01 0M12 2v2m0 16v2M2 12h2m16 0h2M5 5l1 1m12 12 1 1M5 19l1-1M18 6l1-1',
  purge:'M12 2l2.5 7.5L22 12l-7.5 2.5L12 22l-2.5-7.5L2 12l7.5-2.5zM4 3v3M2.5 4.5h3M20 18v3m-1.5-1.5h3',
  defuse:'M3 6l9-4 9 4v6q0 5-9 10-9-5-9-10zM8 12l3 3 5-6',
  car:'M3 14l2-8h14l2 8v5h-3v-2H6v2H3zM4 12h16M7 14.5h1m8 0h1M10 3h4',
  lens:'M2 12q10-15 20 0-10 15-20 0M12 9a3 3 0 1 0 .01 0',
  robot:'M4 7h16v12H4zM12 7V3m-1 0h2M2 11v4m20-4v4M8 11v2m8-2v2m-6 3h4',
  radar:'M12 3a9 9 0 1 0 9 9M12 7a5 5 0 1 0 5 5m-5 0 8-8'
};
export function glyph(id){
  return '<svg class="ico" viewBox="0 0 24 24" fill="none" aria-hidden="true" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="'+itemIcons[id]+'"/></svg>';
}
