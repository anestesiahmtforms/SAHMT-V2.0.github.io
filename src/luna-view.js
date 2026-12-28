// The overlay is isolated from the host forms, their button styles and submit handlers.
export const lunaView=`
<style>
:host{all:initial;position:fixed!important;inset:auto!important;margin:0!important;left:var(--lx)!important;top:var(--ly)!important;z-index:2147483000;width:54px;height:54px;background:none!important;border:0!important;overflow:visible!important;padding:0!important;color:#10334e;font:14px/1.4 system-ui,sans-serif;isolation:isolate}
*{box-sizing:border-box} [hidden]{display:none!important}
button{font:inherit;font-weight:700;cursor:pointer;touch-action:manipulation;color:#10334e;border:0}
button:focus-visible{outline:3px solid #efaf28;outline-offset:2px}
#mascot{position:relative;display:block;background:radial-gradient(ellipse at 70% 25%,#177c86,#0c3c5b 70%);border:2px solid #b7f7eb;border-radius:50%;width:54px;height:54px;box-shadow:0 3px 10px #04283b55,inset 0 1px 3px #fff5;touch-action:none;user-select:none;padding:0}
#mascot>*{pointer-events:none}
svg{width:62px;height:62px;position:absolute;left:-6px;top:-7px;overflow:visible;filter:drop-shadow(0 2px 1px #03213755)}
#bubble{position:absolute;left:var(--bx);top:var(--by);width:min(295px,calc(100vw - 24px));max-height:var(--bh);overflow:auto;border-radius:17px;background:#f8fcff;box-shadow:0 9px 30px #092a4750;border:1px solid #a4cfda;padding:8px}
header{background:linear-gradient(110deg,#103253,#006764);padding:9px 36px 9px 12px;color:white;border-radius:11px;text-align:center;font-weight:800}
#close{position:absolute;top:8px;right:8px;background:transparent;color:white;width:36px;height:38px;font-size:21px}
p{margin:10px 7px;overflow-wrap:anywhere}
#actions{display:flex;gap:6px;flex-wrap:wrap;justify-content:center}
#actions button{min-height:40px;flex:auto;border-radius:11px;background:#e0eff6;padding:7px 10px;font-size:13px}
#actions #more{background:#006962;color:white}
#actions button:disabled{opacity:.65}
#admin{display:flex;align-items:center;justify-content:space-between;margin:8px 5px 0;border-top:1px solid #cadae1;font-size:12px;font-weight:650}
.folder-switch{display:grid;place-items:center;width:44px;height:44px;background:transparent;padding:0}
.folder-switch span{width:38px;height:24px;padding:3px;border-radius:14px;background:#b22437;display:flex}
.folder-switch span:before{content:'';background:white;width:18px;height:18px;border-radius:50%}
.folder-switch[aria-checked=true] span{background:#087646;justify-content:end}
.folder-switch:disabled{opacity:.6}
#wrap{--liquid:#43eb97}
#wrap[data-tone=blue]{--liquid:#46baff}
#wrap[data-tone=yellow]{--liquid:#ffd22e}
#wrap[data-tone=red]{--liquid:#ff545f}
#wrap #mascot{border-color:var(--liquid);transition:border-color .22s}
#wrap[data-tone=yellow] header{background:linear-gradient(110deg,#753e07,#9c5406)}
#wrap[data-tone=red] header{background:linear-gradient(110deg,#731b36,#ac2d34)}
#wrap[data-tone=blue] header{background:linear-gradient(110deg,#143253,#076599)}
#liquid,.bead,.spray-ink{fill:var(--liquid);transition:fill .2s}
.drop{opacity:0}
:host([data-injecting]){pointer-events:none}
:host([data-injecting]) #wrap #mascot{background:transparent;border-color:transparent;box-shadow:none}
:host([data-injecting]) svg{filter:drop-shadow(0 1px 1px #fff) drop-shadow(1px 4px 3px #04233e99)}
#liquid{transform-origin:36px 52px}

@media(prefers-reduced-motion:no-preference){
 .spray svg{animation:tilt .65s ease-out}
 .spray .drop{animation:drop .8s ease-out both}
 .spray #bubble{animation:rise .25s ease-out}
 @keyframes tilt{35%{transform:rotate(-13deg) scale(1.12)}}
 @keyframes drop{0%,15%{opacity:0;transform:translate(0,0)}30%{opacity:1}100%{opacity:0;transform:translate(var(--x),var(--y))}}
 @keyframes rise{from{opacity:.25;translate:0 5px}}
}
</style>
<div id="wrap">
<button id="mascot" type="button" aria-label="Luna, orientações do SAHMT" aria-expanded="false" aria-controls="bubble" title="Luna · Toque para dicas ou arraste">
<svg viewBox="0 0 72 72" aria-hidden="true">
 <g transform="rotate(35 36 36)" stroke="#092f49" stroke-width="2.2" stroke-linejoin="round">
 <g id="plunger"><path fill="#eefcff" d="M31 7H41V19H31Z"/><rect x="24" y="3" width="24" height="7" rx="3.5" fill="#ffb13a"/></g>
 <path d="M32 51H40L39 59H33Z" fill="#ffc970"/><path d="M36 59V66" stroke="white" stroke-linecap="round"/>
 <rect x="21" y="17" width="30" height="37" rx="8" fill="#f6ffff"/>
 <path id="liquid" d="M23 27Q29 24 36 27T49 27V46Q49 52 43 52H29Q23 52 23 46Z" stroke="none"/>
 <path d="M26 30V44" stroke="white" stroke-opacity=".62" stroke-linecap="round"/>
 <circle cx="44" cy="32" r="1.6" fill="white" stroke="none"/>
 <rect x="16" y="15" width="40" height="6" rx="3" fill="#b6edfa"/>
 <path d="M23 25h7m-7 4h4m16-4h6" stroke-linecap="round" stroke="#378295" stroke-width="1.4"/>
 </g>
 <path d="M24 37h3m13 0h3" stroke="#ff8c86" stroke-width="2.6" stroke-linecap="round"/>
 <g fill="#092f49"><ellipse cx="27" cy="33" rx="2.1" ry="3"/><ellipse cx="40" cy="33" rx="2.1" ry="3"/></g>
 <path d="M30 39Q33 43 37 39" stroke="#10344b" stroke-width="2" stroke-linecap="round" fill="none"/>
 <path d="M19 62q-6 7 0 8q6-1 0-8" class="bead"/>
 <g class="spray-ink" stroke="#096e89"><circle class="drop" cx="19" cy="61" r="3" style="--x:-9px;--y:22px"/><circle class="drop" cx="19" cy="61" r="4" style="--x:-22px;--y:9px"/><circle class="drop" cx="19" cy="61" r="2.5" style="--x:6px;--y:18px"/></g>
</svg></button>
<section id="bubble" hidden aria-label="Dica da Luna">
<header></header><button id="close" type="button" aria-label="Fechar dica">×</button>
<p role="status" aria-live="polite"></p>
<div id="actions"><button id="review" type="button">Revisar campo</button><button id="more" type="button">Dica com IA</button><button id="mute" type="button">Silenciar dicas</button></div>
<div id="admin" hidden>Assessor para a equipe</div>
</section></div>`;
