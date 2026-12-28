// Original AzWeave artwork. Keep exported HTML self-contained, including on file://.
const mark = (blue, fold, shadow, teal) => `<path fill="${teal}" d="M128 223 305 163 345 217 93 304Z"/>
<path fill="${shadow}" d="M380 340 462 126H554L463 340Z"/>
<path fill="${fold}" d="M202 2H306L478 311 463 340H380Z"/>
<path fill="${blue}" d="M0 348 201 2H306L108 348ZM462 126H554L594 199 676 36H790L626 340H566Z"/>`

// Outlined type keeps the same metrics on GitHub and machines without Inter.
const type = `<path d="M0 100 38 0H65L103 100H77L71 81H31L25 100ZM38 61H64L51 23Z"/>
<path d="M106 26H168V42L134 81H170V100H105V84L139 45H106Z"/>
<path d="M165 0H191L207 65 224 0H246L263 65 279 0H305L277 100H251L235 40 219 100H193Z"/>
<path d="M376 69H325Q327 84 341 84 351 84 355 77H376Q370 102 340 102C316 102 302 86 302 63S317 24 340 24Q378 24 376 69ZM325 55H354Q352 42 340 42 328 42 325 55Z"/>
<path d="M382 49Q384 24 417 24 450 24 450 52V100H428V92Q420 102 404 102C388 102 379 93 379 80Q379 60 404 57L427 54V51Q427 42 416 42 406 42 405 49ZM427 68L412 71Q402 72 402 78 402 85 412 85 427 85 427 71Z"/>
<path d="M452 26H477L491 76 505 26H529L503 100H479Z"/>
<path transform="translate(226)" d="M376 69H325Q327 84 341 84 351 84 355 77H376Q370 102 340 102C316 102 302 86 302 63S317 24 340 24Q378 24 376 69ZM325 55H354Q352 42 340 42 328 42 325 55Z"/>`

const colors = ['#164BFF','#1034AE','#0A206D','#00B6A2']
const reverse = ['#88B9FF','#5083FF','#3265E6','#42DFCA']
const svg = (box, art) => `<svg xmlns="http://www.w3.org/2000/svg" viewBox="${box}" role="img" aria-label="AzWeave">
${art}
</svg>\n`

export const symbol = (dark=false) => svg('0 0 790 350',mark(...(dark ? reverse : colors)))
export const wordmark = (dark=false) => svg('0 0 895 122',
  `<g transform="translate(0 1) scale(.34)">${mark(...(dark ? reverse : colors))}</g>
<g transform="translate(292 10)" fill="${dark ? '#FFFFFF' : '#0B1630'}" fill-rule="evenodd">${type}</g>`)

// Widen the folds vertically and remove the small crossbar for the favicon.
export const appIcon = svg('0 0 64 64',`<rect width="64" height="64" rx="14" fill="#0B1940"/>
<path fill="#5E90FF" d="M27 49 35 26H42L34 49Z"/>
<path fill="#92BAFF" d="M17 15H25L35 46 34 49H27Z"/>
<path fill="#FFFFFF" d="M4 49 17 15H25L12 49Z"/>
<path fill="#41DFCC" d="M35 26H42L45 36 52 17H60L48 49H42Z"/>`)
export const embeddedMark = 'data:image/svg+xml,' + encodeURIComponent(symbol())
