(() => {
    'use strict';

    // Preset keys are part of saved profiles and Firebase rules. Artwork can change in place.
    const entries = Object.freeze({
        orbit: 'Орбиты',
        hills: 'Вершины',
        waves: 'Волны',
        aurora: 'Сияние',
        contours: 'Черемша',
        terrazzo: 'Сова на скакалке',
        ink: 'Тушь',
        garden: 'Очень необычно, зайка',
        eclipse: 'Затмение',
        fireflies: 'Светлячки',
        signal: 'Пингвин-нигилист',
        plain: 'Без рисунка'
    });

    const lights = [
        [149, 139, 2.3, 18, -22, 6, -4], [221, 96, 2, -24, -19, 8, -7],
        [252, 154, 3, 27, -34, 8, -6], [297, 112, 2.7, 23, 13, 7, -1],
        [330, 172, 2.5, -22, -23, 9, -5], [357, 73, 1.5, 15, -10, 7, -3],
        [387, 135, 3.8, 29, -25, 10, -9], [422, 103, 2, -19, -15, 7, -4],
        [450, 166, 2.7, 21, -29, 9, -2], [484, 70, 1.3, 14, 19, 8, -5],
        [523, 126, 3, 25, -23, 9, -8], [568, 178, 1.9, -21, -16, 8, -6]
    ];
    function firefly([x, y, radius, dx, dy, duration, delay], reflection = false) {
        const light = '<circle r="' + (radius * 5.2) + '" fill="url(#@lantern)"/>';
        const body = reflection
            ? '<path d="M-9-3H0L7 1H-5ZM-4 9H8L0 13H-7Z" fill="#ffe790"/>'
            : '<circle r="' + radius + '" fill="#fff6bd"/>';
        return `
            <g class="profile-cover-firefly" style="--cover-dx:${dx}px;--cover-dy:${dy}px;--cover-time:${duration}s;--cover-delay:${delay}s">
                <g transform="translate(${x} ${y})">
                    <g class="profile-cover-shimmer" style="--cover-time:${duration / 2}s;--cover-delay:${delay}s">
                        ${light}${body}
                    </g>
                </g>
            </g>`;
    }
    const fireflies = lights.map(light => firefly(light)).join('');
    // Mirror only the four lanterns nearest the water, with the same phase and a shorter vertical path.
    const reflections = lights.filter(([, y]) => y >= 150).map(light => firefly(light, true)).join('');

    function orbitLane({ rx, ry, opacity, color = '', period, phase, radius }) {
        const ellipse = `<ellipse cx="0" cy="0" rx="${rx}" ry="${ry}" fill="none" stroke="#d7c7fe" opacity="${opacity}"/>`;
        if (!color) return ellipse;
        // Rotating in the scaled coordinate system traces the ellipse. The inner
        // counter-rotation and reciprocal scale preserve the moon's round shape.
        return `<g class="profile-cover-orbit-lane" style="--cover-time:${period}s;--orbit-start:${phase}deg">
            ${ellipse}
            <g transform="scale(1 ${ry / rx})">
                <g class="profile-cover-orbit-turn">
                    <g transform="translate(${rx} 0)">
                        <g class="profile-cover-orbit-upright">
                            <g transform="scale(1 ${rx / ry})">
                                <circle r="${radius * 2.25}" fill="${color}" opacity=".16"/>
                                <circle class="profile-cover-satellite" r="${radius}" fill="${color}"/>
                                <circle cx="${-radius / 3}" cy="${-radius / 3}" r="${radius / 3}" fill="#fff5e8" opacity=".8"/>
                            </g>
                        </g>
                    </g>
                </g>
            </g>
        </g>`;
    }

    const orbitTracks = [
        { rx: 104, ry: 41, opacity: .7, color: '#ffde9e', period: 20, phase: 148, radius: 4.5 },
        { rx: 151, ry: 62, opacity: .44, color: '#b9d8ff', period: 32, phase: 316, radius: 5.1 },
        { rx: 208, ry: 88, opacity: .33, color: '#d6b5ff', period: 48, phase: 13, radius: 3.3 },
        { rx: 267, ry: 113, opacity: .21 }
    ].map(orbitLane).join('');

    const designs = {
        orbit: `
            <defs>
                <radialGradient id="@planet-halo">
                    <stop offset=".45" stop-color="#d3a0fb" stop-opacity="0"/>
                    <stop offset=".56" stop-color="#b381f2" stop-opacity=".24"/>
                    <stop offset="1" stop-color="#8e6cf0" stop-opacity="0"/>
                </radialGradient>
                <linearGradient id="@gas-light" gradientUnits="userSpaceOnUse" x1="277" y1="132" x2="438" y2="80">
                    <stop stop-color="#ffc485" stop-opacity="0"/>
                    <stop offset=".58" stop-color="#ffefc6" stop-opacity=".63"/>
                    <stop offset="1" stop-color="#ffdeac" stop-opacity="0"/>
                </linearGradient>
                <radialGradient id="@planet-night" cx=".23" cy=".2" r=".89">
                    <stop stop-color="#ffe4a8" stop-opacity=".16"/>
                    <stop offset=".48" stop-color="#ffac84" stop-opacity="0"/>
                    <stop offset=".9" stop-color="#2b0d48" stop-opacity=".39"/>
                    <stop offset="1" stop-color="#ac85e2" stop-opacity=".2"/>
                </radialGradient>
                <path id="@nova" d="M0-7Q.9-.6 6 0 .9.6 0 7-.9.6-6 0-1-.6 0-7Z"/>
                <clipPath id="@globe"><ellipse cx="358.5" cy="120.7" rx="82" ry="81"/></clipPath>
                <clipPath id="@far-side"><rect x="-320" y="-220" width="640" height="220"/></clipPath>
                <mask id="@orbit-shadow" maskUnits="userSpaceOnUse" x="-320" y="-220" width="640" height="440">
                    <rect x="-320" y="-220" width="640" height="440" fill="white"/>
                    <g clip-path="url(#@far-side)">
                        <ellipse transform="rotate(20)" rx="82.6" ry="81.2" fill="black"/>
                    </g>
                </mask>
            </defs>
            <rect width="720" height="240" fill="#160925"/>
            <image href="images/profile-covers/orbit-cel.webp" width="720" height="240"/>
            <path fill="none" stroke="#dc7eff" stroke-width="1.2" opacity=".22"
                d="M-9 68C66 12 52 108 165 17M544 196q29-15 76-5t114-54M575 72q46-36 81-27t74-51"/>
            <g fill="#e1cfff">
                <path stroke="#dbceff" stroke-width="2.6" stroke-linecap="round" opacity=".55"
                    d="M19 93h.1M71 133h.1M143 43h.1M105 69h.1M172 178h.1M241 40h.1M307 211h.1M468 184h.1M520 38h.1M626 92h.1M679 116h.1M554 202h.1M639 214h.1"/>
                <g class="profile-cover-shimmer" style="--cover-time:4s;--cover-delay:-5s;--cover-floor:.33">
                    <use href="#@nova" x="143" y="115"/><use href="#@nova" x="619" y="130"/>
                    <use href="#@nova" transform="translate(486 214) scale(.6)"/>
                </g>
                <g opacity=".7">
                    <use href="#@nova" transform="translate(72 32) scale(.57)"/>
                    <use href="#@nova" transform="translate(530 67) scale(.51)"/>
                    <use href="#@nova" transform="translate(246 205) scale(.68)"/>
                </g>
            </g>
            <circle class="profile-cover-shimmer" cx="358.5" cy="120.7" r="152" fill="url(#@planet-halo)" opacity=".55"
                style="--cover-floor:.25;--cover-ceiling:.83;--cover-time:13s;--cover-delay:-4s"/>
            <ellipse cx="358.5" cy="120.7" rx="82" ry="81" fill="url(#@planet-night)"/>
            <path d="M277 121a81 81 0 0 1 98-80" stroke="#ffedbd" fill="none" opacity=".78" stroke-width="2"/>
            <g clip-path="url(#@globe)" fill="none" stroke="url(#@gas-light)" stroke-linecap="round">
                <path class="profile-cover-flow" pathLength="100"
                    d="M274 141c37-23 53-13 83-36 27-21 53-24 82-14"
                    stroke-width="2.5" style="--cover-time:15s;--cover-delay:-2s"/>
                <path class="profile-cover-flow" pathLength="100" stroke-width="1.6"
                    d="M264 167c52-25 55-4 110-26 20-8 43-6 83-34" style="--cover-time:12s;--cover-delay:-8s"/>
            </g>
            <g transform="translate(358.5 120.7) rotate(-20)">
                <g mask="url(#@orbit-shadow)">
                    <g transform="scale(1.14)">
                        ${orbitTracks}
                    </g>
                </g>
            </g>`,
        hills: `
            <defs>
                <linearGradient id="@sky" x2="0" y2="1">
                    <stop stop-color="#384e72"/><stop offset=".55" stop-color="#e69a8b"/><stop offset="1" stop-color="#ffe1a3"/>
                </linearGradient>
                <linearGradient id="@slope" x2=".38" y2="1"><stop stop-color="#6a8b92"/><stop offset="1" stop-color="#2c405f"/></linearGradient>
                <radialGradient id="@sun-haze"><stop stop-color="#fff0c7" stop-opacity=".52"/><stop offset="1" stop-color="#fff0c7" stop-opacity="0"/></radialGradient>
                <linearGradient id="@lake" x2="0" y2="1">
                    <stop stop-color="#af9b93"/><stop offset="1" stop-color="#4f7381"/>
                </linearGradient>
                <path id="@pine" d="M0 0-5 10h2l-5 10h3l-6 11h22L5 20h3l-5-10h2Z"/>
            </defs>
            <rect width="720" height="240" fill="url(#@sky)"/>
            <ellipse class="profile-cover-shimmer" cx="462" cy="88" rx="154" ry="108" fill="url(#@sun-haze)"
                style="--cover-floor:.5;--cover-ceiling:.88;--cover-time:14s"/>
            <g class="profile-cover-float" style="--cover-dx:34px;--cover-dy:1px;--cover-time:24s;--cover-delay:-5s" opacity=".65" fill="#ffdbb0">
                <path d="M-56 79 27 69l32 4 25-8 43 2 39 8-61 1Zm488-5 40-7 28-1 35 6 54 3Z"/>
                <path d="M504 94l127-17 68 9 44-5v11l-121-3Z" opacity=".62"/>
            </g>
            <circle cx="462" cy="88" r="39" fill="#ffe0a4"/>
            <path d="M-18 152 75 86l98 58L249 75 358 167 449 138 542 109l204 46v85H-18Z" fill="#c99395"/>
            <path d="m-12 208 105-54 47 15L302 64l45-18 45 44 32 12 44 49 68-18 195 53v54H-12Z" fill="url(#@slope)"/>
            <path d="m347 46 45 44-31-10-15 8-16-14-28 7 15-24 30-11Z" fill="#f8d3b1" opacity=".9"/>
            <path d="m347 47-11 22 10 19 25 78-53-40-72 28 54-72 18-24Z" fill="#b6adb1" opacity=".34"/>
            <path fill="#f3c7b1" opacity=".22" d="m140 169 162-105-19 18-21 25-34 7-14 17Zm209-79 22 76 17-28 15-6-21-19Z"/>
            <path fill="#222f49" opacity=".43" d="m346 88 36 25 42-11-32-12-31-10Zm123 64 66-19-24 23 78 35Z"/>
            <path fill="#ffeac4" d="m302 81 15-24 30-11-18 17 2 10Zm44 7 15-8 32 10-25-3Z"/>
            <g class="profile-cover-float" fill="none" stroke="#efc1a8" stroke-linecap="round" opacity=".25"
                style="--cover-dx:-18px;--cover-dy:3px;--cover-time:19s;--cover-delay:-8s">
                <path d="M181 140c37 0 61-7 93-6m133 15c42-4 70-13 108-10" stroke-width="3"/>
                <path d="M132 153c55-1 97-7 146-7m79-17c51-8 100-11 143-9"/>
            </g>
            <path d="M-15 224l137-60 113 35 77-9 114-36 62 31 52-10 190 44v21H-15Z" fill="#263d43"/>
            <path fill="url(#@lake)" d="M224 200 488 196 535 212 183 227Z"/>
            <path class="profile-cover-shimmer" fill="#ffe0ab" style="--cover-floor:.34;--cover-time:7s"
                d="m389 198 66-2 34 2-36 1Zm17 6 30-2 47 1-59 2Zm17 5 31-2 22 2Z"/>
            <path d="m-5 237 126-36 69 11 113-7 146 10 72-25 210 30v20H-5Z" fill="#172f38"/>
            <g fill="#162e39">
                <use href="#@pine" x="31" y="202"/><use href="#@pine" x="58" y="194"/><use href="#@pine" x="80" y="181"/>
                <use href="#@pine" transform="translate(99 193) scale(.75)"/><use href="#@pine" transform="translate(116 188) scale(.61)"/>
                <use href="#@pine" x="617" y="180"/><use href="#@pine" transform="translate(639 162) scale(1.7)"/>
                <use href="#@pine" transform="translate(673 146) scale(2.4)"/><use href="#@pine" transform="translate(702 181) scale(1.35)"/>
            </g>
            <g fill="none" stroke="#f6bf9a" opacity=".48">
                <g class="profile-cover-float" style="--cover-dx:23px;--cover-dy:-3px;--cover-time:15s"><path d="M189 52h49m-49 8h22m318 6h70m-39 7h29M50 109h148M505 103h172"/></g>
                <path d="M384 201h26m-118 6 46-2" opacity=".46"/>
            </g>
            <g class="profile-cover-float" fill="none" stroke="#25354b" stroke-width="2.6" stroke-linecap="round"
                style="--cover-dx:38px;--cover-dy:-7px;--cover-time:17s;--cover-delay:-7s">
                <path d="M116 94q8-2 13 3 2-6 10-8m19-8q6-1 9 3 3-5 9-5m-38 27q6-1 9 3 2-4 7-5"/>
            </g>`,
        waves: `
            <defs>
                <linearGradient id="@sea-light" gradientUnits="userSpaceOnUse" x1="230" y1="168" x2="468" y2="123">
                    <stop stop-color="#9ceedf" stop-opacity="0"/>
                    <stop offset=".46" stop-color="#c0fce8" stop-opacity=".68"/>
                    <stop offset=".75" stop-color="#efffed"/>
                    <stop offset="1" stop-color="#a5efdb" stop-opacity=".14"/>
                </linearGradient>
            </defs>
            <rect width="720" height="240" fill="#092857"/>
            <image href="images/profile-covers/waves-detailed.webp" width="720" height="240"/>
            <g class="profile-cover-float" style="--cover-dx:34px;--cover-dy:-7px;--cover-time:18s;--cover-delay:-6s"
                fill="none" stroke="#61bee6" opacity=".34" stroke-linecap="round">
                <path d="M-50 71q95-17 194-7t107-5m227 22q57-18 134-13t98-19M106 78q38-1 67 5M524 81q64-9 79-6"/>
            </g>
            <g fill="#c6f4f4" opacity=".88">
                <path d="M97 46q10-2 17 4 1-7 14-9-9 4-13 14-9-8-18-9Zm31 17q8-1 12 3 2-6 10-7-8 4-9 10-5-4-13-6Z"/>
            </g>
            <g>
                <path class="profile-cover-flow" pathLength="100"
                    d="M477 177C423 184 380 163 362 144c-15-17-9-36 14-43 17-5 37 0 50 10"
                    fill="none" stroke="url(#@sea-light)" stroke-width="2.4" stroke-linecap="round"
                    style="--cover-time:8s;--cover-delay:-2s"/>
                <path class="profile-cover-flow" pathLength="100"
                    d="M83 165c75-23 124 25 214 33s138-44 232-27c27 5 58 11 89 17"
                    fill="none" stroke="#bcf7e5" stroke-width="1.6" stroke-linecap="round" opacity=".7"
                    style="--cover-time:12s;--cover-delay:-7s"/>
                <g class="profile-cover-float" style="--cover-dx:12px;--cover-dy:-9px;--cover-time:4.2s;--cover-delay:-2s">
                    <g class="profile-cover-shimmer" fill="#d6fdec" opacity=".55"
                        style="--cover-floor:.12;--cover-ceiling:.85;--cover-time:2.1s;--cover-delay:-.6s">
                        <path d="M354 54q6-3 10 2-6 2-10-2Zm78 24q5 0 8 6-6-1-8-6Zm21 31q4 1 5 6-4-2-5-6Z"/>
                        <circle cx="326" cy="68" r="1.2"/><circle cx="410" cy="68" r="1.6"/><circle cx="463" cy="100" r="1.2"/>
                    </g>
                </g>
            </g>
            <g class="profile-cover-spray" fill="#ecfff4" style="--cover-time:4.7s;--cover-delay:-.9s">
                <path d="M358 52q5-4 9 2-6 0-9-2Zm45 7q6-2 9 4-4 0-9-4Zm39 20q4-1 6 4-4 0-6-4Z"/>
                <circle cx="376" cy="47" r="1.85"/><circle cx="428" cy="67" r="1.6"/>
            </g>
            <g class="profile-cover-spray" fill="#befaff" style="--cover-time:3.9s;--cover-delay:-3s">
                <path d="M287 68q5-6 11-2-9 0-11 2Zm45-12q3-4 7-1-3 3-7 1Zm122 40q3-1 6 3-3 2-6-3Z"/>
                <circle cx="268" cy="75" r="1.6"/><circle cx="343" cy="52" r="1.8"/>
            </g>
            <g transform="translate(0 22)">
                <g class="profile-cover-swell" style="--cover-time:6s;--cover-delay:-2.2s">
                    <path fill="#072356" d="M-36 191C61 164 152 225 282 214c130-11 199-44 285-27s123 32 195 7v64H-36Z"/>
                    <path fill="#093b79" d="M-36 196c151-45 236 84 483-6-222 104-330-11-483 31ZM351 218c126-33 155-43 267-17 69 16 117 2 148-5v21c-128 36-189-63-415 1Z"/>
                    <path fill="#0789b5" opacity=".89" d="M-35 198c65-25 145 12 189 15-89-6-137-33-189-3ZM311 222c102-11 176-57 277-28-102-18-161 24-277 28Z"/>
                    <path d="M-30 215c127-23 181 40 315 13m244-26c52-6 129 44 227 9" fill="none" stroke="#13a2cc" stroke-width="1.6"/>
                    <path class="profile-cover-flow" pathLength="100" d="M337 218c104-17 150-47 247-25" stroke="#92fcea" stroke-width="2.6"
                        fill="none" stroke-linecap="round" style="--cover-time:9s;--cover-delay:-4s"/>
                </g>
            </g>`,
        aurora: `
            <defs>
                <linearGradient id="@mint" gradientUnits="userSpaceOnUse" x1="70" y1="176" x2="458" y2="27">
                    <stop stop-color="#43e2b1" stop-opacity="0"/>
                    <stop offset=".55" stop-color="#88ffc0" stop-opacity=".24"/>
                    <stop offset=".8" stop-color="#cbffe2" stop-opacity=".59"/>
                    <stop offset="1" stop-color="#67eabb" stop-opacity="0"/>
                </linearGradient>
                <linearGradient id="@violet" gradientUnits="userSpaceOnUse" x1="154" y1="126" x2="642" y2="71">
                    <stop stop-color="#8eaeff" stop-opacity="0"/>
                    <stop offset=".26" stop-color="#bd9ffc" stop-opacity=".53"/>
                    <stop offset=".6" stop-color="#85eafb" stop-opacity=".15"/>
                    <stop offset=".85" stop-color="#e3c6ff" stop-opacity=".54"/>
                    <stop offset="1" stop-color="#b1a2ff" stop-opacity="0"/>
                </linearGradient>
                <linearGradient id="@reflection">
                    <stop stop-color="#69e1bc" stop-opacity="0"/>
                    <stop offset=".55" stop-color="#bbffcf" stop-opacity=".63"/>
                    <stop offset="1" stop-color="#97acf9" stop-opacity="0"/>
                </linearGradient>
                <linearGradient id="@rays" x2=".28" y2="1">
                    <stop stop-color="#b3ddff" stop-opacity="0"/>
                    <stop offset=".68" stop-color="#a4ffe9" stop-opacity=".22"/>
                    <stop offset="1" stop-color="#b6ffda" stop-opacity=".68"/>
                </linearGradient>
                <path id="@polar-star" d="M0-5.8.8-.9 6 0 .8.8 0 5.8-.9.8-6 0-.9-.9Z"/>
            </defs>
            <rect width="720" height="240" fill="#0e254a"/>
            <image href="images/profile-covers/aurora-cel.webp" width="720" height="240"/>
            <g class="profile-cover-shimmer" style="--cover-floor:.38;--cover-ceiling:.92;--cover-time:4s;--cover-delay:-2.5s" fill="#e1fff7">
                <use href="#@polar-star" x="152" y="46"/><use href="#@polar-star" transform="translate(592 148) scale(.8)"/>
                <use href="#@polar-star" transform="translate(288 27) scale(.65)"/>
                <path stroke="#e1fff7" stroke-width="2.5" stroke-linecap="round"
                    d="M105 34h.1M130 57h.1M219 18h.1M313 34h.1M504 142h.1M546 164h.1M639 132h.1M689 118h.1"/>
            </g>
            <g class="profile-cover-veil" style="--cover-dx:-9px;--cover-dy:0px;--cover-skew:-3deg;--cover-time:11s;--cover-delay:-6s">
                <path fill="url(#@rays)" d="M179 164q114-43 112-132 7 78-112 132Zm58-12q93-41 90-108 11 62-90 108Zm77-20q72-78 64-151 30 88-64 151Zm17-14q96-60 73-135 35 71-73 135Zm48-15q73-52 57-121 28 64-57 121Z"/>
            </g>
            <g class="profile-cover-veil" style="--cover-dx:-7px;--cover-dy:4px;--cover-skew:-2deg;--cover-time:12s;--cover-delay:-4s">
                <g class="profile-cover-shimmer" opacity=".54" style="--cover-floor:.23;--cover-ceiling:.82;--cover-time:6.5s">
                    <path fill="url(#@mint)" d="M64 178c69-23 129-11 194-27 43-10 61-29 104-43 55-18 96-62 99-124
                        14 65-29 105-81 123-42 14-60 31-104 46-64 21-143 8-212 25Z"/>
                    <path d="M120 166c69-14 99-7 148-23s70-33 99-40c42-13 72-39 84-63"
                        fill="none" stroke="url(#@mint)" stroke-width="1.5" stroke-linecap="round"/>
                </g>
            </g>
            <g class="profile-cover-veil" style="--cover-dx:10px;--cover-dy:-5px;--cover-skew:2deg;--cover-time:17s;--cover-delay:-9s">
                <path fill="url(#@violet)" opacity=".69" d="M135 137c64-37 114-42 204-33 80 8 110 30 170 17
                    51-11 113-34 136-67-17 36-83 62-135 73-61 14-94-10-170-18-100-10-145-1-205 28Z"/>
                <path class="profile-cover-flow" pathLength="100" d="M148 131c71-34 135-39 217-22s102 23 151 13 106-33 133-66"
                    fill="none" stroke="#e2d1ff" stroke-width="1.7" stroke-linecap="round" opacity=".65"
                    style="--cover-time:15s;--cover-delay:-4s"/>
            </g>
            <g class="profile-cover-float" style="--cover-dx:19px;--cover-dy:0px;--cover-time:9s;--cover-delay:-5s">
                <path class="profile-cover-shimmer" fill="url(#@reflection)" opacity=".43"
                    d="M229 212l138-2 124 2-135 2Zm40 7 104-2 96 1-107 3Zm54 6 48-1 35 1-48 1Z"
                    style="--cover-floor:.23;--cover-ceiling:.9;--cover-time:5s;--cover-delay:-1s"/>
            </g>
            <path fill="#071436" d="m-20 177 32 8 59 11 63 17 46 3-60 4 18 2-94 6 91 2-26 10H-20Zm740 9-91 19-40 6 75 4-107 8 23 3-43 14h183Z"/>
            <g class="profile-cover-shimmer" fill="#63b2e8" style="--cover-time:6s;--cover-ceiling:.68;--cover-floor:.22">
                <path d="m116 220 144-1-73 2Zm96 12 128-1-56 2Zm218-7 61-1 83 1-101 2Zm17-8 129-2-43 3Z"/>
            </g>`,
        contours: `
            <defs>
                <image id="@hare" href="images/profile-covers/cheremsha.webp" width="627" height="627"/>
                <clipPath id="@ear-left"><path d="M90 0H212V180H90Z"/></clipPath>
                <clipPath id="@ear-right"><path d="M222 0H350V166H222Z"/></clipPath>
                <clipPath id="@mane"><path d="M0 0H89V153L149 151 172 158 187 154 201 163 203 107H230L230 155 246 145 259 144 270 138 283 142 349 124V0H627V627H0Z"/></clipPath>
                <g id="@seed" stroke-linecap="round">
                    <path stroke="#fffde0" fill="none" stroke-width="1.15" d="M0 0l-7-2m7 2-5-5m5 5-2-7m2 7 2-7m-2 7 5-5M0 0l7-2M0 0q1 7-6 13"/>
                    <path stroke="#865023" stroke-width="1.6" d="M-6 13l-2 2"/>
                </g>
            </defs>
            <image href="images/profile-covers/cheremsha-field.webp" width="720" height="240"/>
            <ellipse cx="371" cy="210" rx="98" ry="7" fill="#6a4e19" opacity=".28"/>
            <ellipse cx="360" cy="211" rx="68" ry="4" fill="#573e1e" opacity=".5"/>
            <g transform="translate(268 9) scale(.343)">
                <g class="profile-cover-ear" style="transform-origin:181px 163px">
                    <use href="#@hare" clip-path="url(#@ear-left)"/>
                </g>
                <g class="profile-cover-ear" style="transform-origin:252px 152px;--cover-delay:-.22s;--ear-angle:7deg">
                    <use href="#@hare" clip-path="url(#@ear-right)"/>
                </g>
                <use href="#@hare" clip-path="url(#@mane)"/>
            </g>
            <g class="profile-cover-seeds">
                <use href="#@seed" transform="translate(82 137) rotate(23)"/>
                <use href="#@seed" transform="translate(452 80) rotate(-19) scale(.65)"/>
                <use href="#@seed" transform="translate(220 46) rotate(40) scale(.56)"/>
            </g>
            <g class="profile-cover-seeds" style="--cover-delay:-6.3s">
                <use href="#@seed" transform="translate(490 154) rotate(35) scale(.72)"/>
                <use href="#@seed" transform="translate(161 104) rotate(-20) scale(.8)"/>
                <use href="#@seed" transform="translate(21 191) rotate(40) scale(1.3)"/>
            </g>`,
        terrazzo: `
            <defs>
                <path id="@rope" d="M-92 0C-109 141 109 141 92 0" fill="none" stroke-linecap="round"/>
                <g id="@cord"><use href="#@rope" stroke="#521436" stroke-width="6"/><use href="#@rope" stroke="#ff478a" stroke-width="3.5"/></g>
                <path id="@star" d="M0-10Q1-1 9 0 1 1 0 10-1 1-9 0-1-1 0-10" fill="#fff9c6"/>
            </defs>
            <image href="images/profile-covers/owl-moon.webp" width="720" height="240"/>
            <g class="profile-cover-shimmer" style="--cover-time:2.1s;--cover-floor:.05">
                <use href="#@star" x="242" y="19"/><use href="#@star" x="504" y="72"/>
                <use href="#@star" transform="translate(179 123) scale(.7)"/>
            </g>
            <ellipse class="profile-cover-shadow" cx="360" cy="213" rx="58" ry="7" fill="#43165d"/>
            <g transform="translate(360 135)">
                <g class="profile-cover-jump">
                    <g class="profile-cover-rope"><use href="#@cord"/></g>
                    <image href="images/profile-covers/owl.webp" x="-103" y="-101" width="202" height="202"/>
                    <g class="profile-cover-rope profile-cover-front"><use href="#@cord"/></g>
                </g>
            </g>`,
        ink: `
            <defs>
                <linearGradient id="@wash-paper" x2="1" y2=".8">
                    <stop stop-color="#fff3dc"/><stop offset=".48" stop-color="#efdbca"/><stop offset="1" stop-color="#cfbace"/>
                </linearGradient>
                <linearGradient id="@ink-body" x1=".07" y1="1" x2=".9" y2="0">
                    <stop stop-color="#44324f"/><stop offset=".44" stop-color="#251a36"/><stop offset="1" stop-color="#684666"/>
                </linearGradient>
                <linearGradient id="@ink-day" x2=".2" y2="1">
                    <stop stop-color="#f8a374"/><stop offset="1" stop-color="#cd5455"/>
                </linearGradient>
                <path id="@ink-gesture" d="M-20 188c89 12 151-5 222-67 54-47 102-82 151-60 39 17 44 50 9 81
                    -23 20-32 34-12 41 32 12 72-22 99-45 49-42 81-57 131-41 45 14 97 12 161-27
                    -57 61-113 80-171 63-26-8-58 7-93 37-44 38-104 65-158 46-40-14-42-47-11-79
                    25-25 52-43 33-54-30-19-73 19-112 52-70 60-142 104-249 76Z"/>
                <clipPath id="@ink-edge"><use href="#@ink-gesture"/></clipPath>
            </defs>
            <rect width="720" height="240" fill="url(#@wash-paper)"/>
            <circle cx="446" cy="91" r="54" fill="url(#@ink-day)" opacity=".91"/>
            <circle cx="446" cy="91" r="65" fill="none" stroke="#aa797b" stroke-width="1" opacity=".52"/>
            <path d="M-10 172c103 24 177-64 236-93 50-24 118-55 172-16 25 18 15 47 51 44
                48-3 67-72 131-61 37 6 82 27 152 3-47 41-96 38-136 30-50-10-74 63-142 77
                -63 13-69-66-122-67-51-1-73 36-120 66-79 51-142 73-222 43Z" fill="#aa839b" opacity=".43"/>
            <path fill="#86657a" opacity=".27"
                d="M-8 148Q77 156 185 87 83 165-8 163ZM368 212c66 6 122-71 171-69-54 14-99 81-171 69Z"/>
            <g fill="none" stroke="#996568" opacity=".6">
                <path d="M375 99a73 73 0 0 1 124-61m11 10a72 72 0 0 1 8 74"/>
                <path d="M368 85q3-55 62-70m23 2q34 3 49 18" stroke-width="2.2"/>
            </g>
            <g fill="#fce4bb" opacity=".87">
                <path d="M401 63h64l-16 2h-52Zm39 19 41-4h52l-26 4Zm-57 28 82-2h49l-49 4Z"/>
            </g>
            <use href="#@ink-gesture" fill="url(#@ink-body)"/>
            <g clip-path="url(#@ink-edge)">
                <path class="profile-cover-ink-spread" pathLength="100" d="M-28 200c107 23 187-34 251-89 63-54 111-55 132-30
                    21 25-31 56-33 91-2 52 80 31 145-24 44-38 74-45 111-31 52 19 106-13 160-48"
                    fill="none" stroke="#21182f" stroke-width="43" stroke-linecap="round" style="--cover-delay:-5s"/>
                <g fill="none" stroke-linecap="round">
                    <path d="M-5 201c87 17 168-36 224-85 56-51 100-67 127-48m19 31c-2 28-37 42-47 66
                        -18 46 57 53 105 18m30-27c42-37 76-60 111-49 54 17 96 2 159-28" stroke="#d6b6c7" stroke-width="1.8" opacity=".55"/>
                    <path d="M205 136c59-64 112-78 137-59 22 16-15 36-32 59m24 60c33 22 91-7 120-36
                        54-52 84-45 126-33" stroke="#a383ac" stroke-width="1.1" opacity=".76"/>
                    <path d="M38 223c73-3 95-16 138-39m211 19c19-9 35-18 55-37m154-45c28 5 68-9 96-23"
                        stroke="#d0ace1" opacity=".49"/>
                </g>
            </g>
            <g fill="none" stroke="#473249" stroke-linecap="round">
                <path d="M-18 218c99 20 154-13 232-62M31 228c47-2 91-11 170-59m80-12q-19 59 41 65m198-84q40-5 72 5t96-17" opacity=".77"/>
                <path d="M18 234q63-4 108-22m99-121q26-25 46-30m13 94q-16 51 24 61m147-21q44-43 73-43M617 152q35 3 92-37" opacity=".47" stroke-width="2"/>
                <path class="profile-cover-ink-spread" stroke="#905641" stroke-width="2.4" pathLength="100" style="--cover-delay:-7s"
                    d="M-22 159C102 155 206 39 301 44c77 3 116 40 77 94-13 18-21 31-3 32 43 2 105-110 179-87 45 14 87 25 182-41"/>
            </g>
            <g fill="#4e3c57" opacity=".8">
                <path d="M177 89q-9 1-6-4 6-5 10-3 3 4-4 7Zm110-40q-2-5 4-7 8 1 4 5-3 2-8 2Zm98 130q11 0 8 4-7 6-12 1-1-3 4-5Zm207-34q0-5 6-6 5 3 2 6-4 3-8 0Z"/>
                <circle cx="150" cy="100" r="2"/><circle cx="189" cy="80" r="1.5"/><circle cx="300" cy="35" r="2.4"/>
                <circle cx="376" cy="177" r="1.9"/><circle cx="584" cy="151" r="2.2"/><circle cx="616" cy="145" r="1.4"/>
            </g>
            <path fill="#a75236" opacity=".8" d="M114 131c12-12 21-10 15-3-7 6-16 9-15 3Zm142 57q1-8 9-10 5 4-9 10Zm261-18c13-9 23-5 12 0q-9 5-12 0Zm54-116q-10-12 7-10 8 4-7 10Z"/>
            <path fill="#432b42" opacity=".86" d="M158 92q-10 0 1-8 8-2 5 4ZM305 34q-3-6 12-10 3 3-12 10Zm111 163q-1-3 6-5 8 1 0 4Zm186-27q-1-10 15-12-10 15-15 12Z"/>`,
        garden: `
            <defs>
                <radialGradient id="@halo">
                    <stop stop-color="#fffdd5" stop-opacity=".85"/>
                    <stop offset="1" stop-color="#ffe8ff" stop-opacity="0"/>
                </radialGradient>
                <radialGradient id="@blush">
                    <stop stop-color="#ff467b" stop-opacity=".56"/>
                    <stop offset="1" stop-color="#ff558c" stop-opacity="0"/>
                </radialGradient>
                <g id="@spark">
                    <circle r="19" fill="url(#@halo)"/>
                    <path fill="#fffef0" d="M0-19C1-2 2-1 16 0 2 1 1 2 0 19-1 2-2 1-16 0-2-1-1-2 0-19Z"/>
                </g>
                <g id="@lid">
                    <path fill="#ffece6" d="M1250 316Q1292 232 1375 236C1452 229 1478 287 1483 327L1461 402Q1370 398 1327 405L1250 350Z"/>
                    <path fill="#10103a" d="M1295 345Q1383 391 1469 344Q1400 408 1295 345Z"/>
                    <path fill="#10103a" d="M1332 361q-19 1-34-4 14 14 48 15Z"/>
                </g>
            </defs>
            <image href="images/profile-covers/unusual-bunny.webp" width="720" height="240"/>
            <g class="profile-cover-shimmer" style="--cover-floor:.03;--cover-ceiling:.7;--cover-time:2.9s">
                <ellipse cx="457" cy="142" rx="33" ry="13" fill="url(#@blush)"/>
                <ellipse cx="567" cy="142" rx="33" ry="13" fill="url(#@blush)"/>
            </g>
            <g class="profile-cover-twinkle">
                <use href="#@spark" transform="translate(51 32) scale(1.45)"/>
                <use href="#@spark" transform="translate(286 205) scale(1.75)"/>
                <use href="#@spark" transform="translate(655 191) scale(.8)"/>
            </g>
            <g class="profile-cover-twinkle" style="--cover-delay:-2.1s">
                <use href="#@spark" transform="translate(32 155) scale(1.2)"/>
                <use href="#@spark" transform="translate(239 17) scale(1.2)"/>
                <use href="#@spark" transform="translate(363 169) scale(.74)"/>
                <use href="#@spark" transform="translate(700 32) scale(1.5)"/>
            </g>
            <g class="profile-cover-catchlight">
                <use href="#@spark" transform="translate(469 95) scale(.82)"/>
                <use href="#@spark" transform="translate(554 95) scale(.82)"/>
            </g>
            <g class="profile-cover-blink" transform="scale(.331492)">
                <use href="#@lid"/>
                <use href="#@lid" transform="translate(3092 0) scale(-1 1)"/>
            </g>`,
        fireflies: `
            <defs>
                <linearGradient id="@wood" x2="0" y2="1">
                    <stop stop-color="#111938"/><stop offset=".47" stop-color="#195362"/><stop offset="1" stop-color="#74b386"/>
                </linearGradient>
                <linearGradient id="@water" x2="0" y2="1">
                    <stop stop-color="#205456"/><stop offset=".5" stop-color="#0d3641"/><stop offset="1" stop-color="#0a1c30"/>
                </linearGradient>
                <radialGradient id="@haze">
                    <stop stop-color="#bcdb8c" stop-opacity=".6"/><stop offset="1" stop-color="#96dcad" stop-opacity="0"/>
                </radialGradient>
                <radialGradient id="@lantern">
                    <stop stop-color="#fffaa7"/><stop offset=".34" stop-color="#ffdf61" stop-opacity=".5"/>
                    <stop offset="1" stop-color="#f8e849" stop-opacity="0"/>
                </radialGradient>
                <path id="@fir" d="M0-51-6-34h3l-8 13h5L-16-5h12v8h8v-8h12L6-21h5L3-34h3Z"/>
                <g id="@grove">
                    <use href="#@fir" transform="translate(0 3) scale(.8)"/>
                    <use href="#@fir" x="14"/>
                    <use href="#@fir" transform="translate(29 0) scale(.71)"/>
                    <use href="#@fir" transform="translate(45 0) scale(1.34)"/>
                    <use href="#@fir" transform="translate(61 2) scale(.83)"/>
                </g>
                <g id="@willow">
                    <path d="M0 0Q54 8 99 32 41 13 0 0Z"/>
                    <path d="M14 4q16 4 22 34Q22 32 14 4Zm18 5q16-10 42 1-27 8-42-1Zm10 5q20 4 22 31-20-11-22-31Zm23 8q18 5 19 24-16-5-19-24Zm16 5q20-6 34 8-23 4-34-8Z"/>
                </g>
                <path id="@reed" d="M0 0q1-35-14-61 18 18 20 47Q19-52 36-49 14-21 12 0ZM2-6q-18-20-39-21Q-9-33 2-6Z"/>
            </defs>
            <rect width="720" height="240" fill="url(#@wood)"/>
            <ellipse cx="371" cy="127" rx="274" ry="138" fill="url(#@haze)"/>
            <circle cx="326" cy="58" r="52" fill="url(#@haze)" opacity=".74"/>
            <path fill="#fff5c3" d="M325 40a18 18 0 1 0 18 21 17 17 0 0 1-18-21Z"/>
            <path d="M192 55h.1M254 34h.1M288 71h.1M364 40h.1M410 67h.1M459 38h.1M502 50h.1M339 20h.1"
                stroke="#d4ecc1" stroke-width="2.1" stroke-linecap="round"/>
            <path d="M0 149 140 86l77 40 56-23 53 24 93-47 51 24 48-16 101 29 101-26v94H0Z" fill="#326264"/>
            <path d="m0 154 151-50 67 33 46-13 81 18 78-32 84 19 101-31 112 18v70H0Z" fill="#254e51"/>
            <g fill="#183f45">
                <use href="#@grove" transform="translate(112 157) scale(1.6)"/>
                <use href="#@grove" transform="translate(209 152) scale(1.1 .85)"/>
                <use href="#@grove" transform="translate(277 158) scale(.76 .54)"/>
                <use href="#@grove" transform="translate(531 158) scale(-1.06 .8)"/>
                <use href="#@grove" transform="translate(627 155) scale(-1.65 1.62)"/>
                <path d="M72 142q83-19 201 1t265-10q52-3 124 6v38H72Z"/>
            </g>
            <path d="M-15 177q172-26 329-14t421-12v99H-15Z" fill="url(#@water)"/>
            <ellipse cx="333" cy="172" rx="124" ry="62" fill="url(#@haze)" opacity=".42"/>
            <g class="profile-cover-float" style="--cover-dx:12px;--cover-dy:1px;--cover-delay:-5s;--cover-time:8s">
                <path d="M207 187h44m9 17h99m-129 9h95m63-26h55m47 23h56m-196 19h76m59-39h106m-450-20h60"
                    fill="none" stroke="#76c397" stroke-width="2" opacity=".39"/>
                <path d="M298 173h79l-42 2Zm-25 9 53-2 26 1-29 3Zm32 10 60-2-26 4Zm97 19 41-1-26 3Z" fill="#d2e7a0" opacity=".7"/>
            </g>
            <g opacity=".48" transform="translate(0 240) scale(1 -.25)">${reflections}</g>
            <g fill="#102b37">
                <path d="M3 0h38l27 121 34 52 69 14-171 31Zm677 0h50v199l-184-17 103-45Z"/>
                <path d="M76 0h20c-5 58 16 117 24 167l33 12-65 1C111 140 75 54 76 0Zm537 0h16c-7 85-22 108 1 176l-47-1C633 145 587 65 613 0Z"/>
                <use href="#@willow" transform="translate(79 45) rotate(12)"/>
                <use href="#@willow" transform="translate(623 80) scale(-1 1)"/>
                <use href="#@willow" transform="translate(220 -30) rotate(23) scale(.7)"/>
            </g>
            <g fill="#091e2c">
                <path d="M0-4h209l39 17-64 4-20 15-74-5-27 19-33 1Zm720 0H453l19 13 58 8 17 14 62-6 54 44 57-10Z"/>
                <use href="#@willow" transform="translate(132 3) rotate(-8)"/>
                <use href="#@willow" transform="translate(615 6) scale(-1.4 1.4)"/>
                <path d="M0 0h61Q37 139 95 213q78-5 124 27H0Zm720 0h-54Q650 103 648 193q-33 24-119 47h191Z"/>
                <use href="#@reed" x="97" y="221"/><use href="#@reed" transform="translate(161 235) scale(.84)"/>
                <use href="#@reed" transform="translate(202 243) scale(-.55 .55)"/>
                <use href="#@reed" transform="translate(610 231) scale(-1.36 1.36)"/>
                <use href="#@reed" transform="translate(556 242) scale(.69)"/>
            </g>
            <path d="M234 78h.1M313 92h.1M445 51h.1M496 89h.1M305 156h.1M536 150h.1M104 162h.1M402 191h.1M289 133h.1"
                stroke="#edec91" stroke-width="3" stroke-linecap="round" opacity=".7"/>
            ${fireflies}`,
        signal: `
            <defs>
                <g id="@tracks" fill="#455994">
                    <path d="M-4 0q-2-4 0-4l6 1q2 3-6 3Zm-17 9q-2-3 3-4l4 1q1 3-7 3Z"/>
                </g>
                <clipPath id="@trail"><path d="M240 191h136v49H240Z"/></clipPath>
                <linearGradient id="@shadow" x2="1" y2="1">
                    <stop stop-color="#293571" stop-opacity=".85"/><stop offset="1" stop-color="#737fcc" stop-opacity="0"/>
                </linearGradient>
            </defs>
            <image href="images/profile-covers/penguin-mountain.webp" width="720" height="240"/>
            <g clip-path="url(#@trail)" opacity=".57">
                <g class="profile-cover-tracks">
                    <use href="#@tracks" x="374" y="184"/><use href="#@tracks" x="363" y="202"/>
                    <use href="#@tracks" x="352" y="220"/><use href="#@tracks" x="341" y="238"/>
                </g>
            </g>
            <path d="M346 189l25 1 122 42-49 2Z" fill="url(#@shadow)"/>
            <ellipse cx="360" cy="190" rx="19" ry="3" fill="#37487c" opacity=".48"/>
            <g class="profile-cover-walk">
                <image href="images/profile-covers/penguin.webp" x="313" y="95" width="100" height="100"/>
            </g>
            <g stroke="#fff" stroke-linecap="round" fill="none">
                <path class="profile-cover-wind" d="M78 123l21-2m6 0 4-1m212-42 9-1m107 43 26-3m79 9 17-2M101 172l83-3m259 16 24-1m33-21 77-3" stroke-width="1.5"/>
                <path class="profile-cover-wind" style="--cover-delay:-2.7s;--cover-time:5.7s" d="M81 93l4-1m51 24 10-1m53 13 6-1m68-65 9-2m53 43 11-2m84 5 9-1m33-44 4-1m71 64 7-1m-392 80 38-1m193-16 50-2m64 14 46-2" stroke-width="2"/>
            </g>`,
        eclipse: `
            <defs>
                <linearGradient id="@eclipse-night" x2="1" y2=".76">
                    <stop stop-color="#0c1128"/>
                    <stop offset=".54" stop-color="#361938"/>
                    <stop offset="1" stop-color="#19102e"/>
                </linearGradient>
                <radialGradient id="@eclipse-air">
                    <stop stop-color="#f5a578" stop-opacity=".26"/>
                    <stop offset=".55" stop-color="#bd6c83" stop-opacity=".20"/>
                    <stop offset="1" stop-color="#995e87" stop-opacity="0"/>
                </radialGradient>
                <linearGradient id="@eclipse-sun" x1=".17" y1="0" x2=".79" y2="1">
                    <stop stop-color="#fff4d6"/>
                    <stop offset=".32" stop-color="#f8cf8a"/>
                    <stop offset=".74" stop-color="#eb925a"/>
                    <stop offset="1" stop-color="#da685e"/>
                </linearGradient>
                <radialGradient id="@eclipse-moon-ink" cx=".62" cy=".34" r=".72">
                    <stop stop-color="#221528"/>
                    <stop offset="1" stop-color="#100e22"/>
                </radialGradient>
                <linearGradient id="@eclipse-plume-ink" gradientUnits="userSpaceOnUse" x1="-240" y1="32" x2="-51" y2="-13">
                    <stop stop-color="#985e9d" stop-opacity="0"/>
                    <stop offset=".37" stop-color="#b871a9" stop-opacity=".39"/>
                    <stop offset=".70" stop-color="#dc867e" stop-opacity=".74"/>
                    <stop offset="1" stop-color="#fac28a" stop-opacity=".91"/>
                </linearGradient>
                <linearGradient id="@eclipse-thread-ink" gradientUnits="userSpaceOnUse" x1="-240" y1="32" x2="-48" y2="15">
                    <stop stop-color="#c189bb" stop-opacity="0"/>
                    <stop offset=".40" stop-color="#dea5b9" stop-opacity=".53"/>
                    <stop offset="1" stop-color="#ffe7ba" stop-opacity=".86"/>
                </linearGradient>
                <path id="@eclipse-plume" d="M-44-30c-35-27-73-15-111 2-33 15-63 30-108 19
                    36 24 74 13 108-1 29-11 54-12 79 0-29-3-56 8-84 23-28 15-52 21-82 20
                    49 16 80-10 118-18 24-5 48-4 76 8l17-25Z"/>
                <path id="@eclipse-threads" d="M-248-5c62 19 98-43 151-38 22 2 39 11 52 19
                    M-228 28c49 2 83-48 135-37 15 3 29 12 39 19
                    M-189 35c55-30 91-26 141-10m-80-66c30-14 64-6 90 14"/>
                <radialGradient id="@limb">
                    <stop stop-color="#ffefe0" stop-opacity="0"/>
                    <stop offset=".52" stop-color="#ffd492" stop-opacity=".14"/>
                    <stop offset=".67" stop-color="#ffcc84" stop-opacity=".54"/>
                    <stop offset=".74" stop-color="#ff8f5c" stop-opacity=".24"/>
                    <stop offset="1" stop-color="#ff705b" stop-opacity="0"/>
                </radialGradient>
                <path id="@rays" d="M-4-55 1-97 3-56ZM9-55 24-89 16-53ZM-22-47-39-85-16-53ZM-30-45-57-79-35-43Z"/>
                <clipPath id="@moon-portrait"><circle r="59.5"/></clipPath>
            </defs>
            <rect width="720" height="240" fill="url(#@eclipse-night)"/>
            <g transform="translate(360 120)" style="--eclipse-cycle:21s;--eclipse-phase:-5s">
                <ellipse class="profile-cover-shimmer" rx="214" ry="116" fill="url(#@eclipse-air)" opacity=".73"
                    style="--cover-floor:.56;--cover-ceiling:1;--cover-time:12s;--cover-delay:-4s"/>
                <g fill="none" stroke="#c89ab9" stroke-width=".85" opacity=".24">
                    <path d="M-258 64c57-17 119-51 190-79m154-26c66-20 101-19 152-12
                        M-208 90c50-13 123-52 154-70m125-42c65-22 106-25 154-19"/>
                </g>
                <circle r="91" fill="url(#@limb)"/>
                <g class="profile-cover-eclipse-corona">
                    <g fill="#f3a476" opacity=".21">
                        <use href="#@rays" transform="rotate(-16)"/>
                        <use href="#@rays" transform="rotate(45) scale(1 1.06)"/>
                        <use href="#@rays" transform="rotate(168)"/>
                        <use href="#@rays" transform="rotate(223) scale(1 1.05)"/>
                    </g>
                    <use href="#@eclipse-plume" transform="rotate(-13) scale(1.04 .96)" fill="url(#@eclipse-plume-ink)"/>
                    <use href="#@eclipse-plume" transform="rotate(159) scale(.87 1.03)" fill="url(#@eclipse-plume-ink)"/>
                    <use href="#@eclipse-plume" transform="rotate(57) scale(.42 .75)" fill="url(#@eclipse-plume-ink)" opacity=".56"/>
                    <use href="#@eclipse-plume" transform="rotate(-118) scale(.42 .9)" fill="url(#@eclipse-plume-ink)" opacity=".39"/>
                    <g fill="none" stroke="url(#@eclipse-thread-ink)" stroke-linecap="round" stroke-width="1.2">
                        <use href="#@eclipse-threads" transform="rotate(-13) scale(1.04 .96)"/>
                        <use href="#@eclipse-threads" transform="rotate(159) scale(.87 1.03)"/>
                    </g>
                </g>
                <g fill="#dfb6cf" opacity=".64">
                    <circle cx="-188" cy="-63" r="1.2"/><circle cx="-153" cy="68" r="1.25"/>
                    <circle cx="-225" cy="11" r=".95"/><circle cx="-114" cy="-48" r="1.55"/>
                    <circle cx="-59" cy="-81" r=".8"/><circle cx="82" cy="68" r="1.15"/>
                    <circle cx="144" cy="60" r=".9"/><circle cx="205" cy="-29" r="1.3"/>
                    <circle cx="232" cy="46" r="1.6"/><circle cx="171" cy="-74" r=".9"/>
                    <path d="M-153-45l1.2 3.8 3.8 1.2-3.8 1.2-1.2 3.8-1.2-3.8-3.8-1.2 3.8-1.2Zm266 95 1.3 3.7 3.7 1.3-3.7 1.3-1.3 3.7-1.3-3.7-3.7-1.3 3.7-1.3Z" fill="#f3d6cf"/>
                </g>
                <path fill="none" stroke="#ffba99" stroke-dasharray="1 9" opacity=".55"
                    d="M-81 19a83 83 0 0 1 159-48m3 16a83 83 0 0 1-149 63"/>
                <g class="profile-cover-shimmer" style="--cover-floor:.34;--cover-ceiling:.78;--cover-time:6s;--cover-delay:-2s" fill="#ffd7ac">
                    <path d="M-288-57q2 8 8 8-7 1-8 9-1-8-8-9 7-1 8-8Zm543 89q1 7 8 7-7 1-8 8-1-7-8-8 7 0 8-7Z"/>
                    <path d="M-316 18h.1M-214-66h.1M-201 74h.1M-99-78h.1M305 65h.1M180 64h.1M112-91h.1M226-86h.1M93 85h.1"
                        stroke="#ffe8da" stroke-width="2.8" stroke-linecap="round"/>
                </g>
                <circle r="69" fill="none" stroke="#eea57f" stroke-width=".8" stroke-opacity=".37"/>
                <circle class="profile-cover-eclipse-sun" r="62" fill="url(#@eclipse-sun)"/>
                <path d="M-52-28c13-27 42-37 69-31m-54 106c21 14 50 14 71-1" fill="none"
                    stroke="#fff0c7" stroke-width="1.5" stroke-linecap="round" opacity=".68"/>
                <g class="profile-cover-eclipse-moon">
                    <circle r="59.5" fill="url(#@eclipse-moon-ink)"/>
                    <g clip-path="url(#@moon-portrait)">
                        <path d="M-70 44C-28 43-8 19 21 12c17-4 30-2 55 6v55H-70Z" fill="#27162c" opacity=".38"/>
                        <path d="M-50 34c24-1 49-28 80-25 8 1 19 3 28 6M-43 44c24-6 40-26 65-29"
                            fill="none" stroke="#84526d" stroke-linecap="round" opacity=".22"/>
                    </g>
                </g>
                <g transform="translate(-43 -43)">
                    <g class="profile-cover-diamond" fill="#ffefc2">
                        <path d="M-16 0q15-1 16-19Q1-1 16 0 1 1 0 19-1 1-16 0Z"/>
                        <circle r="5.6" fill="#fff9dc"/><circle r="11" opacity=".22"/>
                    </g>
                </g>
            </g>`
    };

    let sequence = 0;
    function markup(id) {
        if (!Object.hasOwn(designs, id)) return '';
        const prefix = 'profile-cover-' + ++sequence + '-';
        return '<svg class="profile-cover-art" data-art="' + id + '" viewBox="0 0 720 240" preserveAspectRatio="xMidYMid slice" aria-hidden="true" focusable="false">' +
            designs[id].replaceAll('@', prefix) + '</svg>';
    }

    window.AlmanionProfileCovers = Object.freeze({ entries, markup });
})();
