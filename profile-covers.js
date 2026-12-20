(() => {
    'use strict';

    const entries = Object.freeze({
        orbit: 'Орбиты',
        hills: 'Вершины',
        waves: 'Волны',
        aurora: 'Сияние',
        contours: 'Изолинии',
        terrazzo: 'Терраццо',
        ink: 'Тушь',
        garden: 'Гербарий',
        eclipse: 'Затмение',
        fireflies: 'Светлячки',
        signal: 'Сбой сигнала',
        plain: 'Без рисунка'
    });

    function contourLines(cx, cy, count, phase) {
        const lines = [];
        for (let layer = 0; layer < count; layer++) {
            const scale = 13 + layer * 13;
            const points = [];
            for (let step = 0; step < 48; step++) {
                const angle = step * Math.PI / 24;
                const radius = scale * (1 + .17 * Math.sin(angle * 3 + phase) + .09 * Math.cos(5 * angle - phase));
                const x = cx + Math.cos(angle) * radius * 1.38 + Math.sin(angle) * radius * .4;
                const y = cy + Math.sin(angle) * radius * .76;
                points.push([Math.round(x), Math.round(y)]);
            }
            const commands = points.map(([x, y], index) => {
                const [nextX, nextY] = points[(index + 1) % points.length];
                return `Q${x} ${y} ${(x + nextX) / 2} ${(y + nextY) / 2}`;
            });
            const [lastX, lastY] = points.at(-1);
            commands.unshift(`M${(points[0][0] + lastX) / 2} ${(points[0][1] + lastY) / 2}`);
            lines.push(`<path d="${commands.join(' ')}Z" opacity="${layer % 4 === 0 ? .7 : .34}"/>`);
        }
        return lines.join('');
    }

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

    const signalTrace = 'M-14 128H50l20-8 15 18 13-29 18 41 19-75 20 94 22-130 22 136 20-73 20 31 23-15 27 13 24-24 22 39 19-67 19 87 23-113 23 126 23-96 23 53 21-18 23 8 25-14 23 15 20-54 17 68 21-66 18 70 21-38 19 17 19-9h61';
    const riverRoute = 'M-12 202c65 22 107-55 163-15s93 46 135 9c43-38 74 7 110-10s57-62 123-63 85-72 214-43';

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
                <linearGradient id="@chart" x2="1" y2="1">
                    <stop stop-color="#0c2234"/><stop offset=".58" stop-color="#17454a"/><stop offset="1" stop-color="#142c44"/>
                </linearGradient>
                <linearGradient id="@terrain" x1=".16" y1="0" x2=".88" y2="1">
                    <stop stop-color="#39766c"/><stop offset="1" stop-color="#1e4b53"/>
                </linearGradient>
                <path id="@trek" d="M72 153q14-21 52-20t70-2c39-2 66-54 98-44s19 21 63 14c52-6 53-40 105-34s64-21 129-26"/>
                <path id="@ridge" d="M-182 34c-12-25 15-52 47-62 28-9 42-1 64-21
                    20-18 40-34 68-29 24 4 38 24 58 25 24 2 52-4 79 9 30 15 47 35 45 54
                    -4 31-44 38-81 38-24 0-49 0-71 17-21 16-52 18-77 7-22-9-33-17-60-14
                    -30 2-61 0-72-24Z"/>
            </defs>
            <rect width="720" height="240" fill="url(#@chart)"/>
            <path d="M40 0v240M120 0v240M200 0v240M280 0v240M360 0v240M440 0v240M520 0v240M600 0v240M680 0v240
                M0 32h720M0 92h720M0 152h720M0 212h720" fill="none" stroke="#a4c8be" stroke-opacity=".10"/>
            <g fill="none" stroke="#9dbcb0" stroke-width="1" opacity=".51">
                ${contourLines(225, 85, 9, .95)}
                ${contourLines(554, 192, 10, 2.5)}
            </g>
            <g fill="none" stroke-linecap="round">
                <path d="${riverRoute}" stroke="#041729" stroke-width="12" opacity=".58"/>
                <path d="${riverRoute}" stroke="#3498a8" stroke-width="5.6" opacity=".94"/>
                <path d="${riverRoute}" stroke="#91e4df" stroke-width="1.6"/>
                <path d="${riverRoute}" class="profile-cover-flow" pathLength="100" stroke="#ddffef" stroke-width="3.1" style="--cover-time:12s;--cover-delay:-5s"/>
            </g>
            <g transform="translate(355 101) rotate(-14)" stroke="#9bcab4" stroke-width="1.5">
                <use href="#@ridge" fill="url(#@terrain)"/>
                <use href="#@ridge" transform="translate(-2 -1) scale(.84)" fill="#256563" stroke="#82b8a5"/>
                <use href="#@ridge" transform="translate(2 2) rotate(2) scale(.68)" fill="#377e6d" stroke="#9bcab4"/>
                <use href="#@ridge" transform="translate(7 2) rotate(-4) scale(.52)" fill="#4b9276" stroke="#a9d2b6" stroke-width="2.3"/>
                <use href="#@ridge" transform="translate(4 -1) rotate(-5) scale(.37)" fill="#6ca67e" stroke="#b3dabb" stroke-width="3.1"/>
                <use href="#@ridge" transform="rotate(5) scale(.22)" fill="#a3c589" stroke="#ddedc5" stroke-width="4.6"/>
                <g fill="none" stroke="#e5ffd0" stroke-width="3.2">
                    <use href="#@ridge" class="profile-cover-contour-pulse" transform="rotate(5) scale(.22)" stroke-width="9" style="--cover-delay:-3s"/>
                    <use href="#@ridge" class="profile-cover-contour-pulse" transform="translate(4 -1) rotate(-5) scale(.37)" stroke-width="6" style="--cover-delay:-2.45s"/>
                    <use href="#@ridge" class="profile-cover-contour-pulse" transform="translate(7 2) rotate(-4) scale(.52)" stroke-width="4.5" style="--cover-delay:-1.9s"/>
                    <use href="#@ridge" class="profile-cover-contour-pulse" transform="translate(2 2) rotate(2) scale(.68)" style="--cover-delay:-1.35s"/>
                    <use href="#@ridge" class="profile-cover-contour-pulse" transform="translate(-2 -1) scale(.84)" style="--cover-delay:-.8s"/>
                    <use href="#@ridge" class="profile-cover-contour-pulse" style="--cover-delay:-.25s"/>
                </g>

            </g>
            <g transform="translate(529 205) rotate(157) scale(.43)" fill="#288080" stroke="#94c6ae" stroke-width="3">
                <use href="#@ridge" fill="#24575c"/>
                <use href="#@ridge" transform="scale(.74)" fill="#2b6667"/>
                <use href="#@ridge" transform="scale(.51)" fill="#458879" stroke-width="4.4"/>
                <use href="#@ridge" transform="scale(.28)" fill="#6aa088" stroke-width="6.4"/>
            </g>
            <g stroke="#c3e3cb" fill="none" opacity=".78" transform="translate(74 57) rotate(16)">
                <circle r="26" stroke-dasharray="1.5 5.3"/><circle r="20"/>
                <path d="M0-33V33M-33 0H33"/>
                <path fill="#f7cf8e" stroke="none" d="M0-25 6 5 0 2-6 5Z"/>
                <path fill="#c3e3cb" stroke="none" d="M0 25 6 6 0 3-6 6Z"/>
            </g>
            <use href="#@trek"
                fill="none" stroke="#142c36" opacity=".4" stroke-width="6.5"/>
            <g fill="none" stroke="#ffe0a2" stroke-linecap="round">
                <use href="#@trek" stroke-dasharray="4 7" stroke-width="2.8"/>
                <g fill="#183841" stroke-width="2">
                    <circle cx="72" cy="153" r="6.2"/><circle cx="194" cy="131" r="4.3"/>
                    <circle cx="460" cy="67" r="4.3"/><circle cx="589" cy="41" r="6.2"/>
                    <path d="m344 108 11-19 11 19Z" fill="#1e3d3f" stroke="#fff1c1" stroke-width="3"/>
                </g>
            </g>
            <path d="M680 169v19m-9-9h18M601 140v18m-9-9h18M243 30v14m-7-7h14" fill="none" stroke="#e6d8ab" opacity=".56"/>`,
        terrazzo: `
            <defs>
                <linearGradient id="@brass" x1="0" x2=".95" y1="0" y2=".2">
                    <stop stop-color="#b67326"/><stop offset=".46" stop-color="#ffe4a0"/>
                    <stop offset=".75" stop-color="#e29b3b"/><stop offset="1" stop-color="#93572d"/>
                </linearGradient>
                <path id="@chip-glint" d="M0-10Q1-1 8 0 1 1 0 10-1 1-8 0-1-1 0-10Z"/>
                <path id="@veins" d="M112 111c10-13 20-17 35-20 17-3 20-16 33-27
                    M402 90c13-14 12-31 29-40 12-7 25-8 34-21 6-9 7-16 16-24
                    M339 180c13-3 23-4 34-11 18-11 18-25 59-28
                    M552 61c-11 4-27 12-29 24-4 12 11 15 27 15 9 0 18 2 27 7
                    M31 215c12-18 31-21 40-33 10-12 4-23 17-36
                    M456 199c16-4 36-13 44-20 7-6 12-11 20-15"/>
                <mask id="@polished-stone" maskUnits="userSpaceOnUse" x="0" y="0" width="720" height="240">
                    <rect width="720" height="240" fill="white" opacity=".17"/>
                    <use href="#@veins" stroke="white" stroke-width="11" stroke-linecap="round" fill="none" opacity=".37"/>
                    <use href="#@veins" stroke="white" stroke-width="3.3" stroke-linecap="round" fill="none"/>
                </mask>
                <linearGradient id="@passing-light" gradientUnits="userSpaceOnUse" x1="-222" y1="128" x2="-44" y2="186">
                    <stop stop-color="#ffe8bb" stop-opacity="0"/>
                    <stop offset=".43" stop-color="#fff0cf" stop-opacity=".52"/>
                    <stop offset=".57" stop-color="#fffdfa" stop-opacity=".92"/>
                    <stop offset="1" stop-color="#fbe4b7" stop-opacity="0"/>
                </linearGradient>
            </defs>
            <rect width="720" height="240" fill="#f0d6ad"/>
            <image href="images/profile-covers/terrazzo-cel.webp" width="720" height="240"/>
            <g fill="url(#@brass)" stroke="#ffe0a2" stroke-width=".75">
                <path d="m87 34 8-7 12 3-10 6-7 2Z"/><path d="m186 144 15-12-2 14-13 7Z"/>
                <path d="m316 79 15-9 5 7-16 7Z"/><path d="m240 207 8-8 6 7-11 5Z"/>
                <path d="m497 157 20-8-7 9-14 3Z"/><path d="m656 46 8-8 6 8-9 6Z"/>
                <path d="m383 219 8-7 11 2-9 8Z"/><path d="m594 108 7 3 2 7-14-2Z"/>
            </g>
            <use href="#@veins" stroke="#fff4cc" stroke-width="1.45" stroke-linecap="round" fill="none" opacity=".72"/>
            <g mask="url(#@polished-stone)">
                <path class="profile-cover-lustre" d="M-290 242-146-2H-4L-148 242Z" fill="url(#@passing-light)"
                    style="--cover-time:14s;--cover-delay:-5s"/>
            </g>
            <g fill="#fffef0">
                <use class="profile-cover-facet" href="#@chip-glint" x="146" y="91" style="--cover-delay:-1.55s"/>
                <use class="profile-cover-facet" href="#@chip-glint" x="423" y="56" style="--cover-delay:1.55s"/>
                <use class="profile-cover-facet" href="#@chip-glint" x="565" y="102" style="--cover-delay:3.2s"/>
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
                <linearGradient id="@botanic-paper" x2=".9" y2="1">
                    <stop stop-color="#112837"/><stop offset=".55" stop-color="#255451"/><stop offset="1" stop-color="#19373d"/>
                </linearGradient>
                <radialGradient id="@botanic-light">
                    <stop stop-color="#91a47b" stop-opacity=".28"/><stop offset="1" stop-color="#91a47b" stop-opacity="0"/>
                </radialGradient>
                <g id="@rounded-leaf">
                    <path d="M0 0c-18-6-28-20-25-34 3-16 17-22 26-18 16 0 26 12 24 26C23-11 13-3 0 0Z"/>
                    <path d="M0 0c10-6 19-12 21-25 2-9-4-17-12-21 4 12 0 28-9 46Z" fill="#3e7471" opacity=".46"/>
                    <path d="M0-2c1-17 3-27 2-41m0 20-12-9M2-18l11-12" fill="none" stroke="#edf0c4" stroke-opacity=".61" stroke-width="1.25" stroke-linecap="round"/>
                </g>
                <g id="@pointed-leaf">
                    <path d="M0 0c-12-8-16-23-10-35 4-8 12-14 13-25 11 11 16 24 12 36C12-12 8-5 0 0Z"/>
                    <path d="M0 0c7-14 9-33 3-60 11 11 16 24 12 36C12-12 8-5 0 0Z" fill="#65846e" opacity=".52"/>
                    <path d="M1-2c5-14 6-28 3-43m2 19 5-9M5-17l-7-10" fill="none" stroke="#e8eabe" stroke-opacity=".68" stroke-width="1.02" stroke-linecap="round"/>
                </g>
                <g id="@flower-chip">
                    <path d="M0 0C-8-1-16-9-13-16c4-5 12-1 14 6-4-11-1-20 5-20 7 4 6 11 2 19 8-9 15-7 17-3 2 6-8 15-25 14Z" fill="#ffb578"/>
                    <path d="M0 0c5-8 14-9 18-6C15-2 8 1 0 0Z" fill="#d97666"/>
                    <path d="M2-6 0-12m4 6 3-8m-1 8 6-4" fill="none" stroke="#984d4b" stroke-width="1.1"/>
                    <circle cx="3" cy="-5" r="2.7" fill="#ffdd8f"/>
                </g>
                <g id="@berry">
                    <circle r="6.5" fill="#e69a72"/><path d="M-5 4Q4 6 6-2 5 9-5 4Z" fill="#bb6650"/>
                    <circle cx="-2" cy="-2" r="1.6" fill="#ffdfa1"/>
                </g>
                <g id="@sprig">
                    <path d="M0 0q28-47 21-139M19-57l17-29m-16-26-12-19M10-20l24-23" stroke="#d9c996" fill="none" stroke-width="1.8"/>
                    <path d="M5-11q-15-8-19-34Q7-36 5-11Zm12-38Q-9-67-9-90q24 8 26 41Zm5-49q10-20 27-22-5 19-27 22Zm0-36q-5-17 10-35 7 28-10 35ZM15-32q18-17 42-9-15 17-42 9Z"/>
                    <path d="M17-49q-18-17-26-41m24 58q18 2 42-9M22-98l27-22" fill="none" stroke="#f8d68b" stroke-width="1.4"/>
                    <use href="#@berry" x="9" y="-130"/><use href="#@berry" x="36" y="-87"/><use href="#@berry" x="47" y="-80"/>
                </g>
                <g id="@twig" fill="none" stroke="#9fbe98" stroke-width="2">
                    <path d="M0 0C11-50 47-99 114-133"/>
                    <path d="M27-61Q2-83 26-115q14 29 1 54Zm24-27Q37-123 68-146q8 33-17 58Zm3-2q25-13 47 7-22 8-47-7ZM17-39q24-29 56-18-20 29-56 18Zm68-77q23-26 54-22-12 23-54 22Z"/>
                </g>
            </defs>
            <rect width="720" height="240" fill="url(#@botanic-paper)"/>
            <ellipse cx="370" cy="104" rx="275" ry="137" fill="url(#@botanic-light)"/>
            <g fill="none" stroke="#8eae93" stroke-width="1.15" opacity=".26">
                <path d="M63 202c63-6 104-52 133-121M89 195c-2-20 3-34 15-45 7 12 4 28-15 45Zm36-16c-2-25 6-42 22-54
                    8 18 0 36-22 54Zm44-42c-1-17 4-33 20-48 4 15-4 31-20 48Zm-30 34c21 2 37-3 49-14-17-7-35-3-49 14Z
                    M544 209c55-22 88-64 107-111m-62 86c-4-19 2-35 14-47 7 14 3 31-14 47Zm26-30c2-23 10-42 24-50
                    3 18-8 39-24 50Zm-14 23c19-1 39-10 49-24-18-2-37 8-49 24Z"/>
                <circle cx="135" cy="69" r="43"/>
                <path d="M572 46a37 37 0 0 1 25 49M180 192a52 52 0 0 1-54 14"/>
            </g>

            <g opacity=".34">
                <use href="#@twig" transform="translate(63 251) rotate(4)"/>
                <use href="#@twig" transform="translate(659 252) scale(-1 1)"/>
                <use href="#@twig" transform="translate(348 251) rotate(-23) scale(.71)"/>
            </g>
            <g fill="#739873">
                <use href="#@sprig" transform="translate(198 259) rotate(-29) scale(1.13)"/>
                <use href="#@sprig" transform="translate(508 267) rotate(30) scale(-1.06 1.06)"/>
            </g>
            <g fill="#538779" opacity=".8">
                <use href="#@pointed-leaf" transform="translate(9 50) rotate(69) scale(1.25)"/>
                <use href="#@pointed-leaf" transform="translate(-9 30) rotate(123) scale(1.4)"/>
                <use href="#@pointed-leaf" transform="translate(711 96) rotate(-35) scale(1.4)"/>
                <use href="#@pointed-leaf" transform="translate(738 90) rotate(-96) scale(1.38)"/>
            </g>
            <g fill="none" stroke="#b2c6a2" stroke-width="2" stroke-linecap="round">
                <path d="M298 247c-2-23-6-39-14-55s-13-35-16-50c-4-18-5-35-4-53 0-16 3-30 11-48"/>
                <path d="M414 247c-4-31 0-52 11-72 14-27 36-53 46-78 6-15 6-26 7-36m-41 94c-4-21-15-43-30-56m44 25c17-9 29-25 32-39m-58 89c-13-14-26-19-42-21"/>
            </g>

            <g transform="translate(288 201) rotate(-69) scale(.96)" fill="#7fa893">
                <use href="#@rounded-leaf" class="profile-cover-leaf-open" style="--cover-delay:-8s"/>
            </g>
            <g transform="translate(282 187) rotate(66) scale(1.05)" fill="#a9c69c">
                <use href="#@rounded-leaf" class="profile-cover-leaf-open" style="--cover-delay:-7.5s;--leaf-fold:16deg"/>
            </g>
            <g transform="translate(276 169) rotate(-65) scale(1.17)" fill="#9fb18a">
                <use href="#@rounded-leaf" class="profile-cover-leaf-open" style="--cover-delay:-7s"/>
            </g>
            <g transform="translate(268 142) rotate(58) scale(1.16)" fill="#8ab2a0">
                <use href="#@rounded-leaf" class="profile-cover-leaf-open" style="--cover-delay:-6.5s;--leaf-fold:16deg"/>
            </g>
            <g transform="translate(265 122) rotate(-55) scale(1.02)" fill="#a2c59c">
                <use href="#@rounded-leaf" class="profile-cover-leaf-open" style="--cover-delay:-6s"/>
            </g>
            <g transform="translate(264 98) rotate(63) scale(.79)" fill="#b3cda1">
                <use href="#@rounded-leaf" class="profile-cover-leaf-open" style="--cover-delay:-5.5s;--leaf-fold:16deg"/>
            </g>
            <g transform="translate(266 67) rotate(-47) scale(.69)" fill="#83a990">
                <use href="#@rounded-leaf" class="profile-cover-leaf-open" style="--cover-delay:-5s"/>
            </g>
            <g transform="translate(271 51) rotate(17) scale(.69)" fill="#b7cfa4">
                <use href="#@rounded-leaf" class="profile-cover-leaf-open" style="--cover-delay:-4.5s;--leaf-fold:16deg"/>
            </g>

            <g transform="translate(419 194) rotate(54)" fill="#bcce9d">
                <use href="#@pointed-leaf" class="profile-cover-leaf-open" style="--cover-delay:-4s;--leaf-fold:14deg"/>
            </g>
            <g transform="translate(424 178) rotate(-74) scale(.83)" fill="#81a987">
                <use href="#@pointed-leaf" class="profile-cover-leaf-open" style="--cover-delay:-3.45s"/>
            </g>
            <g transform="translate(438 154) rotate(68)" fill="#a5c29a">
                <use href="#@pointed-leaf" class="profile-cover-leaf-open" style="--cover-delay:-2.9s;--leaf-fold:14deg"/>
            </g>
            <g transform="translate(460 117) rotate(-40) scale(.78)" fill="#b7cda4">
                <use href="#@pointed-leaf" class="profile-cover-leaf-open" style="--cover-delay:-2.4s"/>
            </g>
            <g transform="translate(478 61) rotate(9) scale(1.22)">
                <use href="#@flower-chip" class="profile-cover-leaf-open" style="--cover-delay:-1.9s;--leaf-fold:9deg"/>
            </g>
            <g transform="translate(407 99) rotate(-24) scale(.99)">
                <use href="#@flower-chip" class="profile-cover-leaf-open" style="--cover-delay:-1.45s"/>
            </g>
            <g transform="translate(483 85) rotate(33) scale(.73)">
                <use href="#@flower-chip" class="profile-cover-leaf-open" style="--cover-delay:-1s;--leaf-fold:12deg"/>
            </g>
            <g transform="translate(383 153) rotate(-53) scale(.57)">
                <use href="#@flower-chip" class="profile-cover-leaf-open" style="--cover-delay:-.5s"/>
            </g>
            <g class="profile-cover-float" style="--cover-time:12s;--cover-dx:8px;--cover-dy:-16px;--cover-delay:-5s">
                <path fill="#f2bc8c" d="M327 36q-9-18 10-16 0 11-10 16Zm191 11q-2-9 11-12-3 12-11 12Zm-351 6q14 0 14 12-9 0-14-12Z"/>
                <path fill="#c2dba9" d="M358 163q2-10 17-12-3 10-17 12Z"/>
            </g>
            <g fill="#f3ce88" opacity=".88">
                <circle cx="162" cy="56" r="2.1"/><circle cx="329" cy="56" r="1.65"/><circle cx="350" cy="105" r="1.9"/>
                <circle cx="557" cy="75" r="2.3"/><circle cx="543" cy="57" r="1.4"/><circle cx="568" cy="177" r="1.7"/>
                <path d="M347 77q-3-8 2-10 7 4-2 10Zm193 49q-3-7 4-9 5 4-4 9Zm-181 55q-6 1-6-4 6-5 6 4Z"/>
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
                <linearGradient id="@signal-night" x2=".92" y2="1">
                    <stop stop-color="#0a1129"/><stop offset=".59" stop-color="#251e49"/><stop offset="1" stop-color="#0d1733"/>
                </linearGradient>
                <radialGradient id="@signal-pool">
                    <stop stop-color="#675691" stop-opacity=".39"/><stop offset="1" stop-color="#675691" stop-opacity="0"/>
                </radialGradient>
                <linearGradient id="@signal-split-ink" x2=".7" y2="1">
                    <stop stop-color="#7baff1" stop-opacity=".19"/><stop offset=".54" stop-color="#7761ba" stop-opacity=".14"/>
                    <stop offset="1" stop-color="#c68dea" stop-opacity=".23"/>
                </linearGradient>
                <pattern id="@signal-grid" width="36" height="30" patternUnits="userSpaceOnUse">
                    <path d="M36 0H0v30" fill="none" stroke="#a5a4d9" stroke-opacity=".13"/>
                    <circle r="1.15" fill="#b0a7df" opacity=".24"/>
                </pattern>
                <path id="@signal-in" pathLength="100" d="M-24 120H82l18-12h51l16 12h77"/>
                <path id="@signal-up" pathLength="100" d="M244 120l32-41h34l36-31h37l27 27h33l33 45"/>
                <path id="@signal-center" pathLength="100" d="M244 120h39l17-16h27l16 16h31l19-16h31l16 16h36"/>
                <path id="@signal-down" pathLength="100" d="M244 120l34 40h35l37 33h44l29-25h19l34-48"/>
                <path id="@signal-out" pathLength="100" d="M476 120h55l18 15h40l22-21h31l17 6h85"/>
                <clipPath id="@glitch-bands">
                    <path d="M40 104h65v21H40Zm134 9h130v32H174Zm126-67h124v8H300Zm106 56h108v29H406Zm-59 83h96v23h-96Zm188-58h107v12H535Z"/>
                </clipPath>
            </defs>
            <rect width="720" height="240" fill="url(#@signal-night)"/>
            <ellipse cx="374" cy="122" rx="320" ry="152" fill="url(#@signal-pool)"/>
            <rect width="720" height="240" fill="url(#@signal-grid)"/>

            <g fill="none" stroke="#a3a0de" stroke-width="1.2" opacity=".36" stroke-linecap="round" stroke-linejoin="round">
                <path d="M-6 71h91l17-15h77l22 20h31m-238 101h111l26-21h35l22 16h52
                         M488 66h28l29-21h89l21 16h76m-221 133h31l31-18h52l18 15h89"/>
                <path d="M269 41h34l21-16h69l22 21h30m-175 150h34l28 22h79l21-15h25"/>
                <circle cx="232" cy="76" r="3.4"/><circle cx="240" cy="172" r="3.7"/>
                <circle cx="488" cy="66" r="3.4"/><circle cx="510" cy="194" r="3.7"/>
            </g>
            <path d="${signalTrace}" transform="translate(35 9) scale(.28 .25)" fill="none"
                stroke="#9cc9f0" stroke-width="4" stroke-linecap="round" stroke-linejoin="round" opacity=".27"/>
            <g fill="#afa1d2" opacity=".45">
                <path d="M135 196h22v3h-22zm38 0h9v3h-9zm360-153h23v2h-23zm31 0h8v2h-8z
                    M34 146h11v2H34zm635-54h22v2h-22zM189 212h26v2h-26zm329-6h12v2h-12z"/>
                <circle cx="126" cy="52" r="1.5"/><circle cx="583" cy="49" r="1.5"/>
                <circle cx="74" cy="207" r="1.6"/><circle cx="647" cy="79" r="1.2"/>
            </g>

            <path d="M244 120l32-41h34l36-31h37l27 27h33l33 45-34 48h-19l-29 25h-44l-37-33h-35Z"
                fill="url(#@signal-split-ink)"/>
            <path d="M347 49l15-14h33l24 22h-22l-14-8Zm4 143 16 11h44l13-16-28 5Z"
                fill="#9687d9" opacity=".29"/>
            <g fill="none" stroke-linecap="round" stroke-linejoin="round">
                <g clip-path="url(#@glitch-bands)" stroke-width="5.5" opacity=".63">
                    <g stroke="#fc74b5" transform="translate(7 5)">
                        <use href="#@signal-in"/><use href="#@signal-up"/><use href="#@signal-out"/>
                    </g>
                    <g stroke="#4db9e4" transform="translate(-6 -5)">
                        <use href="#@signal-in"/><use href="#@signal-down"/><use href="#@signal-out"/>
                    </g>
                </g>
                <g stroke="#14162f" stroke-width="11" opacity=".68">
                    <use href="#@signal-in"/><use href="#@signal-up"/><use href="#@signal-center"/>
                    <use href="#@signal-down"/><use href="#@signal-out"/>
                </g>
                <g stroke-width="3">
                    <use href="#@signal-in" stroke="#80b5ff" stroke-width="4.3"/>
                    <use href="#@signal-up" stroke="#6dbaff"/>
                    <use href="#@signal-center" stroke="#6cface" stroke-width="3.5"/>
                    <use href="#@signal-down" stroke="#f78dce"/>
                    <use href="#@signal-out" stroke="#b9a2ff" stroke-width="4.3"/>
                </g>
                <g stroke-width="6">
                    <use href="#@signal-in" class="profile-cover-signal-packet" stroke="#d9e8ff"
                        style="--signal-pass:profile-cover-signal-arrive"/>
                    <g style="--signal-pass:profile-cover-signal-split">
                        <use href="#@signal-up" class="profile-cover-signal-packet" stroke="#b0d4ff"/>
                        <use href="#@signal-center" class="profile-cover-signal-packet" stroke="#c0ffe9"/>
                        <use href="#@signal-down" class="profile-cover-signal-packet" stroke="#f0baed"/>
                    </g>
                    <use href="#@signal-out" class="profile-cover-signal-packet" stroke="#e5d9ff"
                        style="--signal-pass:profile-cover-signal-leave"/>
                </g>
            </g>
            <g class="profile-cover-interference" opacity=".65">
                <path fill="#79c9ff" d="M63 87h30v4H63Zm45 6h7v4h-7Zm227-27h22v3h-22Zm78 111h28v5h-28Zm175-30h42v3h-42Zm-539 4h15v3H49Z"/>
                <path fill="#ff79b1" d="M67 143h19v4H67Zm147-58h8v4h-8Zm125-15h26v3h-26Zm83 111h28v2h-28Zm226-84h21v4h-21Z"/>
            </g>
            <g fill="#252341" stroke="#a4addd" stroke-width="1.45">
                <circle cx="244" cy="120" r="6.3"/><circle cx="476" cy="120" r="6.3"/>
            </g>
            <g class="profile-cover-shimmer" fill="#cce3f4" opacity=".75"
                style="--cover-floor:.45;--cover-ceiling:1;--cover-time:4.4s;--cover-delay:-1.2s">
                <circle cx="244" cy="120" r="2.7"/><circle cx="476" cy="120" r="2.7"/>
                <path d="M361 82h12v2h-12zm17 0h5v2h-5zm-22 73h8v2h-8zm17 0h15v2h-15z"/>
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
