<script>
  export let scene
  $: radiant = scene === 'cleric' || scene === 'paladin'
</script>

<svg aria-hidden="true" viewBox="0 0 960 128" focusable="false">
  <defs>
    <linearGradient id="land-sky" x2="0" y2="1">
      <stop stop-color="var(--night)"/>
      <stop offset=".48" stop-color="var(--sky)"/>
      <stop offset=".76" stop-color="var(--horizon)"/>
      <stop offset="1" stop-color="var(--horizon)"/>
    </linearGradient>
    <linearGradient id="land-night">
      <stop stop-color="var(--night)"/>
      <stop offset=".35" stop-color="var(--night)" stop-opacity=".94"/>
      <stop offset=".62" stop-color="var(--night)" stop-opacity="0"/>
      <stop offset=".8" stop-color="var(--night)" stop-opacity="0"/>
      <stop offset="1" stop-color="var(--night)" stop-opacity=".75"/>
    </linearGradient>
    <radialGradient id="land-halo">
      <stop stop-color="#ffdfaa" stop-opacity=".8"/>
      <stop offset="1" stop-color="#ffb59a" stop-opacity="0"/>
    </radialGradient>
    <path id="land-pine" d="M0 0l-3 10 2-1-5 9 3-1-5 10 4-2-6 10 9-2v5h2v-5l9 2-6-10 4 2-5-10 3 2-5-10 2 1z"/>
    <path id="land-star" d="M0-5 1-1 4 0 1 1 0 5-1 1-4 0-1-1Z"/>
    <g id="land-wood">
      <use href="#land-pine" transform="translate(0 11) scale(.8)"/>
      <use href="#land-pine" x="11"/>
      <use href="#land-pine" transform="translate(22 16) scale(.6)"/>
      <use href="#land-pine" transform="translate(31 8) scale(.9)"/>
      <use href="#land-pine" transform="translate(40 14) scale(.7)"/>
    </g>
    <g id="land-tower">
      <path d="M-5 0h10v32H-5zm-2 0 7-20L7 0Z"/>
      <path fill="color-mix(in srgb, var(--sky) 50%, var(--night))" d="M-5 1h3v25h-3zm-2-1 7-20L-3 0Z"/>
      <path stroke="#ffdb9c" stroke-width="1.5" d="M-2 5v4m4-4v4m-4 5v4"/>
    </g>
  </defs>
  <path fill="url(#land-sky)" d="M0 0h960v128H0z"/>
  <circle cx="628" cy="52" r="95" fill="url(#land-halo)"/>
  {#if radiant}
    {#each Array(20) as _, i}
      <path d="M624 52 618 -48H638L632 52Z" fill="#ffe2a5" opacity=".2" transform={`rotate(${i*18} 628 52)`}/>
    {/each}
  {/if}
  {#if scene === 'warlock'}
    <circle cx="616" cy="47" r="35" fill="var(--night)" stroke="#ffb38f" stroke-width="3"/>
  {:else if scene === 'rogue'}
    <path d="M630 15a25 25 0 1 0 27 33 26 26 0 0 1-27-33Z" fill="#d9f9ff"/>
  {:else}
    <circle cx="628" cy="52" r="31" fill="#ffefc1"/>
  {/if}
  {#if scene === 'wizard'}
    <g fill="#fff3cd" stroke="#fff3cd">
      <path d="M436 34 484 17 510 40 564 34 538 11" fill="none" stroke-opacity=".55"/>
      <circle cx="436" cy="34" r="1.5"/><circle cx="510" cy="40" r="2"/><circle cx="538" cy="11" r="1.5"/>
    </g>
  {/if}
  <path fill="var(--horizon)" opacity=".58" d="m569 55 31-4 11 2 28 1-24 2zm55-14 40-3 12 1 38 3zm-35 22 63-4 24 3-45 3z"/>
  <g fill="#fff3cd">
    <use href="#land-star" x="349" y="46"/><use href="#land-star" x="484" y="17"/>
    <use href="#land-star" x="564" y="34"/><use href="#land-star" x="816" y="24"/>
    <use href="#land-star" x="218" y="13"/>
    <path stroke="#fff3cd" stroke-linecap="round" stroke-width="2" d="M193 65h.1m62-35h.1m44 28h.1m29-46h.1m52 60h.1m23-44h.1m12 23h.1m38-18h.1m46 24h.1m17-35h.1m29-11h.1m-13 34h.1m58-32h.1m79 5h.1m16 13h.1m82-9h.1m21 19h.1m49-28h.1m24 36h.1m47-29h.1"/>
  </g>
  <path fill="color-mix(in srgb, var(--sky) 76%, var(--horizon))" d="M276 97 387 53l24 7 28-14 27 24 17-11 60 25 36-19 32 19 41-15 17 10 52-28 33 12 26-18 25 11 22-24 13 9 25-18 95 59v46H276Z"/>
  <path fill="color-mix(in srgb, var(--sky) 30%, var(--horizon))" d="m412 60 27-14 27 24-25-15 4 11-10-10zm131 24 36-19 32 19-33-12-10 8 4-7zm217-23 20-16 25 11-25-5-6 6 1-4zm45-5 22-24 13 9 25-18-28 28-7-10-7 11 2-10z"/>
  <path fill="color-mix(in srgb, var(--sky) 60%, var(--night))" d="m0 65 371 34 32-19 20 3 29-8 25 6 29-9 43 23 23-5 60 13 44-27 21 5 62-4 50-16 25 6 50-30 76 16v75H0Z"/>
  <path fill="color-mix(in srgb, var(--sky) 38%, var(--night))" d="m321 79 82 8 40-3 50 12 28-1 39 13 55 8 64-14 66 8 81-34 134 14v38H321Z"/>
  <g fill="currentColor" color="color-mix(in srgb, var(--sky) 10%, var(--night))">
    <use href="#land-wood" transform="translate(469 82) scale(.65)"/>
    <use href="#land-wood" transform="translate(499 88) scale(.6)"/>
    <use href="#land-wood" transform="translate(527 97) scale(.5)"/>
    <use href="#land-wood" transform="translate(767 68) scale(.75)"/>
    <use href="#land-wood" transform="translate(802 74) scale(.8)"/>
    <path d="M306 110 429 91l80 13 74 24H306Zm307 18 42-19 13-15 22-9 30-10 36 10 43 3 56 10 105-7v37Z"/>
    {#if scene === 'druid'}
      <!-- A luminous grove beneath an ancient tree. -->
      <path d="M673 94q39-8 39-39l-25-13-24 2 17-5-8-9 13 7 15-2-9-13 22 17-3-31 9 21 24-19-14 19 24-3 15-9-8 11 19 5-24-1-26 8-7 11 19-9 25 3-27 4-13 11q-3 22 31 32l-33-4-10-6-12 8Z"/>
      <g fill="currentColor">
        <ellipse cx="716" cy="15" rx="33" ry="13"/><ellipse cx="680" cy="24" rx="34" ry="12"/>
        <ellipse cx="663" cy="35" rx="24" ry="9"/><ellipse cx="748" cy="17" rx="27" ry="11"/>
        <ellipse cx="770" cy="29" rx="30" ry="13"/><ellipse cx="782" cy="39" rx="22" ry="7"/>
      </g>
      <path fill="none" stroke="currentColor" d="M661 39q6 8 0 17m6-17v11m92-16q-3 16 1 24m12-23q4 11-2 17m12-11 1 18"/>
      {#each [648, 688, 704, 734, 772, 792] as x, i}
        <use href="#land-star" transform={`translate(${x} ${60 + (i*13)%21}) scale(.7)`} fill="#fff49e"/>
      {/each}
    {:else if scene === 'ranger'}
      <path d="M703 92l8-40h3l-5 39zm30-3-5-37h3l8 40zm-22-9 21-19v4l-21 20zm19 1-19-17v-3l19 15zM705 58V42h31v16zm-4-15 20-14 19 14Z"/>
      <path stroke="#ffe0a2" stroke-width="5" d="M712 46v6m8-6v6m8-6v6"/>
      <use href="#land-wood" transform="translate(658 42) scale(1.7)"/>
      <use href="#land-wood" transform="translate(740 17) scale(2.2)"/>
      <path fill="none" stroke="currentColor" stroke-width="2" d="M584 31q7 0 10 5 3-6 10-7m39-9q5 0 7 4 2-5 8-6m1 19q5 0 7 4 2-5 8-6"/>
    {:else if scene === 'monk'}
      <path d="M720 5h2v18h-2zm-12 76h26v10h-26z"/>
      {#each [0, 1, 2, 3] as n}
        <g transform={`translate(721 ${15+n*17}) scale(${.65+n*.23} 1)`}>
          <path d="M-18 29V11Q-29 12-36 4-20 9 0 0 20 9 36 4 29 12 18 11v18Z"/>
          <path stroke="#ffce88" stroke-width="4" d="M-10 13v6M0 13v6m10-6v6"/>
          <path d="M-27 8v8h2V8zm52 0v8h2V8Z"/>
        </g>
      {/each}
      <path d="M652 113V65h4v48zM673 95V65h4v30zM641 60q21 6 46 0l-4 6h-37Zm5 10h37v3h-37Z"/>
    {:else if scene === 'cleric'}
      <path d="M684 84V57h12V43q0-18 25-26 25 8 25 26v14h13v30zm35-68V6h4v10Zm-4-7h12v3h-12zM689 44h64v5h-64Z"/>
      <circle cx="721" cy="14" r="4"/>
      <path d="M669 95V56q0-7 9-12 10 5 10 12v38zm86-4V48q0-7 10-12 9 5 9 12v43Z"/>
      <path stroke="#ffe6aa" stroke-width="4" d="M705 54v11m8-11v11m8-11v11m8-11v11m8-11v11m-59-5v12m87-19v12"/>
      <path fill="#ffe6aa" d="M715 81V71q6-7 12 0v10Z"/>
    {:else if scene === 'barbarian'}
      <path d="M662 95V68l19-17-6-12 14 9 14-9-6 12 18 19v15zm46-13V58l25-22-8-16 17 12 17-12-8 16 25 22v33Z"/>
      <path d="m709 70 33-27 31 28-29-19Z" fill="var(--sky)"/>
      <path fill="#ffb663" d="M734 85V69l7-9 8 9v16Zm-52 8V77l6-8 6 8v15Z"/>
      {#each Array(26) as _, i}
        <path d="M0 3 2-4 4 3v17H0Z" transform={`translate(${646+6*i} ${76+Math.abs(i-15)*.85-i%3*2})`}/>
      {/each}
      <path d="M671 61q-22-20 2-44-11 20 6 35Zm102-5q17-17 1-42 28 24 6 49Z"/>
    {:else if scene === 'fighter'}
      <path d="M652 113V71h125v24z"/>
      {#each [673, 719, 761] as x, i}
        <g transform={`translate(${x} ${i===1 ? 30 : 49})`}>
          <path d="M-15 45V10l-3-3V0h6v5h7V0H5v5h7V0h6v7l-3 3v42h-30ZM-1 0v-24h2V0Z"/>
          <path fill="#efb07c" d="M1-23q10 3 24 0l-6 6 6 4q-12 3-24 0Z"/>
          <path stroke="#ffd08f" stroke-width="3" d="M-7 14v8m14-8v8"/>
        </g>
      {/each}
      <path d="M711 82V68a8 8 0 0 1 16 0v14Z" fill="var(--horizon)"/>
    {:else if scene === 'rogue' || scene === 'bard'}
      {#each [50, 36, 61, 43, 26, 37, 57, 48, 34, 52] as y, i}
        <g transform={`translate(${656+i*16} ${y})`}>
          <path d="M-9 128V15h-4L0 0l13 15H9v113Z"/>
          {#if scene === 'rogue'}<path d="M4 13V0h4v13Z"/>{/if}
          <path stroke="#ffc588" stroke-width="3" d="M-4 18v5m8-5v5m-8 6v5"/>
        </g>
      {/each}
      {#if scene === 'bard'}
        <path d="M530 128V89H682V107H660V102a9 9 0 0 0-18 0v26h-6v-26a10 10 0 0 0-20 0v26h-7v-26a10 10 0 0 0-20 0v26h-7v-26a10 10 0 0 0-20 0v26Z"/>
        <use href="#land-tower" transform="translate(688 38) scale(1.6)"/>
      {:else}
        <path fill="none" stroke="currentColor" d="M630 58q40 37 88-26m-27 13q40 23 73-3"/>
        <path d="M594 128V67h-7l29-21 28 21h-6v61ZM606 56V41h6v15Z"/>
        <path stroke="#fdd393" stroke-width="4" d="M615 72v6m9-6v6"/>
      {/if}
    {:else if scene === 'warlock'}
      {#each [676, 707, 746, 773] as x, i}
        <g transform={`translate(${x} ${[38, 13, 24, 46][i]}) rotate(${(i-1)*7})`}>
          <path d="M-12 85-6 11 0-4 6 11 12 85Z"/>
          <path fill="var(--sky)" d="M-6 11 0-4-2 17-9 80Z"/>
          <path fill="var(--horizon)" d="M0 24l2 5-2 12-2-12z"/>
        </g>
      {/each}
      <path stroke="var(--horizon)" fill="none" d="M684 59q43-43 80 0M705 57q19-19 38 0-19 19-38 0Z"/>
      <circle cx="724" cy="57" r="5" fill="#ffb3cb"/>
    {:else if scene === 'sorcerer'}
      <path stroke="#ffe4fa" stroke-width="1.6" fill="none" d="m673 0-28 34 21-5-23 32 11-6-24 44m25-60 13-1 12 15M781 0l8 21-11-3 20 38"/>
      {#each [[715, 58, 1.2], [664, 76, .55], [762, 40, .52]] as [x,y,size]}
        <g transform={`translate(${x} ${y}) scale(${size})`}>
          <path d="M-27 0h54L12 12 6 14 0 29-8 16-19 13Z"/>
          <path fill="var(--sky)" d="M-26 0h15L0 29-13 11Z"/>
          <use href="#land-tower" transform="translate(0 -24) scale(.8)"/>
          <use href="#land-tower" transform="translate(-12 -12) scale(.5)"/>
        </g>
      {/each}
    {:else}
      <path d="M686 90V65h13V45h16V34h14v22h15v31z"/>
      <use href="#land-tower" transform="translate(699 56) scale(.94)"/>
      <use href="#land-tower" transform="translate(721 35) scale(1.34)"/>
      <use href="#land-tower" x="736" y="51"/>
      <use href="#land-tower" transform="translate(749 67) scale(.71)"/>
      <use href="#land-tower" transform="translate(682 71) scale(.74)"/>
      <path stroke="currentColor" d="M721 13V3m-22 36V28"/>
      <path fill="#ecac83" d="M721 3q7 1 14 0-5 4-14 4zm-22 26 10 1-10 3z"/>
      <path fill="var(--night)" d="M704 82V62l7-10 8 10v17zm16 0V70h14V59l6-9 6 9v25Z"/>
      <path stroke="#ffdb9c" stroke-width="1.5" d="M708 64v4m5-4v4m13 5v4m-36-5v4m49-12v5m4-5v5"/>
      {#if scene === 'paladin'}
        <path d="M656 110V53h-5l11-29 11 29h-5v57ZM765 90V46h-5l11-29 11 29h-5v44Z"/>
        <path d="M684 90V66h75v27Z"/>
        <path stroke="#ffe698" stroke-width="3" d="M662 56v11m109-18v11m-74 11v6m50-6v6"/>
      {/if}
    {/if}
  </g>
  <g fill="color-mix(in srgb, var(--night) 80%, black)">
    <path d="M0 80h354l102 21 75 27H0Zm665 48 59-25 34-4 41 8 80-36 81-7v64Z"/>
    <use href="#land-wood" transform="translate(372 49) scale(1.6)"/>
    <use href="#land-wood" x="436" y="81"/>
    <use href="#land-wood" transform="translate(828 50) scale(1.3)"/>
    <use href="#land-wood" transform="translate(878 2) scale(2.4)"/>
    <use href="#land-wood" transform="translate(778 69) scale(1.3)"/>
  </g>
  <path fill="url(#land-night)" d="M0 0h960v128H0z"/>
</svg>

<style>
  svg {
    position: absolute; bottom: 0; right: 0; height: min(100%, 150px); width: auto;
    z-index: -2; pointer-events: none;
  }
  @container (max-width: 560px) {
    svg { right: -105px; }
  }
</style>
