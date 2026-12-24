const paths={
 message:'M3 5h18v14H3zM3 6l9 7 9-7',
 send:'M2 10 22 2l-8 20-3-9-9-3ZM11 13 22 2',
 control:'M3 6h5m4 0h9M3 18h9m4 0h5M3 12h11m4 0h3M8 6a2 2 0 1 0 4 0 2 2 0 0 0-4 0M14 12a2 2 0 1 0 4 0 2 2 0 0 0-4 0M12 18a2 2 0 1 0 4 0 2 2 0 0 0-4 0',
 identity:'M3 4h18v16H3zM14 9h4m-4 4h4M6 16c0-4 6-4 6 0M7 9a2 2 0 1 0 4 0 2 2 0 1 0-4 0',
 award:'M6 9a6 6 0 1 0 12 0 6 6 0 1 0-12 0M8 14l-2 8 6-3 6 3-2-8M10 9l1 1 3-3',
 quality:'M12 2 4 5v6c0 5 3.5 8.8 8 11 4.5-2.2 8-6 8-11V5ZM8 11l3 3 5-6',
 essential:'M2 12h5l3-8 4 16 3-8h5M5 7a9 9 0 0 1 14 0M5 17a9 9 0 0 0 14 0',
 strategy:'M21 12a9 9 0 1 1-9-9M17 12a5 5 0 1 1-5-5M12 12l6-6M18 6V3l3-2v4l-3 1',
 practice:'M9 5H5v16h14V5h-4M9 3h6v4H9zM8 12l1 1 2-2M14 12h2M8 17l1 1 2-2M14 17h2',
 portfolio:'M3 3h7v7H3zM14 3h7v7h-7zM3 14h7v7H3zM14 14h7v7h-7z',
 groups:'M3 7h18v14H3zM7 7V3h10v4M7 12h10M7 16h7',
 performance:'m3 17 6-6 4 3 8-10M15 4h6v6M3 21h18',
 records:'M5 3h14v18H5zM9 7h6M9 11h6M9 15h6',
 indicators:'M4 21V11h4v10M10 21V3h4v18M16 21V7h4v14',
 results:'M3 3v18h18M7 15l4-5 4 3 6-8',
 surveys:'M3 3h18v14H9l-6 4V3ZM7 7h10M7 11h6',
 professional:'M4 3h16v18H4zM8 7h8M8 11h8M8 15h5',
 epidemiological:'M12 3v18M3 12h18M6 6l12 12M18 6 6 18',
 climate:'M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2M9 3a4 4 0 1 0 0 8a4 4 0 0 0 0-8M16 3a4 4 0 0 1 0 8M22 21v-2a4 4 0 0 0-3-3.87',
 wellbeing:'M20.84 4.61a5.5 5.5 0 0 0-7.78 0L12 5.67l-1.06-1.06a5.5 5.5 0 0 0-7.78 7.78L12 21.23l8.84-8.84a5.5 5.5 0 0 0 0-7.78M3 12h4l2-4 4 8 2-4h6',
 festive:'m7 4-4 6h2l-3 5h3l-3 4h10l-3-4h3l-3-5h2L7 4ZM7 19v3M17 2v3M17 11v3M11 8h3M20 8h3M13 4l2 2M19 10l2 2M13 12l2-2M19 6l2-2',
 calendar:'M4 5h16v16H4zM8 3v4M16 3v4M4 10h16M8 14h2M14 14h2M8 18h2'
};
export const governanceIcon=kind=>'<svg class="management-hub-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="'+paths[kind]+'"></path></svg>';

export function addGovernanceIcons(menu,icons){
 if(!menu)return;
 for(const [selector,kind] of Object.entries(icons)){
  const button=menu.querySelector(selector);
  if(button)button.insertAdjacentHTML('afterbegin',governanceIcon(kind));
 }
}
