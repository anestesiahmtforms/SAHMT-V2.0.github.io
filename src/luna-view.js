// The overlay is isolated from the host forms, their button styles and submit handlers.
export const lunaView=`
<style>
:host{all:initial;position:fixed!important;inset:auto!important;margin:0!important;left:var(--lx)!important;top:var(--ly)!important;z-index:2147483000;width:54px;height:54px;background:none!important;border:0!important;overflow:visible!important;padding:0!important;color:#10334e;font:14px/1.4 system-ui,sans-serif;isolation:isolate}
*{box-sizing:border-box} [hidden]{display:none!important}
button{font:inherit;font-weight:700;cursor:pointer;touch-action:manipulation;color:#10334e;border:0}
button:focus-visible{outline:3px solid #efaf28;outline-offset:2px}
#mascot{position:relative;display:block;background:radial-gradient(ellipse at 70% 25%,#177c86,#0c3c5b 70%);border:2px solid #b7f7eb;border-radius:50%;width:54px;height:54px;box-shadow:0 3px 10px #04283b55,inset 0 1px 3px #fff5;touch-action:none;user-select:none;padding:0}
#mascot>*{pointer-events:none}
#mascot svg{width:62px;height:62px;position:absolute;left:-6px;top:-7px;overflow:visible;filter:drop-shadow(0 2px 1px #03213755)}
#bubble{
 position:absolute;left:var(--bx);top:var(--by);width:min(324px,calc(100vw - 24px));
 max-height:var(--bh);overflow:auto;overscroll-behavior:contain;scrollbar-width:thin;
 background:var(--paper);-webkit-backdrop-filter:blur(3px);backdrop-filter:blur(3px);border:2px solid var(--liquid);border-radius:26px;
 color:#071f32;
 box-shadow:0 10px 26px #062b4629,0 2px 5px #062b4614;padding:10px;
}
#tail{display:none;position:absolute;left:24px;top:var(--tail-edge);width:64px;height:28px;
 pointer-events:none;transform-origin:3px 1px;transform:scale(var(--tail-x),var(--tail-y));
 fill:var(--paper);stroke:var(--liquid);stroke-width:2;stroke-linejoin:round}
#bubble:not([hidden])+#tail{display:block}
header{background:linear-gradient(110deg,#103253,#006764);padding:10px 34px;color:white;
 min-height:40px;border-radius:17px;text-align:center;text-wrap:balance;overflow-wrap:anywhere;font-weight:800}
#close{position:absolute;top:10px;right:10px;background:transparent;color:white;width:38px;height:40px;font-size:21px;border-radius:50%}
p{margin:12px 9px;overflow-wrap:anywhere;font-size:15px;line-height:1.46;font-weight:600}
#bubble[data-maintenance] p{margin:8px 2px;font-size:14px}
#bubble[data-maintenance] strong{display:block;margin-top:8px;border-top:1px solid #80213355;padding-top:6px;color:#510b1c}
#bubble[data-maintenance] small{display:block;margin-top:10px;font-size:13px}
#invite{display:block;width:100%;background:#006962;color:white;padding:10px;border-radius:13px;min-height:44px;text-align:center;}#invite:disabled{cursor:default;background:transparent;color:#075c60;border-top:1px solid #bcd4de;border-radius:0;min-height:0;font-size:16px;padding:8px 0 0}
 #personal{margin:6px 0;padding:0 6px 6px}
 #personal button:enabled{color:#123751;box-shadow:0 2px 0 #aec8d6;border:1px solid #b3d1df;margin-bottom:5px}
 #personal button:enabled:hover{background:#c7e5f1}
 #personal button[data-urgency=late]{background:#ffe6e3;border-color:#d78b89;color:#782327}
 #personal button[data-urgency=soon]{background:#fff0c7;border-color:#dda94b;color:#664200}
 #personal button:disabled{cursor:default;color:#586877}
 #personal button{border-radius:10px;background:#dcecf4;min-height:42px;width:100%;padding:7px;margin-top:4px}#personal p{margin:4px 2px 8px}#actions{display:flex;gap:6px;flex-wrap:wrap;justify-content:center}
#actions button{min-height:42px;flex:auto;border-radius:18px;background:#e0eff6;padding:7px 10px;font-size:13px}
#bubble p[role=status]{white-space:pre-line;overflow-wrap:anywhere}#actions #more{background:#006962;color:white}
#actions #preview{flex-basis:100%;background:linear-gradient(110deg,#103253,#006764);color:white}
#examples{display:flex;gap:5px;flex-wrap:wrap;justify-content:center}
#examples small{flex-basis:100%;display:block;text-align:center;color:#0c263b;margin:3px 0 6px}
#examples button{background:#e0eff6;border-radius:15px;min-height:38px;padding:6px 8px;font-size:12px}
#examples button[aria-pressed=true]{background:#103253;color:white;box-shadow:inset 0 -3px var(--liquid)}
#examples #test-invitation{background:#006962;color:white;flex-basis:100%;min-height:44px}#examples #back{flex-basis:64%;margin-top:5px}
#personal .example{background:#e0eff6;padding:7px 9px;font-size:13px;line-height:1.4;border-radius:10px}
#actions button:disabled{opacity:.65}
#admin{display:flex;align-items:center;justify-content:space-between;margin:8px 5px 0;border-top:1px solid #cadae1;font-size:12px;font-weight:650}
.folder-switch{display:grid;place-items:center;width:44px;height:44px;background:transparent;padding:0}
.folder-switch span{width:38px;height:24px;padding:3px;border-radius:14px;background:#b22437;display:flex}
.folder-switch span:before{content:'';background:white;width:18px;height:18px;border-radius:50%}
.folder-switch[aria-checked=true] span{background:#087646;justify-content:end}
.folder-switch:disabled{opacity:.6}
#wrap{--liquid:#43eb97;--paper:rgba(248,252,255,.62)}
@media (prefers-reduced-transparency:reduce){#wrap{--paper:rgba(248,252,255,.82)}}
@media (forced-colors:active){#wrap{--paper:Canvas}#bubble{color:CanvasText}}
#bubble[data-flank=left]+#tail{left:-36px;top:26px;transform:rotate(-90deg)}
#bubble[data-flank=right]+#tail{left:84px;top:26px;transform:rotate(90deg)}
#bubble[data-flank] header{padding:8px 32px 8px 12px;font-size:13px}
#bubble[data-flank] p{margin:8px 5px;font-size:14px}
#bubble[data-flank] #close{right:8px}
#bubble[data-compact]{padding:6px}
#bubble[data-compact] header{padding:5px 103px 5px 8px;text-align:left;font-size:12px;min-height:42px;display:grid;align-items:center}
#bubble[data-compact] #close{top:8px;right:5px}
#bubble[data-compact] #more{position:absolute;right:42px;top:10px;min-height:38px;padding:4px 7px;font-size:12px;background:#ffffff26;border:1px solid #ffffff70}
#bubble[data-compact] p[role=status]{margin:6px 7px 2px;line-height:1.36}
#wrap[data-tone=blue]{--liquid:#46baff}
#wrap[data-tone=yellow]{--liquid:#ffd22e}
#wrap[data-tone=red]{--liquid:#ff545f}
#wrap #mascot{border-color:var(--liquid);transition:border-color .22s}
#wrap[data-tone=yellow] header{background:linear-gradient(110deg,#753e07,#9c5406)}
#wrap[data-tone=red] header{background:linear-gradient(110deg,#731b36,#ac2d34)}
#wrap[data-tone=blue] header{background:linear-gradient(110deg,#143253,#076599)}
#liquid,.bead{fill:var(--liquid);transition:fill .2s}

:host([data-injecting]){pointer-events:none}
:host([data-injecting]) #wrap #mascot{background:transparent;border-color:transparent;box-shadow:none}
:host([data-injecting]) svg{filter:drop-shadow(0 1px 1px #fff) drop-shadow(1px 4px 3px #04233e99)}
#liquid{transform-origin:36px 52px}

#face{transform-origin:36px 36px}
.jet{position:absolute;height:0;transform-origin:0 0;pointer-events:none;z-index:4}
.jet i,.jet b,.jet em{position:absolute;display:block;box-sizing:border-box}
.jet i{width:100%;height:11px;top:-5.5px;left:0;border:1px solid #fbffff;border-radius:50% 7px 7px 50%;transform-origin:left center;
 background:linear-gradient(180deg,#fff9,transparent 55%,#06364b50),var(--liquid);box-shadow:0 0 0 1px #04395c77,0 0 12px var(--liquid),0 0 5px var(--liquid)}
.jet span{position:absolute;right:-3px;top:-3px;width:6px;height:6px;border-radius:50%;background:var(--liquid);border:1px solid white;box-shadow:0 0 6px var(--liquid)}
.jet em{width:9px;height:9px;left:-4px;top:-4px;border-radius:50%;background:white;box-shadow:0 0 6px white}
.jet b{right:-14px;top:-14px;width:28px;height:28px;border-radius:50%;border:3px solid var(--liquid);box-shadow:0 0 0 1px #fff,inset 0 0 10px var(--liquid),0 0 8px var(--liquid)}
#actions #more{font-weight:800;letter-spacing:.04em}
@media(max-height:620px){
 #bubble{padding:8px}
 #close{top:8px;right:8px}
 p{font-size:14px;margin:8px}
 #personal{margin:4px 0;padding-bottom:0}
 #examples{gap:4px}
}
</style>
<div id="wrap">
<button id="mascot" type="button" aria-label="ANE, orientações do SAHMT" aria-expanded="false" aria-controls="bubble" title="ANE · Toque para dicas ou arraste">
<svg viewBox="0 0 72 72" aria-hidden="true">
 <g transform="rotate(35 36 36)" stroke="#092f49" stroke-width="2.2" stroke-linejoin="round">
 <path d="M32 51H40L39 59H33Z" fill="#ffad43"/><path d="M36 59V66" stroke="white" stroke-linecap="round"/>
 <rect x="25.5" y="24" width="21" height="30" rx="4" fill="#eafaff"/>
 <rect id="liquid" x="26.6" y="30" width="18.8" height="22" rx="1.4" stroke="none"/>
 <g id="plunger">
  <rect x="32.7" y="4" width="6.6" height="24" fill="#a3edff" stroke-width="1.6"/>
  <path d="M35 6V27" stroke="white" stroke-width="1.3"/>
  <rect x="25" y="1" width="22" height="5.2" rx="2.6" fill="#ffb13a" stroke-width="1.7"/>
  <rect x="27" y="27" width="18" height="3.5" rx="1.5" fill="#154e69" stroke="none"/>
 </g>
 <rect x="21.5" y="22" width="29" height="4.6" rx="2.3" fill="#c2f7ff" stroke-width="1.6"/>
 <path d="M28.5 30V49" stroke="white" stroke-opacity=".75" stroke-linecap="round"/>
 <path d="M45 31h-4m4 4h-2m2 4h-4m4 4h-2m2 4h-4" stroke="#126380" stroke-width="1.1"/>
 </g>
 <g id="face">
  <path d="M29 40h1m10 0h1" stroke="#ff938e" stroke-width="2.5" stroke-linecap="round"/>
  <g fill="#052342" stroke="#fff" stroke-width=".7"><ellipse cx="31" cy="36" rx="2.1" ry="2.9"/><ellipse cx="39" cy="36" rx="2.1" ry="2.9"/></g>
  <path d="M32 41Q35 45 38 41" stroke="#10344b" stroke-width="1.8" stroke-linecap="round" fill="none"/>
 </g>
 <path d="M19 62q-6 7 0 8q6-1 0-8" class="bead"/>
</svg></button>
<section id="bubble" hidden aria-label="Dica da ANE">
<header></header><button id="close" type="button" aria-label="Fechar dica">×</button>
<p role="status" aria-live="polite"></p>
<button type="button" id="invite" aria-controls="personal" hidden>Vamos fazer agora?</button>
<div id="personal" hidden></div>
<div id="actions"><button id="status" type="button" hidden>Minha situação</button><button id="review" type="button">Revisar campo</button><button id="more" type="button">+DICAS</button><button id="summary" type="button" hidden>Atualizar resumo</button></div>
<div id="admin" hidden>Assessor para a equipe</div>
</section>
<svg id="tail" viewBox="0 0 64 28" aria-hidden="true">
 <path d="M12 1 C17 8 10 19 3 24 Q1 27 6 26 C31 23 37 1 53 1"/>
</svg></div>`;
