// The overlay is isolated from the host forms, their button styles and submit handlers.
export const lunaView=`
<style>
#bubble:not([data-menu]) #fl-report{display:none}
#review-alert{display:grid;gap:6px;text-align:left;width:100%;padding:9px;border-radius:12px;border:1px solid #87b6ca;background:#e7f4fb;color:#113858;font:700 13px/1.4 system-ui}
#review-alert span{display:block;padding:6px;border-radius:8px;background:#d5f5e5;color:#074533}
#review-alert span[data-pending]{background:#fff1c2;color:#604100}
#review-alert[hidden]{display:none}
#reminder-alert{width:100%;background:#edf6ff;border:1px solid #86b8ec;border-radius:12px;padding:8px;color:#123755;font-size:14px;font-weight:800}
#reminder-alert span{display:block;padding:4px;border-radius:7px;margin-top:4px;color:white;background:#125ba5}
#reminder-alert span[data-pending=true]{background:#b22132}
#actions #fl-report{background:#075c64;color:white}
:host{all:initial;position:fixed!important;inset:auto!important;margin:0!important;left:var(--lx)!important;top:var(--ly)!important;z-index:2147483000;width:54px;height:54px;background:none!important;border:0!important;overflow:visible!important;padding:0!important;color:#10334e;font:14px/1.4 system-ui,sans-serif;isolation:isolate}
*{box-sizing:border-box} [hidden]{display:none!important}
button{font:inherit;font-weight:700;cursor:pointer;touch-action:manipulation;color:#10334e;border:0}
button:focus-visible{outline:3px solid #efaf28;outline-offset:2px}
#mascot{position:relative;display:block;background:radial-gradient(ellipse at 70% 25%,#177c86,#0c3c5b 70%);border:2px solid #b7f7eb;border-radius:50%;width:54px;height:54px;box-shadow:0 3px 10px #04283b55,inset 0 1px 3px #fff5;touch-action:manipulation;user-select:none;padding:0}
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
 #personal button[data-progress=red],#personal button[data-urgency=late]{background:#ffe6e3;border-color:#d78b89;color:#782327}
 #personal button[data-progress=yellow]:not([data-urgency=late]){background:#fff0c7;border-color:#dda94b;color:#664200}
 #personal button[data-progress]{display:flex;align-items:center;justify-content:space-between;text-align:left;gap:7px;padding:9px 10px}
 #personal button[data-progress] span{min-width:0;overflow-wrap:anywhere}
 #personal button[data-progress] small{display:block;font-weight:600;line-height:1.35;margin-top:3px}
 #personal button[data-progress] b{flex:none;font-size:12px;text-decoration:underline;text-underline-offset:3px}
 #personal button[data-progress]:hover{filter:brightness(.97)}
 #personal button:disabled{cursor:default;color:#586877}
 #personal button{border-radius:10px;background:#dcecf4;min-height:42px;width:100%;padding:7px;margin-top:4px}#personal p{margin:4px 2px 8px}#actions{display:flex;gap:6px;flex-wrap:wrap;justify-content:center}
#actions button{min-height:42px;flex:auto;border-radius:18px;background:#e0eff6;padding:7px 10px;font-size:13px}
#bubble p[role=status]{white-space:pre-line;overflow-wrap:anywhere}#actions #more{background:#006962;color:white}
#actions #preview{flex-basis:100%;background:linear-gradient(110deg,#103253,#006764);color:white}
#examples{display:flex;gap:5px;flex-wrap:wrap;justify-content:center}
#examples small{flex-basis:100%;display:block;text-align:center;color:#0c263b;margin:3px 0 6px}
#examples button{background:#e0eff6;border-radius:15px;min-height:38px;padding:6px 8px;font-size:12px}
#examples button[aria-pressed=true]{background:#103253;color:white;box-shadow:inset 0 -3px var(--liquid)}
#examples #test-invitation,#examples #test-occurrences{background:#006962;color:white;flex-basis:100%;min-height:44px}#examples #back{flex-basis:64%;margin-top:5px}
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
#bubble[data-compact] p[role=status]{margin:4px 4px 0;font-size:14px;line-height:1.32}
#wrap[data-tone=blue]{--liquid:#46baff}
#wrap[data-tone=yellow]{--liquid:#ffd22e}
#wrap[data-tone=red]{--liquid:#ff545f}
#wrap #mascot{border-color:var(--liquid);transition:border-color .22s}
#wrap[data-tone=yellow] header{background:linear-gradient(110deg,#753e07,#9c5406)}
#wrap[data-tone=red] header{background:linear-gradient(110deg,#731b36,#ac2d34)}
#wrap[data-tone=blue] header{background:linear-gradient(110deg,#143253,#076599)}
#liquid{fill:var(--liquid);transition:fill .2s}

#liquid{transform-origin:36px 52px}

#face{transform-origin:36px 36px}
/* The clickable circle stays still. Only the drawing changes posture. */
#pose,#barrel,#mood,#rod{transform-origin:36px 36px}
#rod{transform-origin:36px 23px}
#face>g,#sparkles,#worry{display:none}
#wrap[data-tone=green] #smile,#wrap[data-tone=yellow] #alert-face,
#wrap[data-tone=blue] #calm,#wrap[data-tone=red] #alarm{display:block}
#mascot[data-answer] #face>g{display:none}
#wrap #mascot[data-answer=right] #delight,#mascot[data-answer=right] #sparkles,
#wrap #mascot[data-answer=wrong] #disappointed,#mascot[data-answer=wrong] #worry{display:block}
#mascot[data-answer=right]{--liquid:#3ef0a5}
#mascot[data-answer=wrong]{--liquid:#ffb858}
#mascot[data-answer=right] #barrel{transform:rotate(-35deg)}
#mascot[data-answer=right] #pose{transform:translateY(-2px)}
#mascot[data-answer=wrong] #barrel{transform:rotate(28deg)}
#mascot[data-answer=wrong] #rod{transform:rotate(31deg) scaleY(.76)}
#mascot[data-answer=wrong] #pose{transform:translateY(5px)}
#mascot[data-answer=wrong] #mood{transform:rotate(10deg) translateY(1px)}
#mascot[data-urgent]:not([data-answer]) #worry{display:block}

@media(prefers-reduced-motion:no-preference){
 #barrel,#rod,#mood,#pose{transition:transform .28s ease-out}
 #mascot[data-answer=right] #pose{animation:ane-cheer .84s ease-out}
 #mascot[data-answer=right] #sparkles{animation:ane-shine 1s ease-in-out 2;transform-origin:36px 36px}
 #mascot[data-answer=wrong] #pose{animation:ane-sigh .95s ease-in-out}
 #mascot[data-answer=wrong] #rod{animation:ane-droop .88s ease-out}
 :host(:not([data-injecting])) #mascot[data-urgent]:not([data-answer]) #pose{animation:ane-urgent 2.6s ease-in-out infinite}
}
@keyframes ane-urgent{
 0%,32%,100%{transform:none}
 5%,18%{transform:translate(-2px,-1.5px) rotate(-7deg)}
 11%,24%{transform:translate(2px,-2.5px) rotate(6deg)}
}
@keyframes ane-cheer{
 0%{transform:none}16%{transform:translateY(3px) scale(1.06,.92)}
 42%{transform:translateY(-7px) scale(.97,1.06)}66%{transform:translateY(1px) scale(1.04,.97)}
 83%{transform:translateY(-4px)}100%{transform:translateY(-2px)}
}
@keyframes ane-shine{0%,100%{transform:scale(.86);opacity:.65}50%{transform:scale(1.08);opacity:1}}
@keyframes ane-sigh{0%{transform:none}55%{transform:translateY(7px) scaleY(.93)}100%{transform:translateY(5px)}}
@keyframes ane-droop{0%{transform:none}54%{transform:rotate(45deg) scaleY(.7)}100%{transform:rotate(31deg) scaleY(.76)}}
.jet{position:absolute;left:0;top:0;width:0;height:0;pointer-events:none;z-index:4}
.jet b{position:absolute;left:0;top:0;font:900 10px/1 system-ui,sans-serif;text-shadow:0 1px 2px #05273b,0 0 2px white}
#actions #more{font-weight:800;letter-spacing:.04em}
@media(max-height:620px){
 #bubble{padding:8px}
 #close{top:8px;right:8px}
 p{font-size:14px;margin:8px}
 #personal{margin:4px 0;padding-bottom:0}
 #examples{gap:4px}
}
/* Keep the heading and its close button visible while long lists scroll. */
#activity-body{display:block}
#bubble[data-queue],#bubble[data-finished]{
 display:flex;flex-direction:column;padding:9px;gap:7px;overflow:hidden;
 border-radius:22px;background:rgba(241,249,252,.86);backdrop-filter:blur(10px);-webkit-backdrop-filter:blur(10px);
 box-shadow:0 10px 26px #062b4633,0 2px 5px #062b4614;
}
#bubble[data-queue] header,#bubble[data-finished] header{
 background:linear-gradient(110deg,#103253,#006764);line-height:1.22;
 padding:11px 34px 10px 14px;flex:none;min-height:40px;font-size:15px;
}
#bubble[data-queue] #close,#bubble[data-finished] #close{right:10px;top:10px;width:40px}
#bubble[data-queue] #activity-body,#bubble[data-finished] #activity-body{
 display:block;min-height:0;overflow-y:auto;overscroll-behavior:contain;scrollbar-width:thin;
}
#bubble[data-queue] p{margin:2px 4px 8px;text-align:center;font-size:13px;line-height:1.35;color:#0a3148}
#bubble[data-queue] #personal{padding:2px 2px 4px;margin:6px 0 0;display:grid;gap:7px;grid-template-columns:minmax(0,1fr)}
#bubble[data-queue] #personal button{padding:8px 11px;margin:0;line-height:1.23;font-size:14px;min-height:48px;border-radius:13px}
#bubble[data-queue] #personal small{font-size:12px;margin-top:3px;line-height:1.25;font-weight:550}
#bubble[data-queue] #personal b{color:inherit;white-space:nowrap;font-size:13px;text-decoration:none}
#bubble[data-queue] #invite{min-height:42px;padding:7px}
#bubble[data-queue] #actions:not(:has(button:not([hidden]))){display:none}
#bubble[data-queue] #actions{flex:none}
#bubble[data-queue] #admin{margin-top:0}
#bubble[data-finished] p{margin:10px 8px 14px;text-align:center;font-weight:650;font-size:16px;line-height:1.45}
#bubble[data-finished] #actions{display:none}
#bubble[data-finished] header{background:linear-gradient(115deg,#0d405c,#00715f)}
@media (max-height:740px),(max-width:460px){
 #bubble[data-queue]{padding:7px;gap:5px}
 #bubble[data-queue] header{padding:10px 34px 9px 10px;font-size:14px}
 #bubble[data-queue] #close{top:8px;right:8px}
 #bubble[data-queue] #personal{gap:6px}
 #bubble[data-queue] #personal button{padding:6px 9px;min-height:46px}
 #bubble[data-queue] #personal small{margin-top:2px}
}
@media (max-height:440px){
 #bubble[data-queue] #personal{grid-template-columns:repeat(auto-fit,minmax(min(100%,270px),1fr))}
 #bubble[data-queue] #actions{flex-shrink:1}
}
@media (forced-colors:active){#bubble[data-queue],#bubble[data-finished]{background:Canvas}}
#actions #search{background:linear-gradient(115deg,#103253,#006764);color:white}
#bubble[data-expanded]{overflow:auto;overflow-wrap:anywhere;scrollbar-width:thin}
#bubble[data-expanded] #activity-body,#bubble[data-expanded] #actions{flex-shrink:0;overflow:visible}
#bubble[data-expanded] header{flex:none}
#bubble[data-expanded] #search-pane{min-height:min(145px,var(--bh))}
#bubble[data-expanded] #personal b{white-space:normal}
#bubble[data-expanded]:not([data-flank])+#tail{display:none}
#search-pane>input,#search-count,#search-pane>button{flex:none}
#matches{grid-template-columns:minmax(0,1fr)}
#matches>*{min-width:0}
#search-pane{display:flex;flex-direction:column;min-height:0;gap:7px;padding:3px}
#search-input{font:inherit;font-size:16px;padding:10px;border:1px solid #427894;color:#103253;background:white;border-radius:12px;width:100%;min-height:42px}
#search-count{text-align:center;font-weight:650;font-size:13px}
#matches{display:grid;gap:8px;overflow:auto;overscroll-behavior:contain;min-height:0;padding:3px}
#matches button{padding:10px 13px;text-align:left;overflow-wrap:anywhere;border:1px solid #98bdd1;background:#e4f2fc;border-radius:13px;box-shadow:0 2px #96b3be}
#matches iframe{width:100%;height:42dvh;border:none;display:block}
#matches article{white-space:pre-line;overflow-wrap:anywhere;line-height:1.55;border-radius:12px;background:#f7fcff;padding:12px}
#search-pane>button{background:#daedf4;min-height:42px;border-radius:14px}
#matches small{display:block;color:#075d60;margin-top:3px}
#bubble[data-search] #activity-body,#bubble[data-search] #actions,#bubble[data-search] #admin{display:none}

#bubble[data-menu] #activity-body,#bubble[data-menu] #admin{display:none}
#bubble[data-menu]{
 max-width:254px;padding:8px;border-radius:21px;background:rgba(241,250,255,.26);
 border:1px solid #a2e7ffbf;box-shadow:0 4px 14px #082e4926;
 -webkit-backdrop-filter:blur(7px);backdrop-filter:blur(7px)
}
#bubble[data-menu]+#tail{fill:rgba(241,250,255,.26);stroke:#a2e7ffbf}
#bubble[data-menu] header{min-height:34px;padding:7px 34px;border-radius:13px;font-size:14px;text-align:center;background:linear-gradient(110deg,#103253bd,#006764bd)}
#bubble[data-menu] #close{top:6px;right:7px;height:38px}
#bubble[data-menu] #actions{display:grid;grid-template-columns:minmax(0,1fr);gap:6px;padding-top:6px}
#bubble #actions #status{background:linear-gradient(115deg,#fff0ac,#ffd356);border:1px solid #c88e13;color:#543400;font-weight:850;box-shadow:0 3px 0 #c79331}
#bubble[data-menu] #actions button{position:static;min-height:38px;padding:5px 8px;font-size:14px;font-weight:750;border-radius:12px}
#bubble[data-menu] #actions #communications{--tint:255,139,143;--ink:#470b18;--edge:#ae3247}
#bubble[data-menu] #actions #status{--tint:255,220,83;--ink:#392300;--edge:#ad7900}
#bubble[data-menu] #actions #search{--tint:132,211,255;--ink:#062945;--edge:#167aaf}
#bubble[data-menu] #actions #my-reminders{--tint:157,183,255;--ink:#102853;--edge:#2753ae}
#bubble[data-menu] #actions #more{--tint:126,232,174;--ink:#053221;--edge:#13855d}
#bubble[data-menu] #actions :is(#communications,#status,#search,#more,#my-reminders){
 font-weight:750;background:rgba(var(--tint),.63);color:var(--ink);border:1px solid color-mix(in srgb,var(--edge) 58%,transparent);
 box-shadow:inset 0 1px #ffffff75,0 1px 2px #05243720;text-shadow:0 1px 2px #ffffff99
}
#bubble[data-menu] #actions :is(#communications,#status,#search,#more,#my-reminders):is(:hover,:focus-visible,:active){background:rgba(var(--tint),.86)}
#bubble[data-menu] #actions button:focus-visible{outline:2px solid #0b3451;outline-offset:1px}
@media(prefers-reduced-transparency:reduce){
 #bubble[data-menu]{background:#f1faff}
 #bubble[data-menu] #actions :is(#communications,#status,#search,#more,#my-reminders){background:rgb(var(--tint))}
}
@media(forced-colors:active){#bubble[data-menu]{background:Canvas}#bubble[data-menu] #actions button{border:1px solid ButtonText;text-shadow:none}}
#wrap #mascot[data-pending]{background:radial-gradient(ellipse at 70% 25%,#fff28a,#edb300 70%);border-color:#ffdc33;--liquid:#ffdc33}
#wrap #mascot[data-messages]{background:radial-gradient(ellipse at 70% 25%,#ff514b,#ab101d 70%);border-color:#ff3737;--liquid:#ff5555}
#mascot[data-messages]::after{content:attr(data-messages);position:absolute;right:-6px;top:-5px;min-width:20px;padding:3px;border:2px solid white;border-radius:16px;background:#aa3027;color:white;font:700 12px system-ui}
#wrap #mascot[data-messages][data-pending]{border-color:#ffdc33}
#wrap #mascot[data-messages][data-pending]:not([data-answer]) #face>g{display:none}
#wrap #mascot[data-messages][data-pending]:not([data-answer]) #face>#angry{display:block}
#alert-letters{display:none;position:absolute;left:6px;top:41px;font:900 14px/1 system-ui;color:#ffe336;text-shadow:0 1px 2px #152035;-webkit-text-stroke:2px #152035;paint-order:stroke fill}
#alert-letters b{position:absolute}
#alert-letters b:nth-child(even){color:#ff4848}
#alert-letters b:nth-child(2){animation-delay:.24s;--dx:15px}
#alert-letters b:nth-child(3){animation-delay:.48s;--dx:28px}
#alert-letters b:nth-child(4){animation-delay:.72s;--dx:42px}
@media(prefers-reduced-motion:no-preference){
 :host(:not([data-injecting])) #wrap #mascot[data-messages][data-pending]:not([data-answer]) #pose{animation:ane-restless 2.4s ease-in-out infinite}
 :host(:not([data-injecting])) #mascot[data-messages][data-pending][aria-expanded=false]:not([data-answer]) #alert-letters{display:block}
 #alert-letters b{opacity:0;animation:ane-drop 2.4s ease-out infinite}
}
@keyframes ane-restless{0%,36%,100%{transform:none}8%,24%{transform:translate(-2px,-2px) rotate(-10deg)}16%,32%{transform:translateX(2px) rotate(9deg)}}
@keyframes ane-drop{0%{opacity:0}9%,38%{opacity:1}58%,100%{opacity:0;transform:translate(var(--dx,1px),52px) rotate(22deg)}}
</style>
<div id="wrap">
<button id="mascot" type="button" aria-label="ANE, orientações do SAHMT" aria-expanded="false" aria-controls="bubble" title="ANE">
<svg viewBox="0 0 72 72" aria-hidden="true">
 <g id="pose"><g id="barrel">
 <g transform="rotate(35 36 36)" stroke="#092f49" stroke-width="2.2" stroke-linejoin="round">
 <path d="M32 51H40L39 59H33Z" fill="#ffad43"/><path d="M36 59V66" stroke="white" stroke-linecap="round"/>
 <rect x="25.5" y="24" width="21" height="30" rx="4" fill="#eafaff"/>
 <rect id="liquid" x="26.6" y="30" width="18.8" height="22" rx="1.4" stroke="none"/>
 <g id="plunger">
  <g id="rod">
  <rect x="32.7" y="4" width="6.6" height="24" fill="#a3edff" stroke-width="1.6"/>
  <path d="M35 6V27" stroke="white" stroke-width="1.3"/>
  <rect x="25" y="1" width="22" height="5.2" rx="2.6" fill="#ffb13a" stroke-width="1.7"/>
  </g>
  <rect x="27" y="27" width="18" height="3.5" rx="1.5" fill="#154e69" stroke="none"/>
 </g>
 <rect x="21.5" y="22" width="29" height="4.6" rx="2.3" fill="#c2f7ff" stroke-width="1.6"/>
 <path d="M28.5 30V49" stroke="white" stroke-opacity=".75" stroke-linecap="round"/>
 <path d="M45 31h-2m2 4h-1m1 4h-2m2 4h-1m1 4h-2" stroke="#126380" stroke-width="1" opacity=".55"/>
 </g>
 </g>
 <g id="mood"><g id="face" stroke="#09283d" stroke-linecap="round" stroke-linejoin="round" fill="none" stroke-width="2.1">
  <g id="smile">
   <path d="M28 40h2m10 0h2" stroke="#ff908b" stroke-width="2.8"/>
   <g fill="#07233b" stroke="white" stroke-width="1"><ellipse cx="31" cy="35" rx="2.5" ry="3.4"/><ellipse cx="40" cy="35" rx="2.5" ry="3.4"/></g>
   <path d="M31 40Q35.5 47 40 40"/>
  </g>
  <g id="calm">
   <path d="M28 35q3 4.5 6 0m3 0q3 4.5 6 0M33 41q2.5 2.4 5 0"/>
   <path d="M28 40h2m11 0h2" stroke="#ffd2bf"/>
  </g>
  <g id="alert-face">
   <path d="M28 31l5-1m5 1.5 5-1" stroke-width="1.8"/>
   <g fill="#fff" stroke-width="1.2"><circle cx="31" cy="35.8" r="3.7"/><circle cx="40" cy="35.8" r="3.7"/></g>
   <path d="M32 35v1m9-1v1" stroke-width="3.7"/><ellipse cx="35.5" cy="43" rx="2" ry="2.4" fill="#09283d" stroke="none"/>
   <path d="M17 21l1 7m.8 5v.1" stroke="#ffe568" stroke-width="3.8"/>
  </g>
  <g id="angry">
   <g fill="white" stroke-width="1"><circle cx="31" cy="36" r="3.6"/><circle cx="40" cy="36" r="3.6"/></g>
   <path d="M32 36h.1m7 0h.1M27 31l7 3m3 0 7-3" stroke-width="3"/>
   <path d="M30 45q5.5-8 11 0Z" fill="#701527"/>
   <path d="M17 21v3h-3m6-3v3h3m-6 6v-3h-3m6 3v-3h3" stroke="#ffdb36"/>
  </g>
  <g id="alarm">
   <path d="M26 32l6-3m7 0 6 3"/>
   <g fill="#fff" stroke-width="1.3"><circle cx="30.5" cy="36" r="4.4"/><circle cx="40.5" cy="36" r="4.4"/></g>
   <path d="M31 36h.1m9 0h.1" stroke-width="3.3"/>
   <path d="M30 46q5.5-11 11 0q-5 3-11 0" fill="#461b32" stroke="#461b32"/>
   <path d="M33 46q2.5-2 5 0" stroke="#ffadb6"/>
   <path d="M19 27q-6 7 0 8q6-1 0-8" fill="#78dfff" stroke="white" stroke-width="1.2"/>
  </g>
  <g id="delight">
   <path d="M28 36q3-7 6 0m4 0q3-7 6 0" stroke-width="2.7"/>
   <path d="M29 39h14q-1 9-7 9t-7-9" fill="#182943" stroke-width="1.3"/>
   <path d="M32 39.7h8" stroke="#fff"/><path d="M33 46q3-3 6 0" stroke="#ff8689" stroke-width="2.5"/>
  </g>
  <g id="disappointed">
   <path d="M27 34q4 0 6-4m5 0q2 4 6 4M28 37q3 3 5 0m5 0q3 3 5 0M32 45q4-5 8 0"/>
   <path d="M28 40q-4 5 0 6q4-1 0-6" fill="#74d9ff" stroke="white" stroke-width="1"/>
  </g>
 </g></g>
 <path id="sparkles" fill="#ffdf59" stroke="#fff4ae" d="M16 12l2.4 6.5L25 21l-6.6 2.4L16 30l-2.4-6.6L7 21l6.6-2.5zM56 33l2 5 5 2-5 2-2 5-2-5-5-2 5-2zM53 10l1.4 3.6L58 15l-3.6 1.4L53 20l-1.4-3.6L48 15l3.6-1.4z"/>
 <path id="worry" d="M49 47l6 4m-8 0 4 6m-7-4 1 5" fill="none" stroke="#fff0bc" stroke-linecap="round" stroke-width="2.6"/>
 </g>
</svg><span id="alert-letters" aria-hidden="true"><b>A</b><b>N</b><b>E</b><b>!</b></span></button>
<section id="bubble" hidden aria-label="Dica da ANE">
<header></header><button id="close" type="button" aria-label="Fechar dica">×</button>
<div id="activity-body">
<button type="button" id="review-alert" hidden></button>
<button type="button" id="reminder-alert" hidden></button>
<p role="status" aria-live="polite"></p>
<button type="button" id="invite" aria-controls="personal" hidden>Vamos fazer agora?</button>
<div id="personal" hidden></div>
</div>
<div id="search-pane" hidden><input type="search" id="search-input" aria-label="Pesquisar no SAHMT" placeholder="Ex. vacina, escala, ocorrência" autocomplete="off" spellcheck="false" maxlength="90"><div role="status" id="search-count"></div><div id="matches"></div></div>
<div id="actions"><button id="communications" type="button" hidden>Mensagens recebidas</button><button id="my-reminders" type="button" hidden>Meus Lembretes</button><button id="status" type="button" hidden>Minhas pendências</button><button type="button" id="search" hidden>Pesquisar</button><button id="review" type="button">Revisar campo</button><button id="more" type="button">Dicas</button><button id="summary" type="button" hidden>Atualizar resumo</button></div>
<div id="admin" hidden>Assessor para a equipe</div>
</section>
<svg id="tail" viewBox="0 0 64 28" aria-hidden="true">
 <path d="M12 1 C17 8 10 19 3 24 Q1 27 6 26 C31 23 37 1 53 1"/>
</svg></div>`;
