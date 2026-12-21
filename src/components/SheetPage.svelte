<script>
  import { A4 } from '../lib/pdf/layout.js'

  export let items
  let failedImage
  const shade = n => 'rgb(' + [n, n, n].map(v => Math.round(v * 255)).join(',') + ')'
</script>

<svg viewBox={'0 0 ' + A4.join(' ')} xmlns="http://www.w3.org/2000/svg" role="img" aria-label={items.at(-1)?.value}>
  {#each items as item}
    {@const color = shade(item.color ?? 0)}
    {#if item.type === 'text'}
      <text x={item.x} y={item.y} fill={color} font-size={item.size}
        font-family={item.face === 'small' || item.face === 'label' ? 'Arial, sans-serif' : 'Times New Roman, serif'}
        font-weight={item.face === 'bold' || item.face === 'label' ? 'bold' : 'normal'}
        textLength={item.width} lengthAdjust="spacingAndGlyphs">{item.value}</text>
    {:else if item.type === 'line'}
      <line x1={item.x} y1={item.y} x2={item.x2} y2={item.y2} stroke={color} stroke-width={item.thickness} />
    {:else if item.type === 'circle'}
      <circle cx={item.x} cy={item.y} r={item.r} fill={item.filled ? color : 'white'} stroke={color} stroke-width="0.72" />
    {:else if item.type === 'path'}
      <path d={item.d} stroke={color} stroke-width={item.thickness} fill={item.filled ? color : 'none'} />
    {:else if item.type === 'image' && item.src !== failedImage}
      <image href={item.src} x={item.x} y={item.y} width={item.width} height={item.height}
        preserveAspectRatio="xMidYMid meet" on:error={() => failedImage = item.src} />
    {/if}
  {/each}
</svg>

<style>
  svg { display: block; width: 100%; background: white; }
  text { letter-spacing: normal; font-kerning: none; }
</style>
